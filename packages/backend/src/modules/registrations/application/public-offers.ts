import {
  offerDay,
  offersGetPublicQuery,
  offersListPublicQuery,
  takenPlaces,
  type OfferProfiles,
  type OffersGetPublicQuery,
  type OffersListPublicQuery,
  type PublicOffer,
  type PublicOfferDetails,
} from "@gemeinde/contracts/registrations";
import { parseInput, requireFound } from "@gemeinde/foundation";
import {
  activeMembers,
  freePlaces,
  isOpen,
  isPublic,
} from "../domain/occupancy.js";
import type { MemberReads } from "./assign-places.js";
import type { OwnRegistrationReads } from "./own-registrations.js";
import {
  bookableRoles,
  formFields,
  type RegistrableOffer,
} from "./registrations.js";

type Port = MemberReads & { today(): string; profiles: OfferProfiles };

/** Names each field, so that nothing about people or the staff slips in. */
async function publicOffer(
  offer: RegistrableOffer,
  port: Port,
  profiles: Awaited<ReturnType<OfferProfiles>>,
): Promise<PublicOffer> {
  const profile = profiles.get(offer.group.id);
  const today = port.today();
  const members = await port.loadMembers(
    offer.group.id,
    offerDay(offer, today),
  );
  return {
    id: offer.id,
    name: offer.group.name,
    type: offer.group.type.name,
    description: offer.description,
    startsOn: offer.startsOn,
    endsOn: offer.endsOn,
    deadline: offer.deadline,
    approval: offer.approval,
    minAge: offer.minAge,
    maxAge: offer.maxAge,
    open: isOpen(offer, today),
    freePlaces: freePlaces(
      offer.capacity,
      takenPlaces(activeMembers(members), offer),
    ),
    campus: profile?.campus ?? null,
    image: profile?.image ?? null,
    contact: profile?.contact ?? null,
  };
}

export async function listPublicOffers(
  query: OffersListPublicQuery,
  port: Port & Pick<OwnRegistrationReads, "listOffers">,
): Promise<PublicOffer[]> {
  const { filter } = parseInput(offersListPublicQuery, query);
  const today = port.today();
  const offers = (await port.listOffers(today))
    .filter((offer) => isPublic(offer, today))
    .slice(0, filter.limit);
  const profiles = await port.profiles(offers.map(({ group }) => group.id));
  return Promise.all(offers.map((offer) => publicOffer(offer, port, profiles)));
}

export async function getPublicOffer(
  query: OffersGetPublicQuery,
  port: Port & { loadOffer(id: string): Promise<RegistrableOffer | null> },
): Promise<PublicOfferDetails> {
  const { offerId } = parseInput(offersGetPublicQuery, query);
  const offer = await port.loadOffer(offerId);
  // An offer that is not public looks like an unknown one.
  const found = requireFound(
    offer && isPublic(offer, port.today()) ? offer : null,
  );
  return {
    ...(await publicOffer(found, port, await port.profiles([found.group.id]))),
    roles: bookableRoles(found),
    fields: formFields(found),
  };
}
