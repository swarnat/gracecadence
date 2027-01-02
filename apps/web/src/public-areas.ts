import type { PublicAreaKey } from "@gemeinde/contracts/public-pages";

/** Page of each area that anybody can open. */
export const publicAreas = {
  events: "/oeffentlich/termine",
  offers: "/oeffentlich/angebote",
  newsletters: "/oeffentlich/newsletter",
  contact: "/oeffentlich/kontakt",
} as const satisfies Record<PublicAreaKey, string>;

/** Calendar with the published events, for all campuses or one of them. */
export function publicCalendarUrl(campusId?: string) {
  const url = new URL("/api/public/events/calendar.ics", location.origin);
  if (campusId) url.searchParams.set("campusId", campusId);
  return url.href;
}
