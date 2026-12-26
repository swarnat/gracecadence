import type { GroupInput } from "@gemeinde/contracts/groups";
import {
  offerDay,
  registrationsSubmitCommand,
  takenPlaces,
  type OfferField,
  type OfferInput,
  type OfferType,
  type Registration,
  type RegistrationInput,
  type RegistrationsSubmitCommand,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  UseCaseError,
  validateValues,
  type FormValues,
  type Principal,
} from "@gemeinde/foundation";
import { assertAge } from "../domain/applicant.js";
import { placeBundles } from "../domain/placement.js";
import { target } from "./offers.js";

export const apply = "registration.apply";
export type Applicant = Principal<
  typeof apply,
  { groupIds: string[]; campusId: string | null }
> & { personId: string };

/** Somebody the actor may register. */
type ApplicantPerson = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
};
export type RegistrableOffer = OfferInput & {
  id: string;
  group: {
    id: string;
    name: string;
    campusId: string | null;
    state: GroupInput["state"];
    type: OfferType;
  };
  /** The active fields of the form in their order. */
  fields: OfferField[];
};
export type OfferMember = {
  personId: string;
  roleId: string;
  state: "ACTIVE" | "PENDING";
};
type Submission = {
  offerId: string;
  submittedById: string;
  registrations: Registration[];
  /** What was sent, as stored. */
  entries: RegistrationInput["entries"];
};
type Waiting = {
  id: string;
  registrations: { id: string; personId: string; roleId: string }[];
};
type NewEntry = {
  personId: string;
  roleId: string;
  state: RegistrationState;
  values: FormValues;
};

export interface RegistrationReads {
  /** The person themselves first, then their children; nobody archived. */
  loadApplicants(personId: string): Promise<ApplicantPerson[]>;
  /** People with an active or requested membership on the day, not archived. */
  loadMembers(groupId: string, day: string): Promise<OfferMember[]>;
}
export interface RegistrationTransaction extends RegistrationReads {
  loadOffer(id: string): Promise<RegistrableOffer | null>;
  loadSubmission(id: string): Promise<Submission | null>;
  /** Registrations of the people that are neither rejected nor cancelled. */
  loadCurrent(
    offerId: string,
    personIds: string[],
  ): Promise<{ id: string; personId: string; state: RegistrationState }[]>;
  /** Waiting registrations of people who are not archived, oldest first. */
  loadWaiting(offerId: string): Promise<Waiting[]>;
  /** Stores the submission behind all others of the offer. */
  create(
    submission: { id: string; offerId: string; submittedById: string },
    entries: NewEntry[],
  ): Promise<void>;
  confirm(registrationId: string): Promise<void>;
  cancel(registrationId: string): Promise<void>;
  /** Starts a membership in the group. */
  enroll(member: {
    groupId: string;
    personId: string;
    roleId: string;
    validFrom: string;
  }): Promise<void>;
}
export const isOpen = (offer: RegistrableOffer, today: string) =>
  offer.group.state === "ACTIVE" && today <= offer.deadline;

export const freePlaces = (offer: RegistrableOffer, members: OfferMember[]) =>
  offer.capacity -
  takenPlaces(
    members.filter(({ state }) => state === "ACTIVE"),
    offer,
  );

/** Entries as comparable text; blank answers count as missing. */
const fingerprint = (entries: RegistrationInput["entries"]) =>
  entries
    .map(({ personId, roleId, values }) =>
      JSON.stringify([
        personId,
        roleId,
        ...Object.entries(values)
          .map(([field, value]): [string, FormValues[string]] => [
            field,
            typeof value === "string" ? value.trim() : value,
          ])
          .filter(([, value]) => value !== "")
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ]),
    )
    .sort()
    .join();

/** The answer to a repeated submission; raises `conflict` for another one. */
function repeated(
  previous: Submission,
  { offerId, entries }: RegistrationInput,
  personId: string,
) {
  if (
    previous.offerId !== offerId ||
    previous.submittedById !== personId ||
    fingerprint(previous.entries) !== fingerprint(entries)
  )
    throw UseCaseError.conflict(
      "Diese Anmeldung ist bereits mit anderen Angaben eingegangen. Lade die Seite neu und wende dich für Änderungen an die Leitung.",
    );
  return previous.registrations;
}

function checkEntries(
  offer: RegistrableOffer,
  entries: RegistrationInput["entries"],
  people: ApplicantPerson[],
): NewEntry[] {
  if (new Set(entries.map(({ personId }) => personId)).size !== entries.length)
    throw UseCaseError.invalid("Jede Person lässt sich nur einmal anmelden.");
  return entries.map(({ personId, roleId, values }) => {
    const person = people.find(({ id }) => id === personId);
    if (!person)
      throw UseCaseError.forbidden(
        "Du kannst nur dich selbst und deine Kinder anmelden.",
      );
    if (!offer.occupyingRoleIds.includes(roleId))
      throw UseCaseError.invalid("Wähle eine Rolle dieses Angebots.");
    assertAge(person, offer);
    return {
      personId,
      roleId,
      state: offer.approval === "AUTOMATIC" ? "WAITLISTED" : "REQUESTED",
      values: validateValues(offer.fields, values, {}),
    };
  });
}

/** Gives the free places to the waiting registrations. */
async function assignPlaces(
  tx: RegistrationTransaction,
  offer: RegistrableOffer,
  members: OfferMember[],
  today: string,
) {
  const active = new Set(
    members
      .filter(({ state }) => state === "ACTIVE")
      .map(({ personId }) => personId),
  );
  const waiting = await tx.loadWaiting(offer.id);
  const placed = placeBundles(
    waiting.map(({ id, registrations }) => ({
      id,
      size: registrations.filter(({ personId }) => !active.has(personId))
        .length,
    })),
    freePlaces(offer, members),
    offer.strictOrder,
  );
  for (const { id, registrations } of waiting) {
    if (!placed.has(id)) continue;
    for (const { id: registrationId, personId, roleId } of registrations) {
      await tx.confirm(registrationId);
      // The staff may have entered somebody who was still waiting.
      if (!active.has(personId))
        await tx.enroll({
          groupId: offer.group.id,
          personId,
          roleId,
          validFrom: today,
        });
    }
  }
}

/**
 * Raises `conflict` for people who already take part. A confirmed registration
 * of somebody whom the staff took out since then ends here.
 */
async function assertNew(
  tx: RegistrationTransaction,
  offerId: string,
  people: ApplicantPerson[],
  members: OfferMember[],
) {
  const current = await tx.loadCurrent(
    offerId,
    people.map(({ id }) => id),
  );
  const taking = new Set([
    ...members.map(({ personId }) => personId),
    ...current
      .filter(({ state }) => state !== "CONFIRMED")
      .map(({ personId }) => personId),
  ]);
  const known = people.find(({ id }) => taking.has(id));
  if (known)
    throw UseCaseError.conflict(`${known.firstName} ist bereits angemeldet.`);
  for (const { id } of current) await tx.cancel(id);
}

export async function submitRegistration(
  actor: Applicant,
  command: RegistrationsSubmitCommand,
  port: {
    today(): string;
    /** Runs the submissions of one offer one after another. */
    inTransaction<T>(
      offerId: string,
      work: (tx: RegistrationTransaction) => Promise<T>,
    ): Promise<T>;
  },
): Promise<Registration[]> {
  assertWritable(actor);
  const { input } = parseInput(registrationsSubmitCommand, command);
  const { id, offerId } = input;
  return port.inTransaction(offerId, async (tx) => {
    const previous = await tx.loadSubmission(id);
    if (previous) return repeated(previous, input, actor.personId);
    const offer = requireFound(await tx.loadOffer(offerId));
    requirePermission(actor, apply, target(offer.group));
    const today = port.today();
    if (!isOpen(offer, today))
      throw UseCaseError.invalid(
        "Für dieses Angebot ist keine Anmeldung mehr möglich.",
      );
    const people = await tx.loadApplicants(actor.personId);
    const entries = checkEntries(offer, input.entries, people);
    const members = await tx.loadMembers(
      offer.group.id,
      offerDay(offer, today),
    );
    await assertNew(
      tx,
      offerId,
      people.filter((person) =>
        entries.some(({ personId }) => personId === person.id),
      ),
      members,
    );
    await tx.create({ id, offerId, submittedById: actor.personId }, entries);
    if (offer.approval === "AUTOMATIC")
      await assignPlaces(tx, offer, members, today);
    return requireFound(await tx.loadSubmission(id)).registrations;
  });
}
