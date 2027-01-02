import { transferMemberships } from "@gemeinde/backend/groups";
import type { Database } from "../../database";
import type { GroupMembershipTransfers } from "../../groups-use-cases";

export function createGroupMembershipTransfers(
  db: Database,
): GroupMembershipTransfers {
  return {
    hasUserMembershipHistory: (personIds) =>
      db.joinOwnedWrite(
        "groups",
        async ({ membership }) =>
          !!(await membership.findFirst({
            where: {
              personId: { in: personIds },
              archivedAt: null,
              group: { type: { purpose: "USER" } },
            },
            select: { id: true },
          })),
      ),
    transfer: (command) =>
      db.joinOwnedWrite("groups", async ({ membership, groupContact }) => {
        await groupContact.updateMany({
          where: { personId: command.fromPersonId },
          data: { personId: command.toPersonId },
        });
        await transferMemberships(command, {
          loadMemberships: (personId, groupId) =>
            membership.findMany({
              where: { personId, groupId, archivedAt: null },
              orderBy: groupId ? { validFrom: "asc" } : undefined,
            }),
          async transferMembership(id, personId) {
            await membership.update({ where: { id }, data: { personId } });
          },
          async archiveMembership(id, archivedAt) {
            await membership.update({ where: { id }, data: { archivedAt } });
          },
          async addMembership(personId, data) {
            await membership.create({ data: { personId, ...data } });
          },
        });
      }),
  };
}
