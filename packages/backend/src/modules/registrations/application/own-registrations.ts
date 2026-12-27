import {
  offerDay,
  registrationsListOwnQuery,
  takenPlaces,
  type OpenOffer,
  type OwnRegistrations,
  type Registration,
  type RegistrationsListOwnQuery,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import { parseInput } from "@gemeinde/foundation";
import {
  activeMembers,
  freePlaces,
  isOpen,
  withinDeadline,
} from "../domain/occupancy.js";
import type { MemberReads, OfferMember } from "./assign-places.js";
import { target } from "./offers.js";
import {
  apply,
  type Applicant,
  type ApplicantReads,
  type RegistrableOffer,
} from "./registrations.js";

export interface OwnRegistrationReads extends ApplicantReads, MemberReads {
  /** Offers of groups that are not archived and end on `today` or later. */
  listOffers(today: string): Promise<RegistrableOffer[]>;
  /** Registrations of these people or submitted by `submittedById`. */
  listRegistrations(
    submittedById: string,
    personIds: string[],
  ): Promise<(Registration & { offerId: string })[]>;
}

const ended: readonly RegistrationState[] = ["CANCELLED", "REJECTED"];

function openOffer(
  offer: RegistrableOffer,
  { open, cancellable }: Pick<OpenOffer, "open" | "cancellable">,
  members: OfferMember[],
  own: Registration[],
): OpenOffer {
  const present = new Set(members.map(({ personId }) => personId));
  const { id, startsOn, endsOn, deadline, approval, minAge, maxAge } = offer;
  return {
    id,
    startsOn,
    endsOn,
    deadline,
    approval,
    minAge,
    maxAge,
    name: offer.group.name,
    type: offer.group.type.name,
    open,
    cancellable,
    freePlaces: freePlaces(
      offer.capacity,
      takenPlaces(activeMembers(members), offer),
    ),
    roles: offer.group.type.roles.filter((role) =>
      offer.occupyingRoleIds.includes(role.id),
    ),
    // Who may see the answers is a matter of the staff.
    fields: offer.fields.map(
      ({ id, label, kind, required, archived, options }) => ({
        id,
        label,
        kind,
        required,
        archived,
        options,
      }),
    ),
    // Somebody the staff took out has no place any more.
    registrations: own
      .filter(
        ({ state, person }) => state !== "CONFIRMED" || present.has(person.id),
      )
      .map(({ id, person, state, submittedAt }) => ({
        id,
        person,
        state,
        submittedAt,
      })),
  };
}

export async function listOwnRegistrations(
  actor: Applicant,
  query: RegistrationsListOwnQuery,
  port: OwnRegistrationReads & { today(): string },
): Promise<OwnRegistrations> {
  parseInput(registrationsListOwnQuery, query);
  const today = port.today();
  const [people, offers] = await Promise.all([
    port.loadApplicants(actor.personId),
    port.listOffers(today),
  ]);
  const registrations = (
    await port.listRegistrations(
      actor.personId,
      people.map(({ id }) => id),
    )
  ).filter(({ state }) => !ended.includes(state));
  const views = await Promise.all(
    offers.map(async (offer) => {
      const own = registrations.filter(({ offerId }) => offerId === offer.id);
      const open =
        isOpen(offer, today) && actor.allows(apply, target(offer.group));
      if (!open && !own.length) return [];
      const day = offerDay(offer, today);
      const members = await port.loadMembers(offer.group.id, day);
      const cancellable = withinDeadline(offer, today);
      return [openOffer(offer, { open, cancellable }, members, own)];
    }),
  );
  return {
    people: people.map(({ id, firstName, lastName }) => ({
      id,
      firstName,
      lastName,
    })),
    offers: views
      .flat()
      .filter((offer) => offer.open || offer.registrations.length),
  };
}
