import type {
  GuestDetails,
  StaffGuestInput,
} from "@gemeinde/contracts/guest-registrations";
import type { CreateGuestsCommand } from "@gemeinde/contracts/people";
import {
  offerDay,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import { requireFound, UseCaseError } from "@gemeinde/foundation";
import { sameName } from "../domain/duplicates.js";
import { activeMembers } from "../domain/occupancy.js";
import {
  checkEntries,
  enterSubmission,
  type RegistrableOffer,
  type RegistrationTransaction,
} from "./registrations.js";

type NewGuests = CreateGuestsCommand["people"];
/** Entered by the guest or by the staff, who may not know the address. */
type EnteredDetails = Pick<StaffGuestInput, "contact"> &
  Pick<GuestDetails, "entries">;

export interface GuestEntryTransaction extends RegistrationTransaction {
  /** Creates people and returns their ids in the same order. */
  createGuests(people: NewGuests): Promise<string[]>;
  /** Registrations of the offer that belong to the mail address, not ended. */
  loadByEmail(
    offerId: string,
    email: string,
  ): Promise<
    {
      personId: string;
      firstName: string;
      lastName: string;
      state: RegistrationState;
    }[]
  >;
  newId(): string;
}

/** The people of the entries with the name of the contact filled in. */
export const named = ({ contact, entries }: EnteredDetails) =>
  entries.map(({ person, birthDate }) => {
    const { firstName, lastName } = person ?? contact;
    return { firstName, lastName, birthDate };
  });

/** Raises `invalid` for details that the offer does not accept. */
export function assertDetails(
  offer: RegistrableOffer,
  details: EnteredDetails,
) {
  const people = named(details).map((person, index) => ({
    ...person,
    id: String(index),
  }));
  for (const person of people) {
    if (
      people.some((other) => other.id !== person.id && sameName(other, person))
    )
      throw UseCaseError.invalid("Jede Person lässt sich nur einmal anmelden.");
    if (!person.birthDate && (offer.minAge !== null || offer.maxAge !== null))
      throw UseCaseError.invalid(
        `Gib für ${person.firstName} das Geburtsdatum an.`,
      );
  }
  checkEntries(
    offer,
    details.entries.map(({ roleId, values }, index) => ({
      personId: String(index),
      roleId,
      values,
    })),
    { people, state: "REQUESTED", outsider: "" },
  );
}

/** Raises `conflict` if somebody already takes part with this address. */
async function assertUnregistered(
  tx: GuestEntryTransaction,
  offer: RegistrableOffer,
  details: EnteredDetails,
  today: string,
) {
  const { email } = details.contact;
  if (!email) return;
  const [current, members] = await Promise.all([
    tx.loadByEmail(offer.id, email),
    tx.loadMembers(offer.group.id, offerDay(offer, today)),
  ]);
  const present = new Set(
    activeMembers(members).map(({ personId }) => personId),
  );
  const known = named(details).find((person) =>
    current.some(
      (other) =>
        sameName(person, other) &&
        (other.state !== "CONFIRMED" || present.has(other.personId)),
    ),
  );
  if (known)
    throw UseCaseError.conflict(`${known.firstName} ist bereits angemeldet.`);
}

/** Creates the contact and everybody else; nobody known is matched. */
async function createPeople(
  tx: GuestEntryTransaction,
  { contact, entries }: EnteredDetails,
) {
  const own = entries.find(({ person }) => !person);
  const others = entries.flatMap(({ person, birthDate }) =>
    person ? [{ ...person, birthDate, email: null, phone: null }] : [],
  );
  const [contactId, ...ids] = await tx.createGuests([
    { ...contact, birthDate: own?.birthDate ?? null },
    ...others,
  ]);
  if (!contactId) throw new Error("No contact was created");
  const personIds = entries.map(({ person }) =>
    person ? requireFound(ids.shift()) : contactId,
  );
  return { contactId, personIds };
}

/** Creates the people and submits their registration. */
export async function enterGuests(
  tx: GuestEntryTransaction,
  offer: RegistrableOffer,
  details: EnteredDetails,
  { today, state }: { today: string; state: "REQUESTED" | "WAITLISTED" },
) {
  assertDetails(offer, details);
  await assertUnregistered(tx, offer, details, today);
  const { contactId, personIds } = await createPeople(tx, details);
  const submissionId = tx.newId();
  const registrations = await enterSubmission(tx, offer, {
    submission: {
      id: submissionId,
      offerId: offer.id,
      submittedById: contactId,
      entries: details.entries.map(({ roleId, values }, index) => ({
        personId: requireFound(personIds[index]),
        roleId,
        values,
      })),
    },
    today,
    people: named(details).map((person, index) => ({
      ...person,
      id: requireFound(personIds[index]),
    })),
    state,
    outsider: "",
  });
  return { contactId, submissionId, registrations };
}
