import {
  getPublicOffer,
  listPublicOffers,
} from "@gemeinde/backend/registrations";
import type {
  OfferProfiles,
  OffersGetPublicQuery,
  OffersListPublicQuery,
} from "@gemeinde/contracts/registrations";
import type { Database } from "../../database";
import { dayOf } from "../../primitives";
import { loadRegistrable, registrationReads } from "./registrations";

/** What anybody may read without signing in. */
export function createPublicOffers(db: Database, profiles: OfferProfiles) {
  const client = db.readClient("registrations");
  const port = {
    ...registrationReads(client),
    loadOffer: (id: string) => loadRegistrable(client, id),
    today: () => dayOf(),
    profiles,
  };
  return {
    list: (query: OffersListPublicQuery) => listPublicOffers(query, port),
    get: (query: OffersGetPublicQuery) => getPublicOffer(query, port),
  };
}
export type PublicOffers = ReturnType<typeof createPublicOffers>;
