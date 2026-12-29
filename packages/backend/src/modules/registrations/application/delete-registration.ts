import {
  registrationsDeleteCommand,
  type RegistrationsDeleteCommand,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
} from "@gemeinde/foundation";
import {
  endRegistration,
  type CancellationTransaction,
} from "./cancel-registration.js";
import { manage, target, type RegistrationActor } from "./offers.js";

export interface RegistrationDeletionTransaction extends CancellationTransaction {
  /** Removes the registration and a submission that is empty then. */
  remove(registrationId: string): Promise<void>;
  /** Shortens the names of guests whom no other registration needs. */
  shortenGuests(personIds: string[]): Promise<void>;
}

export async function deleteRegistration(
  actor: RegistrationActor,
  command: RegistrationsDeleteCommand,
  port: {
    today(): string;
    /** Runs the changes to one offer one after another. */
    inTransaction<T>(
      registrationId: string,
      work: (tx: RegistrationDeletionTransaction) => Promise<T>,
    ): Promise<T>;
  },
) {
  assertWritable(actor);
  const { registrationId } = parseInput(registrationsDeleteCommand, command);
  return port.inTransaction(registrationId, async (tx) => {
    const found = requireFound(await tx.loadRegistration(registrationId));
    const { offer, registration } = found;
    requirePermission(actor, manage, target(offer.group));
    const today = port.today();
    const ended = ["CANCELLED", "REJECTED"].includes(registration.state);
    // Afterwards the membership records that the person took part.
    if (!ended && today <= offer.endsOn)
      await endRegistration(tx, found, { manages: true, today });
    await tx.remove(registrationId);
    await tx.shortenGuests([registration.person.id, found.submittedById]);
    return { ok: true } as const;
  });
}
