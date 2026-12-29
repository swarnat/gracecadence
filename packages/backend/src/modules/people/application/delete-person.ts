import {
  peopleDeleteCommand,
  type PeopleDeleteCommand,
} from "@gemeinde/contracts/people";
import {
  assertWritable,
  parseInput,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  assertIdentityManagement,
  find,
  type Actor,
  type IdentityLookup,
} from "./people.js";
import { withDuplicates, type DuplicateLookup } from "./duplicates.js";

export interface PersonDeletionTransaction
  extends IdentityLookup, DuplicateLookup {
  /** Removes everything about the people; duplicates come first. */
  erase(personIds: string[]): Promise<void>;
}

export async function deletePerson(
  actor: Actor,
  command: PeopleDeleteCommand,
  port: {
    inTransaction<T>(
      work: (tx: PersonDeletionTransaction) => Promise<T>,
    ): Promise<T>;
  },
) {
  assertWritable(actor);
  const { personId } = parseInput(peopleDeleteCommand, command);
  requirePermission(actor, "person.delete");
  return port.inTransaction(async (tx) => {
    const person = await find(tx, actor, personId);
    // Archiving ended the access and gave services and places to others.
    if (!person.archivedAt)
      throw UseCaseError.conflict(
        "Archiviere die Person zuerst. Danach kannst du sie endgültig löschen.",
      );
    const people = await withDuplicates(tx, personId);
    for (const id of people) await assertIdentityManagement(tx, actor, id);
    await tx.erase(people);
    return { ok: true } as const;
  });
}
