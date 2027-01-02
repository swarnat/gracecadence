import type { PublicAreaKey } from "@gemeinde/contracts/public-pages";
import { api, result } from "./api";

/** Page of each area that anybody can open. */
export const publicAreas = {
  events: "/oeffentlich/termine",
  offers: "/oeffentlich/angebote",
  newsletters: "/oeffentlich/newsletter",
  contact: "/oeffentlich/kontakt",
} as const satisfies Record<PublicAreaKey, string>;

export const publicGroup = (id: string) => "/oeffentlich/gruppen/" + id;

/** The secret stays behind the "#", which browsers never send to a server. */
export const publicScreen = (token: string) => "/bildschirm#token=" + token;

export async function loadPublicOffers() {
  const [offers, groups] = await Promise.all([
    result(api.GET("/api/public/offers")),
    result(api.GET("/api/public/groups")),
  ]);
  return { offers, groups };
}

/** The contact form for questions about a group or an offer. */
export const contactAbout = (groupId: string) => ({
  path: publicAreas.contact,
  query: { gruppe: groupId },
});

/** A single value of the address; repeated ones count as none. */
export const queryValue = (value: unknown) =>
  typeof value === "string" ? value : "";

/** Calendar with the published events, for all campuses or one of them. */
export function publicCalendarUrl(campusId?: string) {
  const url = new URL("/api/public/events/calendar.ics", location.origin);
  if (campusId) url.searchParams.set("campusId", campusId);
  return url.href;
}
