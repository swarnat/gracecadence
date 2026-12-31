import type { MergePeopleTransaction } from "@gemeinde/backend/people";
import type { Prisma } from "@prisma/client";
import type { AccountReads } from "../../account-reads";
import type { Auth } from "../../auth";
import type { FollowUpTransfers } from "../../followups-use-cases";
import type { NewsletterTransfers } from "../../newsletters-use-cases";
import type { RoutineTransfers } from "../../routines-use-cases";
import type { GroupMembershipTransfers } from "../../groups-use-cases";
import type { RegistrationTransfers } from "../../registrations-use-cases";
import type { PersonAssignmentChanges } from "../../service-planning-command";

type Tx = Pick<Prisma.TransactionClient, "person" | "relationship">;

/** The other modules a merge moves data through. */
export interface MergeDeps {
  readonly reassignAgendaPerson: (from: string, to: string) => Promise<void>;
  readonly memberships: GroupMembershipTransfers;
  readonly transferRegistrations: RegistrationTransfers;
  readonly transferFollowUps: FollowUpTransfers;
  readonly transferRoutines: RoutineTransfers;
  readonly transferNewsletters: NewsletterTransfers;
  readonly assignments: PersonAssignmentChanges;
  readonly changeIdentity: Auth["changeIdentityInTransaction"];
  readonly accountReference: AccountReads["accountReference"];
}

function relationshipRecords(
  tx: Tx,
): Pick<
  MergePeopleTransaction,
  "loadRelationships" | "saveRelationship" | "archiveRelationship"
> {
  return {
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
  };
}

function identityChanges(
  changeIdentity: MergeDeps["changeIdentity"],
): Pick<
  MergePeopleTransaction,
  "revokeInvitations" | "transferAccount" | "revokeTokens"
> {
  return {
    revokeInvitations: (personId) =>
      changeIdentity({
        name: "accounts.revoke-invitations.v1",
        personId,
      }),
    transferAccount: (transfer) =>
      changeIdentity({
        name: "accounts.transfer-person-account.v1",
        ...transfer,
      }),
    revokeTokens: (personId, revokedAt) =>
      changeIdentity({
        name: "accounts.revoke-account-links.v1",
        personId,
        revokedAt,
      }),
  };
}

/** Moves what other modules store about the person. */
const recordTransfers = ({
  transferRegistrations,
  transferFollowUps,
  transferRoutines,
  transferNewsletters,
}: MergeDeps): Pick<
  MergePeopleTransaction,
  | "transferRegistrations"
  | "transferFollowUps"
  | "transferRoutines"
  | "transferNewsletters"
> => ({
  transferRegistrations: (fromPersonId, toPersonId) =>
    transferRegistrations({
      name: "registrations.transfer-person.v1",
      fromPersonId,
      toPersonId,
    }),
  transferFollowUps: (fromPersonId, toPersonId) =>
    transferFollowUps({
      name: "followups.transfer-person.v1",
      fromPersonId,
      toPersonId,
    }),
  transferRoutines: (fromPersonId, toPersonId) =>
    transferRoutines({
      name: "routines.transfer-person.v1",
      fromPersonId,
      toPersonId,
    }),
  transferNewsletters: (fromPersonId, toPersonId) =>
    transferNewsletters({
      name: "newsletters.transfer-person.v1",
      fromPersonId,
      toPersonId,
    }),
});

export function mergeTransaction(
  tx: Tx,
  deps: MergeDeps,
): MergePeopleTransaction {
  const {
    reassignAgendaPerson,
    memberships,
    assignments,
    changeIdentity,
    accountReference,
  } = deps;
  return {
    ...relationshipRecords(tx),
    ...identityChanges(changeIdentity),
    async loadActivePerson(id) {
      const person = await tx.person.findFirst({
        where: { id, archivedAt: null },
      });
      return person && { ...person, account: await accountReference(id) };
    },
    hasUserMemberships: (ids) => memberships.hasUserMembershipHistory(ids),
    releaseRequestedPositions: (personId) =>
      assignments.change({
        name: "service-assignments.release-for-person.v1",
        personId,
        positions: "requested",
      }),
    checkAssignmentConflicts: (fromPersonId, toPersonId, now) =>
      assignments.checkConflicts({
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
    ...recordTransfers(deps),
    async markMerged(id, mergedIntoId, archivedAt) {
      await tx.person.update({
        where: { id },
        data: { archivedAt, mergedIntoId },
      });
    },
  };
}
