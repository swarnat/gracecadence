import {
  registrationsCancelCommand,
  type Registration,
  type RegistrationsCancelCommand,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
  type Principal,
} from "@gemeinde/foundation";
import { withinDeadline } from "../domain/occupancy.js";
import {
  assignPlaces,
  type PlacedOffer,
  type PlacementTransaction,
} from "./assign-places.js";
import { manage, target } from "./offers.js";
import type { ApplicantReads } from "./registrations.js";

type CancellingActor = Principal<
  typeof manage,
  { groupIds: string[]; campusId: string | null }
> & { personId: string };

type CancellableRegistration = {
  registration: Registration;
  roleId: string;
  submittedById: string;
  offer: PlacedOffer & { group: { campusId: string | null } };
};
export interface CancellationTransaction
  extends ApplicantReads, PlacementTransaction {
  loadRegistration(id: string): Promise<CancellableRegistration | null>;
  cancel(registrationId: string): Promise<void>;
  /** Ends the person's memberships with these roles; `endsOn` is free. */
  withdraw(member: {
    groupId: string;
    personId: string;
    roleIds: string[];
    endsOn: string;
  }): Promise<void>;
}

async function isOwn(
  tx: ApplicantReads,
  actorId: string,
  { registration, submittedById }: CancellableRegistration,
) {
  if (submittedById === actorId) return true;
  const people = await tx.loadApplicants(actorId);
  return people.some(({ id }) => id === registration.person.id);
}

/**
 * Cancels the registration and gives the place away. The caller has checked
 * whose it is.
 */
export async function endRegistration(
  tx: CancellationTransaction,
  { registration, offer, roleId }: CancellableRegistration,
  { manages, today }: { manages: boolean; today: string },
): Promise<Registration> {
  const { id: registrationId, state, person } = registration;
  if (state === "CANCELLED") return registration;
  if (state === "REJECTED")
    throw UseCaseError.conflict("Die Anmeldung wurde bereits abgelehnt.");
  if (!manages && !withinDeadline(offer, today))
    throw UseCaseError.invalid(
      "Die Frist ist abgelaufen. Wende dich für eine Abmeldung an die Leitung.",
    );
  await tx.cancel(registrationId);
  if (state === "CONFIRMED")
    await tx.withdraw({
      groupId: offer.group.id,
      personId: person.id,
      // The staff may have given the person another role with a place.
      roleIds: [...new Set([roleId, ...offer.occupyingRoleIds])],
      endsOn: today,
    });
  await assignPlaces(tx, offer, today);
  return { ...registration, state: "CANCELLED" };
}

export async function cancelRegistration(
  actor: CancellingActor,
  command: RegistrationsCancelCommand,
  port: {
    today(): string;
    /** Runs the changes to one offer one after another. */
    inTransaction<T>(
      registrationId: string,
      work: (tx: CancellationTransaction) => Promise<T>,
    ): Promise<T>;
  },
): Promise<Registration> {
  assertWritable(actor);
  const { registrationId } = parseInput(registrationsCancelCommand, command);
  return port.inTransaction(registrationId, async (tx) => {
    const found = requireFound(await tx.loadRegistration(registrationId));
    const manages = actor.allows(manage, target(found.offer.group));
    requireAllowed(manages || (await isOwn(tx, actor.personId, found)));
    return endRegistration(tx, found, { manages, today: port.today() });
  });
}
