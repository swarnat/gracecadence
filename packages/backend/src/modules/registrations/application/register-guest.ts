import {
  registrationsRegisterGuestCommand,
  type EnteredDetails,
  type RegistrationsRegisterGuestCommand,
  type StaffGuestInput,
} from "@gemeinde/contracts/guest-registrations";
import type { Registration } from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  days,
  parseInput,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import { givesPlaces } from "../domain/occupancy.js";
import { sameContent } from "../domain/submission.js";
import { enterGuests, type GuestEntryTransaction } from "./enter-guests.js";
import type { GuestRequest } from "./guest-registrations.js";
import type { RegistrationActor } from "./offers.js";
import { loadManaged } from "./register-contact.js";

/** How long a repeated call is recognised. */
const repeatTime = days(1);

export interface StaffGuestTransaction extends GuestEntryTransaction {
  loadRequest(id: string): Promise<GuestRequest | null>;
  /** Gives the submission the link with which the contact manages it. */
  recordConfirmed(request: {
    id: string;
    offerId: string;
    submissionId: string;
    /** Kept until then, to tell a repeated call from a changed one. */
    details: EnteredDetails;
    expiresAt: Date;
  }): Promise<void>;
}

/** The registrations of an earlier call; raises `conflict` for another one. */
async function repeated(
  tx: StaffGuestTransaction,
  offerId: string,
  { id, ...details }: StaffGuestInput,
) {
  const request = await tx.loadRequest(id);
  if (!request) return null;
  const submission =
    request.submissionId && (await tx.loadSubmission(request.submissionId));
  if (
    !submission ||
    request.offerId !== offerId ||
    !sameContent(request.details, details)
  )
    throw UseCaseError.conflict(
      "Diese Anmeldung ist bereits mit anderen Angaben eingegangen. Lade die Seite neu.",
    );
  return submission.registrations;
}

export async function registerGuest(
  actor: RegistrationActor,
  command: RegistrationsRegisterGuestCommand,
  port: Clock & {
    today(): string;
    /** Runs the changes to one offer one after another. */
    inTransaction<T>(
      offerId: string,
      work: (tx: StaffGuestTransaction) => Promise<T>,
    ): Promise<T>;
  },
): Promise<Registration[]> {
  assertWritable(actor);
  const { offerId, input } = parseInput(
    registrationsRegisterGuestCommand,
    command,
  );
  return port.inTransaction(offerId, async (tx) => {
    const offer = await loadManaged(actor, tx, offerId);
    const previous = await repeated(tx, offerId, input);
    if (previous) return previous;
    const today = port.today();
    if (!givesPlaces(offer, today))
      throw UseCaseError.invalid(
        "Anmelden kannst du nur für aktive Gruppen und bis zum Ende des Angebots.",
      );
    // Whoever may decide about registrations has just done so.
    const { submissionId, registrations } = await enterGuests(
      tx,
      offer,
      input,
      { today, state: "WAITLISTED" },
    );
    const { id, ...details } = input;
    const expiresAt = new Date(port.now().getTime() + repeatTime);
    await tx.recordConfirmed({
      id,
      offerId,
      submissionId,
      details,
      expiresAt,
    });
    return registrations;
  });
}
