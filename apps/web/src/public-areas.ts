import type { PublicAreaKey } from "@gemeinde/contracts/public-pages";

/** Page of each area that anybody can open. */
export const publicAreas = {
  events: "/oeffentlich/termine",
  offers: "/oeffentlich/angebote",
  newsletters: "/oeffentlich/newsletter",
  contact: "/oeffentlich/kontakt",
} as const satisfies Record<PublicAreaKey, string>;

export const publicGroup = (id: string) => "/oeffentlich/gruppen/" + id;

/** The contact form for questions about a group or an offer. */
export const contactAbout = (groupId: string) => ({
  path: publicAreas.contact,
  query: { gruppe: groupId },
});

/** Calendar with the published events, for all campuses or one of them. */
export function publicCalendarUrl(campusId?: string) {
  const url = new URL("/api/public/events/calendar.ics", location.origin);
  if (campusId) url.searchParams.set("campusId", campusId);
  return url.href;
}
