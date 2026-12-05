import {
  mergePeopleCommand,
  type MergePeopleCommand,
  type PersonField,
} from "@gemeinde/contracts/people";
import { UseCaseError } from "@gemeinde/foundation";
import { transferRelationship } from "../domain/merge.js";
import { assert, assertWrite, type Actor } from "./people.js";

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
  transferAccount(
    accountId: string,
    dropId: string,
    keepId: string,
    now: Date,
    requiresVerification: boolean,
  ): Promise<void>;
  revokeTokens(id: string, now: Date): Promise<void>;
  transferMemberships(dropId: string, keepId: string, now: Date): Promise<void>;
  transferAssignments(dropId: string, keepId: string): Promise<void>;
  transferAgendaTasks(dropId: string, keepId: string): Promise<void>;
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
  assertWrite(actor);
  assert(actor, "person.merge");
  assert(actor, "person.edit", {}, 5);
  assert(actor, "person.read", {}, 5);
  const parsed = mergePeopleCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const {
    personId: keepId,
    input: { sourceId: dropId, takeFromSource },
  } = parsed.data;
  if (keepId === dropId)
    throw new UseCaseError("invalid", "Wähle zwei verschiedene Personen aus.");

  return port.inTransaction(async (tx) => {
    const [keep, drop] = await Promise.all([
      tx.loadActivePerson(keepId),
      tx.loadActivePerson(dropId),
    ]);
    if (!keep || !drop)
      throw new UseCaseError("invalid", "Beide Personen müssen aktiv sein.");
    if (await tx.hasUserMemberships([keepId, dropId]))
      assert(actor, "access.manage");
    if (keep.account && drop.account)
      throw new UseCaseError(
        "conflict",
        "Beide Personen haben ein Konto. Die Kontenzuordnung muss vor der Zusammenführung geklärt sein.",
      );
    const now = port.now();
    const changes = Object.fromEntries(
      takeFromSource.map((field) => [field, drop[field]]),
    );
    const email = Object.hasOwn(changes, "email") ? changes.email : keep.email;
    if (email !== keep.email) {
      await tx.revokeInvitations(keepId);
      await tx.releaseRequestedPositions(keepId);
    }
    if (email !== drop.email) await tx.releaseRequestedPositions(dropId);
    await tx.checkAssignmentConflicts(dropId, keepId, now);
    await tx.updatePerson(keepId, changes);
    if (drop.account)
      await tx.transferAccount(
        drop.account.id,
        dropId,
        keepId,
        now,
        !actor.allows("access.manage"),
      );
    await tx.revokeTokens(dropId, now);
    await tx.transferMemberships(dropId, keepId, now);
    await tx.transferAssignments(dropId, keepId);
    await tx.transferAgendaTasks(dropId, keepId);
    for (const relation of await tx.loadRelationships(dropId)) {
      const revised = transferRelationship(relation, dropId, keepId);
      if (revised) await tx.saveRelationship(revised);
      await tx.archiveRelationship(relation.id, now);
    }
    await tx.markMerged(dropId, keepId, now);
    return { ok: true } as const;
  });
}
