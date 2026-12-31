import {
  mergePeopleCommand,
  type MergePeopleCommand,
  type PersonField,
} from "@gemeinde/contracts/people";
import {
  assertWritable,
  parseInput,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import { transferRelationship } from "../domain/merge.js";
import { type Actor } from "./people.js";

type MergePerson = Record<PersonField, string | Date | null> & {
  id: string;
  email: string | null;
  account: { id: string } | null;
};
type Relationship = {
  id: string;
  sourceId: string;
  targetId: string;
  kind: "SPOUSE" | "PARENT" | "CHILD";
};

export interface MergePeopleTransaction {
  loadActivePerson(id: string): Promise<MergePerson | null>;
  hasUserMemberships(ids: string[]): Promise<boolean>;
  revokeInvitations(id: string): Promise<void>;
  releaseRequestedPositions(id: string): Promise<void>;
  checkAssignmentConflicts(
    dropId: string,
    keepId: string,
    now: Date,
  ): Promise<void>;
  updatePerson(
    id: string,
    changes: Record<string, string | Date | null>,
  ): Promise<void>;
  transferAccount(transfer: {
    accountId: string;
    fromPersonId: string;
    toPersonId: string;
    revokedAt: Date;
    requiresVerification: boolean;
  }): Promise<void>;
  revokeTokens(id: string, now: Date): Promise<void>;
  transferMemberships(dropId: string, keepId: string, now: Date): Promise<void>;
  transferAssignments(dropId: string, keepId: string): Promise<void>;
  transferAgendaTasks(dropId: string, keepId: string): Promise<void>;
  transferRegistrations(dropId: string, keepId: string): Promise<void>;
  transferFollowUps(dropId: string, keepId: string): Promise<void>;
  transferRoutines(dropId: string, keepId: string): Promise<void>;
  transferNewsletters(dropId: string, keepId: string): Promise<void>;
  loadRelationships(id: string): Promise<Relationship[]>;
  saveRelationship(relation: Omit<Relationship, "id">): Promise<void>;
  archiveRelationship(id: string, now: Date): Promise<void>;
  markMerged(dropId: string, keepId: string, now: Date): Promise<void>;
}

export async function mergePeople(
  command: MergePeopleCommand,
  actor: Actor,
  port: {
    now(): Date;
    inTransaction<T>(
      work: (tx: MergePeopleTransaction) => Promise<T>,
    ): Promise<T>;
  },
) {
  assertWritable(actor);
  requirePermission(actor, "person.merge");
  requirePermission(actor, "person.edit", {}, 5);
  requirePermission(actor, "person.read", {}, 5);
  const {
    personId: keepId,
    input: { sourceId: dropId, takeFromSource },
  } = parseInput(mergePeopleCommand, command);
  if (keepId === dropId)
    throw UseCaseError.invalid("Wähle zwei verschiedene Personen aus.");

  return port.inTransaction(async (tx) => {
    const [keep, drop] = await Promise.all([
      tx.loadActivePerson(keepId),
      tx.loadActivePerson(dropId),
    ]);
    if (!keep || !drop)
      throw UseCaseError.invalid("Beide Personen müssen aktiv sein.");
    if (await tx.hasUserMemberships([keepId, dropId]))
      requirePermission(actor, "access.manage");
    if (keep.account && drop.account)
      throw UseCaseError.conflict(
        "Beide Personen haben ein Konto. Die Kontenzuordnung muss vor der Zusammenführung geklärt sein.",
      );
    const now = port.now();
    const changes = Object.fromEntries(
      takeFromSource.map((field) => [field, drop[field]]),
    );
    const email = Object.hasOwn(changes, "email") ? changes.email : keep.email;
    // An open invitation must not set up the account of the duplicate anew.
    if (drop.account || email !== keep.email)
      await tx.revokeInvitations(keepId);
    if (email !== keep.email) await tx.releaseRequestedPositions(keepId);
    if (email !== drop.email) await tx.releaseRequestedPositions(dropId);
    await tx.checkAssignmentConflicts(dropId, keepId, now);
    await tx.updatePerson(keepId, changes);
    if (drop.account)
      await tx.transferAccount({
        accountId: drop.account.id,
        fromPersonId: dropId,
        toPersonId: keepId,
        revokedAt: now,
        requiresVerification: !actor.allows("access.manage"),
      });
    await tx.revokeTokens(dropId, now);
    await tx.transferMemberships(dropId, keepId, now);
    await tx.transferAssignments(dropId, keepId);
    await tx.transferAgendaTasks(dropId, keepId);
    await tx.transferRegistrations(dropId, keepId);
    await tx.transferFollowUps(dropId, keepId);
    await tx.transferRoutines(dropId, keepId);
    await tx.transferNewsletters(dropId, keepId);
    for (const relation of await tx.loadRelationships(dropId)) {
      const revised = transferRelationship(relation, dropId, keepId);
      if (revised) await tx.saveRelationship(revised);
      await tx.archiveRelationship(relation.id, now);
    }
    await tx.markMerged(dropId, keepId, now);
    return { ok: true } as const;
  });
}
