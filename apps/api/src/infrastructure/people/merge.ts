import type { MergePeopleTransaction } from "@gemeinde/backend/people";
import type { Prisma } from "@prisma/client";
import type { AccountReads } from "../../account-reads";
import type { Auth } from "../../auth";
import type { GroupMembershipTransfers } from "../../groups-use-cases";
import type { PersonAssignmentChanges } from "../../service-planning-command";

export function mergeTransaction(
  tx: Pick<Prisma.TransactionClient, "person" | "relationship">,
  reassignAgendaPerson: (from: string, to: string) => Promise<void>,
  memberships: GroupMembershipTransfers,
  assignments: PersonAssignmentChanges,
  changeIdentity: Auth["changeIdentityInTransaction"],
  accountReference: AccountReads["accountReference"],
): MergePeopleTransaction {
  return {
    async loadActivePerson(id) {
      const person = await tx.person.findFirst({
        where: { id, archivedAt: null },
      });
      return person && { ...person, account: await accountReference(id) };
    },
    hasUserMemberships: (ids) => memberships.hasUserMembershipHistory(ids),
    revokeInvitations: (personId) =>
      changeIdentity({
        name: "accounts.revoke-invitations.v1",
        personId,
      }),
    releaseRequestedPositions: (personId) =>
      assignments.change({
        name: "service-assignments.release-for-person.v1",
        personId,
        positions: "requested",
      }),
    checkAssignmentConflicts: (fromPersonId, toPersonId, now) =>
      assignments.checkConflicts({
        name: "service-assignments.check-person-merge.v1",
        fromPersonId,
        toPersonId,
        now,
      }),
    async updatePerson(id, data) {
      await tx.person.update({
        where: { id },
        data,
      });
    },
    transferAccount: (
      accountId,
      fromPersonId,
      toPersonId,
      revokedAt,
      requiresVerification,
    ) =>
      changeIdentity({
        name: "accounts.transfer-person-account.v1",
        accountId,
        fromPersonId,
        toPersonId,
        revokedAt,
        requiresVerification,
      }),
    revokeTokens: (personId, revokedAt) =>
      changeIdentity({
        name: "accounts.revoke-account-links.v1",
        personId,
        revokedAt,
      }),
    transferMemberships: (fromPersonId, toPersonId, archivedAt) =>
      memberships.transfer({
        name: "memberships.transfer-person.v1",
        fromPersonId,
        toPersonId,
        archivedAt,
      }),
    transferAssignments: (fromPersonId, toPersonId) =>
      assignments.change({
        name: "service-assignments.transfer-person.v1",
        fromPersonId,
        toPersonId,
      }),
    transferAgendaTasks: reassignAgendaPerson,
    loadRelationships: (id) =>
      tx.relationship.findMany({
        where: { archivedAt: null, OR: [{ sourceId: id }, { targetId: id }] },
      }),
    async saveRelationship(key) {
      await tx.relationship.upsert({
        where: { sourceId_targetId_kind: key },
        create: key,
        update: { archivedAt: null },
      });
    },
    async archiveRelationship(id, archivedAt) {
      await tx.relationship.update({ where: { id }, data: { archivedAt } });
    },
    async markMerged(id, mergedIntoId, archivedAt) {
      await tx.person.update({
        where: { id },
        data: { archivedAt, mergedIntoId },
      });
    },
  };
}
