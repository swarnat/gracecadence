import type {
  Announcements,
  ListedFollowUp,
} from "@gemeinde/backend/followups";
import type { Prisma } from "@prisma/client";
import type { FollowUpDatabase, FollowUpPorts, Tx } from "./ports";

export const personName = {
  id: true,
  firstName: true,
  lastName: true,
} as const;

/**
 * Prisma matches nothing for an empty clause inside `OR`, although it stands
 * for everything on its own.
 */
export const anyOf = <Clause extends object>(clauses: Clause[]) =>
  clauses.some((clause) => !Object.keys(clause).length) ? {} : { OR: clauses };

/** Only somebody with an account can open a follow-up. */
export const withAccount = {
  archivedAt: null,
  account: { is: { archivedAt: null } },
} satisfies Prisma.PersonWhereInput;

/** Whether the person could open a follow-up. */
export const hasAccount = async (tx: Tx, id: string) =>
  !!(await tx.person.findFirst({
    where: { id, ...withAccount },
    select: { id: true },
  }));

/** The same answer for modules that send requests to somebody. */
export const createAccountCheck =
  (db: Pick<FollowUpDatabase, "readOwned">) => (personId: string) =>
    db.readOwned("followups", (tx) => hasAccount(tx, personId));

export const personTarget = (ports: Pick<FollowUpPorts, "activeMemberships">) =>
  ({
    campusId: true,
    memberships: {
      where: ports.activeMemberships(),
      select: { groupId: true },
    },
  }) satisfies Prisma.PersonSelect;
export const targetOf = ({
  campusId,
  memberships,
}: {
  campusId: string | null;
  memberships: { groupId: string }[];
}) => ({ campusId, groupIds: memberships.map(({ groupId }) => groupId) });

/** Finds follow-ups with everything the rules need. */
export async function findFollowUps(
  tx: Tx,
  ports: FollowUpPorts,
  where: Prisma.FollowUpWhereInput,
  window: { offset?: number; limit?: number } = {},
): Promise<(ListedFollowUp & { notices: number })[]> {
  const rows = await tx.followUp.findMany({
    where,
    select: {
      id: true,
      title: true,
      note: true,
      result: true,
      source: true,
      dueOn: true,
      createdAt: true,
      completedAt: true,
      revision: true,
      notices: true,
      responsibleId: true,
      responsible: { select: personName },
      person: {
        select: {
          ...personName,
          email: true,
          phone: true,
          ...personTarget(ports),
        },
      },
    },
    // Open ones come first, by their due day.
    orderBy: [
      { completedAt: { sort: "desc", nulls: "first" } },
      { dueOn: "asc" },
      { id: "asc" },
    ],
    skip: window.offset,
    take: window.limit,
  });
  return rows.map(({ person, dueOn, ...row }) => {
    const { id, firstName, lastName, email, phone } = person;
    return {
      ...row,
      dueOn: ports.days.read(dueOn),
      person: { id, firstName, lastName },
      contact: { email, phone },
      target: targetOf(person),
    };
  });
}

export const announcements = ({
  notifier,
  holders,
}: Pick<FollowUpPorts, "notifier" | "holders">): Announcements => ({
  async announce({ id, responsibleId, target }, version, exceptId) {
    const personIds = responsibleId
      ? [responsibleId]
      : await holders("followup.manage", target);
    await notifier.notify({
      category: "TASK",
      subjectId: id,
      version,
      personIds: personIds.filter((personId) => personId !== exceptId),
    });
  },
});
