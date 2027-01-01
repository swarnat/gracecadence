import {
  archiveRoutine,
  createRoutine,
  listPreviewPeople,
  manageRoutines,
  previewRoutine,
  updateRoutine,
  type RoutineActor,
  type RoutineTransaction,
  type RoutineWrites,
} from "@gemeinde/backend/routines";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { personFields } from "@gemeinde/contracts/people";
import type {
  Routine,
  RoutineOptions,
  RoutineRun,
  RoutinesListPreviewPeopleQuery,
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

/** Labels of the people whom the actor sees. */
async function visiblePeople(
  tx: Tx,
  ports: RoutinePorts,
  actor: AccountActor,
  ids: (string | null)[],
) {
  const people = await tx.person.findMany({
    where: {
      id: { in: ids.filter((id) => id !== null) },
      AND: [ports.peopleWith(actor, personRead)],
    },
    select: personName,
  });
  return new Map(people.map((person) => [person.id, person]));
}

async function list(tx: Tx, ports: RoutinePorts, actor: AccountActor) {
  const rows = await tx.routine.findMany({
    where: manageable(ports, actor),
    include: {
      group: { select: { name: true } },
      fromStatus: { select: { name: true } },
      toStatus: { select: { name: true } },
      template: { select: { name: true } },
    },
    orderBy: [byName, { id: "asc" }],
  });
  const responsible = await visiblePeople(
    tx,
    ports,
    actor,
    rows.map(({ responsibleId }) => responsibleId),
  );
  return rows.map((row): Routine => ({
    ...definitionOf(row),
    id: row.id,
    revision: row.revision,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    groupName: row.group?.name ?? null,
    fromStatus: row.fromStatus?.name ?? null,
    toStatus: row.toStatus?.name ?? null,
    templateName: row.template?.name ?? null,
    responsible: responsible.get(row.responsibleId ?? "") ?? null,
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
  const people = await visiblePeople(
    tx,
    ports,
    actor,
    runs.map(({ personId }) => personId),
  );
  return runs.map(({ personId, createdAt, ...run }) => ({
    ...run,
    createdAt: createdAt.toISOString(),
    person: people.get(personId) ?? null,
  }));
}

/** Visible people; with a group only those who were in it. */
const previewable = (
  ports: RoutinePorts,
  actor: AccountActor,
  groupId: string | null,
): Prisma.PersonWhereInput => ({
  archivedAt: null,
  AND: [ports.peopleWith(actor, personRead)],
  ...(groupId && { memberships: { some: { groupId } } }),
});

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
        where: { id, ...previewable(ports, actor, groupId) },
        select: { ...personName, email: true },
      }),
    seesAddress: async (id) =>
      !!(await tx.person.findFirst({
        where: {
          id,
          AND: [ports.peopleWith(actor, personRead, personFields.email)],
        },
        select: { id: true },
      })),
    loadTemplate: (id) =>
      tx.mailTemplate.findUnique({
        where: { id },
        select: { subject: true, text: true },
      }),
    label: async (id) =>
      (await visiblePeople(tx, ports, actor, [id])).get(id) ?? null,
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
    list: (actor: AccountActor) => read((tx) => list(tx, ports, actor)),
    options: (actor: AccountActor) => read((tx) => options(tx, ports, actor)),
    listRuns: (actor: AccountActor, { routineId }: RoutinesListRunsQuery) =>
      read((tx) => listRuns(tx, ports, actor, routineId)),
    previewPeople: (
      actor: AccountActor,
      query: RoutinesListPreviewPeopleQuery,
    ) =>
      read((tx) =>
        listPreviewPeople(ports.principal(actor), query, {
          loadGroup: (id) => reads(tx).loadGroup(id),
          people: (groupId) =>
            tx.person.findMany({
              where: previewable(ports, actor, groupId),
              select: personName,
              orderBy: [
                { lastName: "asc" },
                { firstName: "asc" },
                { id: "asc" },
              ],
            }),
        }),
      ),
    preview: (actor: AccountActor, query: RoutinesPreviewQuery) =>
      read((tx) => preview(tx, ports, actor, query)),
  };
}
export type RoutineUseCases = ReturnType<typeof createRoutineUseCases>;
