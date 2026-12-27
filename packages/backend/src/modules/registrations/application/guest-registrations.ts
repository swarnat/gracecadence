import type { CreateGuestsCommand } from "@gemeinde/contracts/people";
import {
  registrationsCancelGuestCommand,
  registrationsConfirmGuestCommand,
  registrationsPreviewGuestQuery,
  registrationsRequestGuestCommand,
  type GuestDetails,
  type GuestRegistration,
  type RegistrationsCancelGuestCommand,
  type RegistrationsConfirmGuestCommand,
  type RegistrationsPreviewGuestQuery,
  type RegistrationsRequestGuestCommand,
} from "@gemeinde/contracts/guest-registrations";
import {
  offerDay,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import {
  hours,
  parseInput,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import { sameName } from "../domain/duplicates.js";
import {
  activeMembers,
  isOpen,
  isPublic,
  withinDeadline,
} from "../domain/occupancy.js";
import { sameContent } from "../domain/submission.js";
import {
  endRegistration,
  type CancellationTransaction,
} from "./cancel-registration.js";
import {
  checkEntries,
  enterSubmission,
  type RegistrableOffer,
  type RegistrationTransaction,
} from "./registrations.js";

/** How long the link in the mail can confirm a registration. */
const confirmationTime = hours(24);

type Clock = { today(): string; now(): Date };
/** A stored request; `submissionId` is null until it is confirmed. */
type GuestRequest = {
  id: string;
  offerId: string;
  /** Null once confirmed or expired. */
  details: GuestDetails | null;
  expiresAt: Date;
  submissionId: string | null;
};
type NewGuests = CreateGuestsCommand["people"];

export interface GuestRequestTransaction {
  loadOffer(id: string): Promise<RegistrableOffer | null>;
  loadRequest(id: string): Promise<GuestRequest | null>;
  create(
    request: Omit<GuestRequest, "submissionId"> & { details: GuestDetails },
  ): Promise<void>;
  /** Mails the link that confirms and later manages the registration. */
  sendLink(request: {
    id: string;
    email: string;
    offer: string;
  }): Promise<void>;
}
/** What the link opens; the port knows its token. */
export interface GuestReads extends Pick<
  RegistrationTransaction,
  "loadOffer" | "loadMembers" | "loadSubmission"
> {
  /** Null for an unknown link and once the contact is archived. */
  loadGuest(): Promise<GuestRequest | null>;
}
export interface GuestTransaction
  extends GuestReads, RegistrationTransaction, CancellationTransaction {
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
  /** Links the submission and clears the details. */
  markConfirmed(id: string, submissionId: string): Promise<void>;
  newId(): string;
  /** Records in the audit log who acts through the link. */
  attribute(personId: string): void;
}
type GuestPort = Clock & {
  /** Runs the changes to the offer of the link one after another. */
  inTransaction<T>(work: (tx: GuestTransaction) => Promise<T>): Promise<T>;
};

const closed = "Für dieses Angebot ist keine Anmeldung mehr möglich.";

/** The people of the entries with the name of the contact filled in. */
const named = ({ contact, entries }: GuestDetails) =>
  entries.map(({ person, birthDate }) => {
    const { firstName, lastName } = person ?? contact;
    return { firstName, lastName, birthDate };
  });

/** Raises `invalid` for details that the offer does not accept. */
function assertDetails(offer: RegistrableOffer, details: GuestDetails) {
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

export async function requestGuestRegistration(
  command: RegistrationsRequestGuestCommand,
  port: Clock & {
    /** Raises `rate_limited` if the address got too many mails. */
    limitAddress(email: string): Promise<void>;
    inTransaction<T>(
      work: (tx: GuestRequestTransaction) => Promise<T>,
    ): Promise<T>;
  },
) {
  const { offerId, input } = parseInput(
    registrationsRequestGuestCommand,
    command,
  );
  const { id, website, ...details } = input;
  const accepted = { ok: true } as const;
  // Programs that fill in every field learn nothing from the answer.
  if (website) return accepted;
  const { email } = details.contact;
  await port.limitAddress(email);
  return port.inTransaction(async (tx) => {
    const previous = await tx.loadRequest(id);
    if (previous) {
      if (
        previous.offerId !== offerId ||
        !sameContent(previous.details, details)
      )
        throw UseCaseError.conflict(
          "Diese Anmeldung ist bereits mit anderen Angaben eingegangen. Lade die Seite neu.",
        );
      return accepted;
    }
    const today = port.today();
    const found = await tx.loadOffer(offerId);
    const offer = requireFound(found && isPublic(found, today) ? found : null);
    if (!isOpen(offer, today)) throw UseCaseError.invalid(closed);
    assertDetails(offer, details);
    const expiresAt = new Date(port.now().getTime() + confirmationTime);
    await tx.create({ id, offerId, details, expiresAt });
    await tx.sendLink({ id, email, offer: offer.group.name });
    return accepted;
  });
}

/** The request of the link with its offer; raises `invalid` once expired. */
async function openLink(tx: GuestReads, clock: Clock) {
  const guest = requireFound(await tx.loadGuest());
  const offer = requireFound(await tx.loadOffer(guest.offerId));
  const { submissionId, details, expiresAt } = guest;
  const expired = submissionId
    ? clock.today() > offer.endsOn
    : !details || clock.now() >= expiresAt;
  if (expired)
    throw UseCaseError.invalid(
      submissionId
        ? "Das Angebot ist zu Ende. Der Link ist nicht mehr gültig."
        : "Der Link ist abgelaufen. Bitte melde dich neu an.",
    );
  return { guest, offer };
}

async function guestView(
  tx: GuestReads,
  { guest, offer }: Awaited<ReturnType<typeof openLink>>,
  today: string,
): Promise<GuestRegistration> {
  const { submissionId, details } = guest;
  const { startsOn, endsOn, deadline, group } = offer;
  const view = {
    offer: {
      name: group.name,
      type: group.type.name,
      startsOn,
      endsOn,
      deadline,
    },
    confirmed: !!submissionId,
    people: details
      ? named(details).map(({ firstName, lastName }) => ({
          firstName,
          lastName,
        }))
      : [],
    registrations: [],
    cancellable: withinDeadline(offer, today),
  };
  if (!submissionId) return view;
  const [submission, members] = await Promise.all([
    tx.loadSubmission(submissionId),
    tx.loadMembers(group.id, offerDay(offer, today)),
  ]);
  const present = new Set(members.map(({ personId }) => personId));
  return {
    ...view,
    // Somebody the staff took out has no place any more.
    registrations: requireFound(submission).registrations.filter(
      ({ state, person }) => state !== "CONFIRMED" || present.has(person.id),
    ),
  };
}

export async function previewGuestRegistration(
  query: RegistrationsPreviewGuestQuery,
  port: GuestReads & Clock,
) {
  parseInput(registrationsPreviewGuestQuery, query);
  return guestView(port, await openLink(port, port), port.today());
}

/** Raises `conflict` if somebody already takes part with this address. */
async function assertUnregistered(
  tx: GuestTransaction,
  offer: RegistrableOffer,
  details: GuestDetails,
  today: string,
) {
  const [current, members] = await Promise.all([
    tx.loadByEmail(offer.id, details.contact.email),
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
  tx: GuestTransaction,
  { contact, entries }: GuestDetails,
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

export async function confirmGuestRegistration(
  command: RegistrationsConfirmGuestCommand,
  port: GuestPort,
) {
  parseInput(registrationsConfirmGuestCommand, command);
  return port.inTransaction(async (tx) => {
    const today = port.today();
    const link = await openLink(tx, port);
    const { offer, guest } = link;
    const { details } = guest;
    if (guest.submissionId || !details) return guestView(tx, link, today);
    // The deadline applied to the request; the link stays valid beyond it.
    if (!isPublic(offer, today)) throw UseCaseError.invalid(closed);
    assertDetails(offer, details);
    await assertUnregistered(tx, offer, details, today);
    const { contactId, personIds } = await createPeople(tx, details);
    tx.attribute(contactId);
    const submissionId = tx.newId();
    const entries = details.entries.map(({ roleId, values }, index) => ({
      personId: requireFound(personIds[index]),
      roleId,
      values,
    }));
    await enterSubmission(tx, offer, {
      submission: {
        id: submissionId,
        offerId: offer.id,
        submittedById: contactId,
        entries,
      },
      today,
      people: named(details).map((person, index) => ({
        ...person,
        id: requireFound(personIds[index]),
      })),
      state: offer.approval === "AUTOMATIC" ? "WAITLISTED" : "REQUESTED",
      outsider: "",
    });
    await tx.markConfirmed(guest.id, submissionId);
    return guestView(
      tx,
      { offer, guest: { ...guest, submissionId, details: null } },
      today,
    );
  });
}

export async function cancelGuestRegistration(
  command: RegistrationsCancelGuestCommand,
  port: GuestPort,
) {
  const { registrationId } = parseInput(
    registrationsCancelGuestCommand,
    command,
  );
  return port.inTransaction(async (tx) => {
    const today = port.today();
    const link = await openLink(tx, port);
    const { submissionId } = link.guest;
    const submission = requireFound(
      submissionId ? await tx.loadSubmission(submissionId) : null,
    );
    requireFound(
      submission.registrations.find(({ id }) => id === registrationId),
    );
    const found = requireFound(await tx.loadRegistration(registrationId));
    tx.attribute(submission.submittedById);
    await endRegistration(tx, found, { manages: false, today });
    return guestView(tx, link, today);
  });
}
