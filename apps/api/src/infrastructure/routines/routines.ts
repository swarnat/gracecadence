import {
  archiveRoutine,
  createRoutine,
  manageRoutines,
  previewRoutine,
  updateRoutine,
  type RoutineActor,
  type RoutineTransaction,
  type RoutineWrites,
} from "@gemeinde/backend/routines";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  Routine,
  RoutineOptions,
  RoutineRun,
  RoutinesListRunsQuery,
  RoutinesPreviewQuery,
} from "@gemeinde/contracts/routines";
import {
  requireAllowed,
  requireFound,
  systemClock,
} from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import type { RoutineDatabase, RoutinePorts, Tx } from "./ports";
import {
  definitionOf,
  personName,
  reads,
  stored,
  withAccount,
} from "./records";

/** Runs shown per routine. */
const shownRuns = 20;
const idAndName = { id: true, name: true } as const;
const byName = { name: "asc" } as const;
const personRead = "person.read";

const transaction = (
  tx: Tx,
  ports: RoutinePorts,
  actor: AccountActor,
): RoutineTransaction => ({
  ...reads(tx),
  statusExists: async (id) =>
    !!(await tx.personStatus.findFirst({ where: { id, archivedAt: null } })),
  templateExists: async (id) =>
    !!(await tx.mailTemplate.findFirst({ where: { id, archivedAt: null } })),
  isAssignable: async (id) =>
    !!(await tx.person.findFirst({
      where: {
        id,
        ...withAccount,
        AND: [ports.peopleWith(actor, personRead)],
      },
      select: { id: true },
    })),
  create: (input) =>
    tx.routine.create({ data: stored(input), select: { id: true } }),
  async update(id, input) {
    await tx.routine.update({
      where: { id },
      data: { ...stored(input), revision: { increment: 1 } },
    });
  },
  async setArchivedAt(id, archivedAt) {
    await tx.routine.update({
      where: { id },
      data: { archivedAt, revision: { increment: 1 } },
    });
  },
});

const managesAll = (actor: RoutineActor) => actor.allows(manageRoutines);

/** Routines of the groups that the actor manages, or all of them. */
const manageable = (
  ports: RoutinePorts,
  actor: AccountActor,
): Prisma.RoutineWhereInput =>
  managesAll(ports.principal(actor))
    ? {}
    : { group: { is: ports.groupsWith(actor, manageRoutines) } };

async function list(tx: Tx, where: Prisma.RoutineWhereInput) {
  const rows = await tx.routine.findMany({
    where,
    include: {
      group: { select: { name: true } },
      fromStatus: { select: { name: true } },
      toStatus: { select: { name: true } },
      template: { select: { name: true } },
      responsible: { select: personName },
    },
    orderBy: [byName, { id: "asc" }],
  });
  return rows.map((row): Routine => ({
    ...definitionOf(row),
    id: row.id,
    revision: row.revision,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    groupName: row.group?.name ?? null,
    fromStatus: row.fromStatus?.name ?? null,
    toStatus: row.toStatus?.name ?? null,
    templateName: row.template?.name ?? null,
    responsible: row.responsible,
  }));
}

async function options(
  tx: Tx,
  ports: RoutinePorts,
  actor: AccountActor,
): Promise<RoutineOptions> {
  const personStatus = managesAll(ports.principal(actor));
  const groups = await tx.group.findMany({
    where: {
      AND: [ports.groupsWith(actor, manageRoutines)],
      state: { not: "ARCHIVED" },
      type: { purpose: { not: "USER" } },
    },
    select: idAndName,
    orderBy: byName,
  });
  requireAllowed(personStatus || groups.length > 0);
  const inUse = {
    where: { archivedAt: null },
    select: idAndName,
    orderBy: byName,
  };
  return {
    groups,
    personStatus,
    statuses: personStatus ? await tx.personStatus.findMany(inUse) : [],
    templates: await tx.mailTemplate.findMany(inUse),
  };
}

async function listRuns(
  tx: Tx,
  ports: RoutinePorts,
  actor: AccountActor,
  routineId: string,
): Promise<RoutineRun[]> {
  requireFound(
    await tx.routine.findFirst({
      where: { id: routineId, AND: [manageable(ports, actor)] },
    }),
  );
  const runs = await tx.routineRun.findMany({
    where: { routineId },
    select: { id: true, personId: true, createdAt: true, outcome: true },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: shownRuns,
  });
  const people = await tx.person.findMany({
    where: {
      id: { in: runs.map(({ personId }) => personId) },
      AND: [ports.peopleWith(actor, personRead)],
    },
    select: personName,
  });
  return runs.map(({ personId, createdAt, ...run }) => ({
    ...run,
    createdAt: createdAt.toISOString(),
    person: people.find(({ id }) => id === personId) ?? null,
  }));
}

const preview = (
  tx: Tx,
  ports: RoutinePorts,
  actor: AccountActor,
  query: RoutinesPreviewQuery,
) =>
  previewRoutine(ports.principal(actor), query, {
    loadGroup: (id) => reads(tx).loadGroup(id),
    today: () => ports.days.today(),
    render: ports.render,
    findPerson: (id, groupId) =>
      tx.person.findFirst({
        where: {
          id,
          archivedAt: null,
          AND: [ports.peopleWith(actor, personRead)],
          ...(groupId && { memberships: { some: { groupId } } }),
        },
        select: { ...personName, email: true },
      }),
    loadTemplate: (id) =>
      tx.mailTemplate.findUnique({
        where: { id },
        select: { subject: true, text: true },
      }),
    label: (id) =>
      tx.person.findFirst({
        where: { id, AND: [ports.peopleWith(actor, personRead)] },
        select: personName,
      }),
  });

export function createRoutineUseCases(
  db: RoutineDatabase,
  ports: RoutinePorts,
) {
  /** Hands the use case its rights and the transaction. */
  const command =
    <Command, Result>(
      run: (
        actor: RoutineActor,
        command: Command,
        port: RoutineWrites,
      ) => Result,
    ) =>
    (actor: AccountActor, input: Command) =>
      run(ports.principal(actor), input, {
        ...systemClock,
        inTransaction: (work) =>
          db.writeOwned(
            "routines",
            actor.personId,
            (tx) => work(transaction(tx, ports, actor)),
            ports.verify(actor),
          ),
      });
  const read = <T>(work: (tx: Tx) => Promise<T>) =>
    db.readOwned("routines", work);
  return {
    create: command(createRoutine),
    update: command(updateRoutine),
    archive: command(archiveRoutine),
    list: (actor: AccountActor) =>
      read((tx) => list(tx, manageable(ports, actor))),
    options: (actor: AccountActor) => read((tx) => options(tx, ports, actor)),
    listRuns: (actor: AccountActor, { routineId }: RoutinesListRunsQuery) =>
      read((tx) => listRuns(tx, ports, actor, routineId)),
    preview: (actor: AccountActor, query: RoutinesPreviewQuery) =>
      read((tx) => preview(tx, ports, actor, query)),
  };
}
export type RoutineUseCases = ReturnType<typeof createRoutineUseCases>;
