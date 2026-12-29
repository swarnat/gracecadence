import {
  peopleDiscloseCommand,
  type Disclosure,
  type PeopleDiscloseCommand,
  type PersonData,
} from "@gemeinde/contracts/disclosure";
import {
  assertWritable,
  parseInput,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import { withDuplicates, type DuplicateLookup } from "./duplicates.js";
import {
  assertIdentityManagement,
  find,
  type Actor,
  type IdentityLookup,
} from "./people.js";

export interface PersonDisclosureTransaction
  extends IdentityLookup, DuplicateLookup {
  /** What all modules store about the people. */
  collect(personIds: string[]): Promise<PersonData>;
  /** Records in the audit log that the actor saw everything. */
  log(personId: string): Promise<void>;
}

export async function disclosePerson(
  actor: Actor,
  command: PeopleDiscloseCommand,
  port: {
    now(): Date;
    inTransaction<T>(
      work: (tx: PersonDisclosureTransaction) => Promise<T>,
    ): Promise<T>;
  },
): Promise<Disclosure> {
  assertWritable(actor);
  const { personId } = parseInput(peopleDiscloseCommand, command);
  requirePermission(actor, "person.disclose");
  return port.inTransaction(async (tx) => {
    const { id, firstName, lastName, mergedIntoId } = await find(
      tx,
      actor,
      personId,
    );
    if (mergedIntoId)
      throw UseCaseError.conflict(
        "Dieser Datensatz wurde zusammengeführt. Erstelle die Auskunft bei der behaltenen Person.",
      );
    const people = await withDuplicates(tx, personId);
    for (const each of people) await assertIdentityManagement(tx, actor, each);
    // The person themselves comes first.
    const data = await tx.collect(people.reverse());
    await tx.log(personId);
    return {
      createdAt: port.now().toISOString(),
      person: { id, firstName, lastName },
      data,
    };
  });
}
