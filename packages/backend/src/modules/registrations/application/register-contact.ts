import {
  registrationsGetFormQuery,
  registrationsRegisterCommand,
  type Registration,
  type RegistrationForm,
  type RegistrationsGetFormQuery,
  type RegistrationsRegisterCommand,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import { givesPlaces } from "../domain/occupancy.js";
import { manage, target, type RegistrationActor } from "./offers.js";
import {
  bookableRoles,
  enterSubmission,
  findRepeated,
  formFields,
  type ApplicantReads,
  type RegistrableOffer,
  type RegistrationTransaction,
} from "./registrations.js";

/** Here `loadApplicants` returns only people whom the actor may see. */
export interface ContactReads extends ApplicantReads {
  loadOffer(id: string): Promise<RegistrableOffer | null>;
}

export async function loadManaged(
  actor: RegistrationActor,
  reads: Pick<ContactReads, "loadOffer">,
  offerId: string,
) {
  const offer = requireFound(await reads.loadOffer(offerId));
  requirePermission(actor, manage, target(offer.group));
  return offer;
}

interface ContactTransaction extends RegistrationTransaction, ContactReads {
  /** Whether the actor already has every right a place would give them. */
  mayEnroll(personId: string, groupId: string): Promise<boolean>;
  seesBirthDate(personId: string): Promise<boolean>;
}

/**
 * A place in the group must not open data to the actor that they could not
 * see before, and the check of the age must not tell them a birth date.
 */
async function assertReachable(
  tx: ContactTransaction,
  offer: RegistrableOffer,
  personIds: string[],
) {
  const aged = offer.minAge !== null || offer.maxAge !== null;
  for (const id of personIds) {
    if (!(await tx.mayEnroll(id, offer.group.id)))
      throw UseCaseError.forbidden(
        "Für diese Person fehlt dir die Berechtigung. Durch die Anmeldung könntest du mehr über sie sehen als bisher.",
      );
    if (aged && !(await tx.seesBirthDate(id)))
      throw UseCaseError.forbidden(
        "Bei Angeboten mit Altersgrenze kannst du nur Personen anmelden, deren Geburtsdatum du sehen darfst.",
      );
  }
}

async function loadFamily(reads: ContactReads, contactId: string) {
  const people = await reads.loadApplicants(contactId);
  requireFound(people.find(({ id }) => id === contactId));
  return people;
}

export async function getRegistrationForm(
  actor: RegistrationActor,
  query: RegistrationsGetFormQuery,
  port: ContactReads,
): Promise<RegistrationForm> {
  const { offerId, contactId } = parseInput(registrationsGetFormQuery, query);
  const offer = await loadManaged(actor, port, offerId);
  const people = contactId ? await loadFamily(port, contactId) : [];
  return {
    people: people.map(({ id, firstName, lastName }) => ({
      id,
      firstName,
      lastName,
    })),
    roles: bookableRoles(offer),
    fields: formFields(offer),
    minAge: offer.minAge,
    maxAge: offer.maxAge,
  };
}

export async function registerContact(
  actor: RegistrationActor,
  command: RegistrationsRegisterCommand,
  port: {
    today(): string;
    /** Runs the changes to one offer one after another. */
    inTransaction<T>(
      offerId: string,
      work: (tx: ContactTransaction) => Promise<T>,
    ): Promise<T>;
  },
): Promise<Registration[]> {
  assertWritable(actor);
  const { offerId, input } = parseInput(registrationsRegisterCommand, command);
  const { id, contactId, entries } = input;
  const submission = { id, offerId, entries, submittedById: contactId };
  return port.inTransaction(offerId, async (tx) => {
    const offer = await loadManaged(actor, tx, offerId);
    const people = await loadFamily(tx, contactId);
    const previous = await findRepeated(tx, submission);
    if (previous) return previous;
    const today = port.today();
    if (!givesPlaces(offer, today))
      throw UseCaseError.invalid(
        "Anmelden kannst du nur für aktive Gruppen und bis zum Ende des Angebots.",
      );
    await assertReachable(
      tx,
      offer,
      // Anybody else is refused below, without telling whether they exist.
      people
        .map(({ id }) => id)
        .filter((id) => entries.some(({ personId }) => personId === id)),
    );
    return enterSubmission(tx, offer, {
      submission,
      today,
      people,
      // Whoever may decide about registrations has just done so.
      state: "WAITLISTED",
      outsider:
        "Du kannst nur die Kontaktperson und ihre Kinder anmelden, soweit du sie sehen darfst.",
    });
  });
}
