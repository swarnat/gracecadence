import {
  registrationsApproveCommand,
  registrationsPrioritizeCommand,
  registrationsRejectCommand,
  type Registration,
  type RegistrationsApproveCommand,
  type RegistrationsPrioritizeCommand,
  type RegistrationsRejectCommand,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  assignPlaces,
  type PlacedOffer,
  type PlacementTransaction,
} from "./assign-places.js";
import { manage, target, type RegistrationActor } from "./offers.js";

type ScopedOffer = PlacedOffer & { group: { campusId: string | null } };
type Submission = { offer: ScopedOffer; registrations: Registration[] };
type Rejection = {
  registration: Registration;
  submittedById: string;
  offer: ScopedOffer;
};

export interface DecisionTransaction extends PlacementTransaction {
  loadOfferSubmission(id: string): Promise<Submission | null>;
  loadRegistration(id: string): Promise<Rejection | null>;
  /** Puts an accepted registration on the waiting list. */
  accept(registrationId: string): Promise<void>;
  reject(registrationId: string): Promise<void>;
  /** Tells the person who submitted the registration. */
  announceRejection(rejection: Rejection): Promise<void>;
  /** Puts the submission in front of all others of its offer. */
  moveToFront(submissionId: string): Promise<void>;
}
type Port = {
  today(): string;
  /** Runs the changes to one offer one after another. */
  inTransaction<T>(
    of: { submissionId: string } | { registrationId: string },
    work: (tx: DecisionTransaction) => Promise<T>,
  ): Promise<T>;
};

const inState = (
  { registrations }: Submission,
  wanted: Registration["state"],
) => registrations.filter(({ state }) => state === wanted);

async function load(
  actor: RegistrationActor,
  tx: DecisionTransaction,
  submissionId: string,
) {
  const submission = requireFound(await tx.loadOfferSubmission(submissionId));
  requirePermission(actor, manage, target(submission.offer.group));
  return submission;
}
const reload = async (tx: DecisionTransaction, submissionId: string) =>
  requireFound(await tx.loadOfferSubmission(submissionId)).registrations;

export async function approveRegistrations(
  actor: RegistrationActor,
  command: RegistrationsApproveCommand,
  port: Port,
): Promise<Registration[]> {
  assertWritable(actor);
  const { submissionId } = parseInput(registrationsApproveCommand, command);
  return port.inTransaction({ submissionId }, async (tx) => {
    const submission = await load(actor, tx, submissionId);
    const { offer, registrations } = submission;
    const requested = inState(submission, "REQUESTED");
    if (!requested.length) {
      if (
        registrations.every(
          ({ state }) => state === "REJECTED" || state === "CANCELLED",
        )
      )
        throw UseCaseError.conflict(
          "Die Anmeldung wurde bereits abgelehnt oder zurückgezogen.",
        );
      return registrations;
    }
    const today = port.today();
    if (today > offer.endsOn)
      throw UseCaseError.invalid("Das Angebot ist bereits zu Ende.");
    for (const { id } of requested) await tx.accept(id);
    await assignPlaces(tx, offer, today);
    return reload(tx, submissionId);
  });
}

export async function prioritizeRegistrations(
  actor: RegistrationActor,
  command: RegistrationsPrioritizeCommand,
  port: Port,
): Promise<Registration[]> {
  assertWritable(actor);
  const { submissionId } = parseInput(registrationsPrioritizeCommand, command);
  return port.inTransaction({ submissionId }, async (tx) => {
    const submission = await load(actor, tx, submissionId);
    if (!inState(submission, "WAITLISTED").length)
      throw UseCaseError.conflict(
        "Die Anmeldung steht nicht mehr auf der Warteliste.",
      );
    await tx.moveToFront(submissionId);
    await assignPlaces(tx, submission.offer, port.today());
    return reload(tx, submissionId);
  });
}

export async function rejectRegistration(
  actor: RegistrationActor,
  command: RegistrationsRejectCommand,
  port: Port,
): Promise<Registration> {
  assertWritable(actor);
  const { registrationId } = parseInput(registrationsRejectCommand, command);
  return port.inTransaction({ registrationId }, async (tx) => {
    const found = requireFound(await tx.loadRegistration(registrationId));
    const { registration, offer } = found;
    requirePermission(actor, manage, target(offer.group));
    const { state } = registration;
    if (state === "REJECTED") return registration;
    if (state === "CONFIRMED" || state === "CANCELLED")
      throw UseCaseError.conflict(
        "Die Anmeldung ist inzwischen bestätigt oder zurückgezogen.",
      );
    await tx.reject(registrationId);
    await tx.announceRejection(found);
    // The others of the submission need fewer places now.
    await assignPlaces(tx, offer, port.today());
    return { ...registration, state: "REJECTED" };
  });
}
