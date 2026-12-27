import {
  registrationsRegisterGuestCommand,
  type RegistrationsRegisterGuestCommand,
  type StaffGuestInput,
} from "@gemeinde/contracts/guest-registrations";
import type { Registration } from "@gemeinde/contracts/registrations";
import { assertWritable, parseInput, UseCaseError } from "@gemeinde/foundation";
import { givesPlaces } from "../domain/occupancy.js";
import { sameEntries } from "../domain/submission.js";
import {
  enterGuests,
  named,
  type GuestEntryTransaction,
} from "./enter-guests.js";
import type { GuestRequest } from "./guest-registrations.js";
import type { RegistrationActor } from "./offers.js";
import { loadManaged } from "./register-contact.js";

export interface StaffGuestTransaction extends GuestEntryTransaction {
  loadRequest(id: string): Promise<GuestRequest | null>;
  /** Gives the submission the link with which the contact manages it. */
  recordConfirmed(request: {
    id: string;
    offerId: string;
    submissionId: string;
  }): Promise<void>;
}

/** The registrations of an earlier call; raises `conflict` for another one. */
async function repeated(
  tx: StaffGuestTransaction,
  offerId: string,
  input: StaffGuestInput,
) {
  const request = await tx.loadRequest(input.id);
  if (!request) return null;
  const submission =
    request.submissionId && (await tx.loadSubmission(request.submissionId));
  const key = (person: { firstName: string; lastName: string } | undefined) =>
    `${person?.firstName ?? ""} ${person?.lastName ?? ""}`;
  const people = named(input);
  if (
    !submission ||
    request.offerId !== offerId ||
    !sameEntries(
      submission.entries.map((entry) => ({
        ...entry,
        personId: key(
          submission.registrations.find(
            ({ person }) => person.id === entry.personId,
          )?.person,
        ),
      })),
      input.entries.map(({ roleId, values }, index) => ({
        personId: key(people[index]),
        roleId,
        values,
      })),
    )
  )
    throw UseCaseError.conflict(
      "Diese Anmeldung ist bereits mit anderen Angaben eingegangen. Lade die Seite neu.",
    );
  return submission.registrations;
}

export async function registerGuest(
  actor: RegistrationActor,
  command: RegistrationsRegisterGuestCommand,
  port: {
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
    await tx.recordConfirmed({ id: input.id, offerId, submissionId });
    return registrations;
  });
}
