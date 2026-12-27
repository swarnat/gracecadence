import {
  offerDay,
  registrationsSubmitCommand,
  type OfferField,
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
  requireAllowed,
  UseCaseError,
  validateValues,
  type FormValues,
  type Principal,
} from "@gemeinde/foundation";
import { assertAge } from "../domain/applicant.js";
import { isOpen, isPublic } from "../domain/occupancy.js";
import { sameEntries } from "../domain/submission.js";
import {
  assignPlaces,
  type OfferMember,
  type PlacedOffer,
  type PlacementTransaction,
} from "./assign-places.js";
import { target } from "./offers.js";

const apply = "registration.apply";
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
export type RegistrableOffer = PlacedOffer & {
  group: { campusId: string | null; type: OfferType };
  published: boolean;
  /** The active fields of the form in their order. */
  fields: OfferField[];
};
type Submission = {
  offerId: string;
  submittedById: string;
  registrations: Registration[];
  /** What was sent, as stored. */
  entries: RegistrationInput["entries"];
};
type NewSubmission = RegistrationInput & { submittedById: string };
type NewEntry = {
  personId: string;
  roleId: string;
  state: RegistrationState;
  values: FormValues;
};

/** Everybody with an account may register for an offer that is public. */
export const mayApply = (
  actor: Pick<Applicant, "allows">,
  offer: RegistrableOffer,
  today: string,
) => isPublic(offer, today) || actor.allows(apply, target(offer.group));

export interface ApplicantReads {
  /** The person themselves first, then their children; nobody archived. */
  loadApplicants(personId: string): Promise<ApplicantPerson[]>;
}
export interface RegistrationTransaction
  extends ApplicantReads, PlacementTransaction {
  loadOffer(id: string): Promise<RegistrableOffer | null>;
  loadSubmission(id: string): Promise<Submission | null>;
  /** Registrations of the people that are neither rejected nor cancelled. */
  loadCurrent(
    offerId: string,
    personIds: string[],
  ): Promise<{ id: string; personId: string; state: RegistrationState }[]>;
  /** Stores the submission behind all others of the offer. */
  create(
    submission: { id: string; offerId: string; submittedById: string },
    entries: NewEntry[],
  ): Promise<void>;
  cancel(registrationId: string): Promise<void>;
}
/** The answer to a repeated submission; raises `conflict` for another one. */
function repeated(
  previous: Submission,
  { offerId, submittedById, entries }: NewSubmission,
) {
  if (
    previous.offerId !== offerId ||
    previous.submittedById !== submittedById ||
    !sameEntries(previous.entries, entries)
  )
    throw UseCaseError.conflict(
      "Diese Anmeldung ist bereits mit anderen Angaben eingegangen. Lade die Seite neu und wende dich für Änderungen an die Leitung.",
    );
  return previous.registrations;
}

type Terms = {
  /** Who may be registered. */
  people: ApplicantPerson[];
  /** Whether the registration is accepted already. */
  state: "REQUESTED" | "WAITLISTED";
  /** The message for anybody else. */
  outsider: string;
};
export function checkEntries(
  offer: RegistrableOffer,
  entries: RegistrationInput["entries"],
  { people, state, outsider }: Terms,
): NewEntry[] {
  if (new Set(entries.map(({ personId }) => personId)).size !== entries.length)
    throw UseCaseError.invalid("Jede Person lässt sich nur einmal anmelden.");
  return entries.map(({ personId, roleId, values }) => {
    const person = people.find(({ id }) => id === personId);
    if (!person) throw UseCaseError.forbidden(outsider);
    if (!offer.occupyingRoleIds.includes(roleId))
      throw UseCaseError.invalid("Wähle eine Rolle dieses Angebots.");
    assertAge(person, offer);
    return {
      personId,
      roleId,
      state,
      values: validateValues(offer.fields, values, {}),
    };
  });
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

/**
 * Stores a submission and gives away places. The caller has checked the right
 * and whether the offer takes registrations.
 */
export async function enterSubmission(
  tx: RegistrationTransaction,
  offer: RegistrableOffer,
  {
    submission,
    today,
    ...terms
  }: Terms & {
    submission: NewSubmission;
    today: string;
  },
) {
  const { id, offerId, submittedById } = submission;
  const entries = checkEntries(offer, submission.entries, terms);
  const members = await tx.loadMembers(offer.group.id, offerDay(offer, today));
  await assertNew(
    tx,
    offerId,
    terms.people.filter((person) =>
      entries.some(({ personId }) => personId === person.id),
    ),
    members,
  );
  await tx.create({ id, offerId, submittedById }, entries);
  await assignPlaces(tx, offer, today, id);
  return requireFound(await tx.loadSubmission(id)).registrations;
}

/** The registrations of a submission that arrived before, if any. */
export async function findRepeated(
  tx: RegistrationTransaction,
  submission: NewSubmission,
) {
  const previous = await tx.loadSubmission(submission.id);
  return previous && repeated(previous, submission);
}

/** The roles a registration can have. */
export const bookableRoles = (offer: RegistrableOffer) =>
  offer.group.type.roles.filter(({ id }) =>
    offer.occupyingRoleIds.includes(id),
  );

/** The fields without the level, which only matters to the staff. */
export const formFields = ({ fields }: RegistrableOffer) =>
  fields.map(({ id, label, kind, required, archived, options }) => ({
    id,
    label,
    kind,
    required,
    archived,
    options,
  }));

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
  const submission = { ...input, submittedById: actor.personId };
  return port.inTransaction(input.offerId, async (tx) => {
    const previous = await findRepeated(tx, submission);
    if (previous) return previous;
    const offer = requireFound(await tx.loadOffer(input.offerId));
    const today = port.today();
    requireAllowed(mayApply(actor, offer, today));
    if (!isOpen(offer, today))
      throw UseCaseError.invalid(
        "Für dieses Angebot ist keine Anmeldung mehr möglich.",
      );
    return enterSubmission(tx, offer, {
      submission,
      today,
      people: await tx.loadApplicants(actor.personId),
      state: offer.approval === "AUTOMATIC" ? "WAITLISTED" : "REQUESTED",
      outsider: "Du kannst nur dich selbst und deine Kinder anmelden.",
    });
  });
}
