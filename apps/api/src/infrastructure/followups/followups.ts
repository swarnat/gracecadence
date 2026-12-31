import {
  completeFollowUp,
  createFollowUp,
  createRoutineFollowUp,
  deleteFollowUp,
  followUpSubjects,
  listFollowUps,
  manageFollowUps,
  postponeFollowUp,
  readFollowUps,
  remindOfFollowUps,
  updateFollowUp,
  type FollowUpActor,
  type FollowUpTransaction,
  type FollowUpWrites,
} from "@gemeinde/backend/followups";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  CreateRoutineFollowUpCommand,
  FollowUpsListQuery,
} from "@gemeinde/contracts/followups";
import type { NotificationSource } from "@gemeinde/contracts/notifications";
import type { Permission } from "@gemeinde/contracts/access";
import { systemClock } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import type { FollowUpDatabase, FollowUpPorts, Tx } from "./ports";
import {
  announcements,
  anyOf,
  findFollowUps,
  hasAccount,
  personName,
  personTarget,
  targetOf,
  withAccount,
} from "./records";

type Changes = Pick<
  FollowUpTransaction,
  "load" | "change" | "announce" | "remove"
>;
const changes = (tx: Tx, ports: FollowUpPorts): Changes => ({
  ...announcements(ports),
  load: async (id) => (await findFollowUps(tx, ports, { id }))[0] ?? null,
  async change(id, { dueOn, ...data }) {
    await tx.followUp.update({
      where: { id },
      data: {
        ...data,
        ...(dueOn && { dueOn: ports.days.write(dueOn) }),
        revision: { increment: 1 },
      },
    });
  },
  async remove(id) {
    await tx.followUp.delete({ where: { id } });
  },
});

async function loadPerson(tx: Tx, ports: FollowUpPorts, id: string) {
  const person = await tx.person.findUnique({
    where: { id },
    select: { archivedAt: true, ...personTarget(ports) },
  });
  return person && { archived: !!person.archivedAt, target: targetOf(person) };
}

const transaction = (
  tx: Tx,
  ports: FollowUpPorts,
  actor: AccountActor,
): FollowUpTransaction => ({
  ...changes(tx, ports),
  loadPerson: (id) => loadPerson(tx, ports, id),
  isAssignable: async (id) =>
    !!(await tx.person.findFirst({
      where: {
        id,
        ...withAccount,
        AND: [ports.peopleWith(actor, "person.read")],
      },
      select: { id: true },
    })),
  create: ({ dueOn, ...input }) =>
    tx.followUp.create({
      data: { ...input, dueOn: ports.days.write(dueOn) },
      select: { id: true, notices: true },
    }),
});

/** Open follow-ups that wait for somebody whom the person may appoint. */
const unassigned = (
  ports: FollowUpPorts,
  actor: Pick<AccountActor, "rights">,
): Prisma.FollowUpWhereInput => ({
  responsibleId: null,
  completedAt: null,
  person: ports.peopleWith(actor, manageFollowUps),
});

function visible(
  ports: FollowUpPorts,
  actor: AccountActor,
  { personId, view, state }: FollowUpsListQuery["filter"],
): Prisma.FollowUpWhereInput {
  const own = { responsibleId: actor.personId };
  const about = (permission: Permission): Prisma.FollowUpWhereInput => {
    const people = ports.peopleWith(actor, permission);
    return Object.keys(people).length ? { person: people } : {};
  };
  const readable = anyOf([own, about(readFollowUps), about(manageFollowUps)]);
  const views = {
    OWN: own,
    UNASSIGNED: unassigned(ports, actor),
    ALL: readable,
  };
  return {
    AND: [
      personId ? { personId, ...readable } : views[view],
      state ? { completedAt: state === "OPEN" ? null : { not: null } } : {},
    ],
  };
}

export function createFollowUpUseCases(
  db: FollowUpDatabase,
  ports: FollowUpPorts,
) {
  const writes = (actor: AccountActor): FollowUpWrites => ({
    ...systemClock,
    today: () => ports.days.today(),
    inTransaction: (work) =>
      db.writeOwned(
        "followups",
        actor.personId,
        (tx) => work(transaction(tx, ports, actor)),
        ports.verify(actor),
      ),
  });
  /** Hands the use case its rights and the transaction. */
  const command =
    <Command, Result>(
      run: (
        actor: FollowUpActor,
        command: Command,
        port: FollowUpWrites,
      ) => Result,
    ) =>
    (actor: AccountActor, input: Command) =>
      run(ports.principal(actor), input, writes(actor));
  return {
    create: command(createFollowUp),
    update: command(updateFollowUp),
    complete: command(completeFollowUp),
    postpone: command(postponeFollowUp),
    delete: command(deleteFollowUp),
    list: (actor: AccountActor, query: FollowUpsListQuery) =>
      db.readOwned("followups", (tx) =>
        listFollowUps(ports.principal(actor), query, {
          list: (filter, window) =>
            findFollowUps(tx, ports, visible(ports, actor, filter), window),
          possibleDuplicates: (personIds) =>
            ports.possibleDuplicates(tx, actor, personIds),
        }),
      ),
    listAssignees: (actor: AccountActor) =>
      db.readOwned("followups", (tx) =>
        tx.person.findMany({
          where: {
            ...withAccount,
            ...anyOf([
              { id: actor.personId },
              ports.peopleWith(actor, "person.read"),
            ]),
          },
          select: personName,
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
        }),
      ),
    countDue: (actor: AccountActor) =>
      db.readOwned("followups", (tx) =>
        tx.followUp.count({
          where: {
            OR: [
              {
                responsibleId: actor.personId,
                completedAt: null,
                dueOn: { lte: ports.days.write(ports.days.today()) },
              },
              unassigned(ports, actor),
            ],
          },
        }),
      ),
  };
}
export type FollowUpUseCases = ReturnType<typeof createFollowUpUseCases>;

/** Creates the follow-up of a routine in its transaction. */
export const createRoutineFollowUps =
  (db: FollowUpDatabase, ports: FollowUpPorts) =>
  (command: CreateRoutineFollowUpCommand) =>
    db.joinOwnedWrite("followups", (tx) =>
      createRoutineFollowUp(command, {
        ...announcements(ports),
        loadPerson: (id) => loadPerson(tx, ports, id),
        hasAccount: (id) => hasAccount(tx, id),
        create: ({ dueOn, ...input }) =>
          tx.followUp.create({
            data: {
              ...input,
              source: "ROUTINE",
              dueOn: ports.days.write(dueOn),
            },
            select: { id: true, notices: true },
          }),
      }),
    );

/** Reminds every morning of what is due. */
export const createFollowUpReminders =
  (db: FollowUpDatabase, ports: FollowUpPorts) => () =>
    remindOfFollowUps({
      ...systemClock,
      today: () => ports.days.today(),
      async due(day) {
        const found = await db.readOwned("followups", (tx) =>
          tx.followUp.findMany({
            where: {
              completedAt: null,
              remindedAt: null,
              dueOn: { lte: ports.days.write(day) },
            },
            select: { id: true },
          }),
        );
        return found.map(({ id }) => id);
      },
      inTransaction: (work) =>
        db.writeOwned("followups", null, (tx) => work(changes(tx, ports))),
    });

/** Shows open follow-ups to whoever is to take care of them. */
export const createFollowUpNotifications = (
  db: FollowUpDatabase,
  ports: FollowUpPorts,
): NotificationSource => ({
  async describe(personId, ids) {
    const rights = await ports.rightsOf(personId);
    return db.readOwned("followups", async (tx) =>
      followUpSubjects(
        await findFollowUps(tx, ports, {
          id: { in: [...ids] },
          completedAt: null,
          OR: [{ responsibleId: personId }, unassigned(ports, { rights })],
        }),
      ),
    );
  },
});
