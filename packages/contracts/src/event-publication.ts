import { z } from "zod";
import { seriesScope } from "./events.js";
import { id, instant, name, previewLimit } from "./scalars.js";

/** What the office adds for the public; time and place come from the event. */
export const publicationText = z.object({
  /** Replaces the title of the event; null keeps it. */
  title: name.nullable(),
  description: z.string().trim().max(4000),
});
/** Events outside a series only know the scope "single". */
const publicationScope = { scope: seriesScope };
export const publishEventInput = publicationText.extend(publicationScope);
export const withdrawEventInput = z.object(publicationScope);

/**
 * Publishes an event, or several of its series. With "following" or "all" the
 * series passes the publication on to events it gets later.
 *
 * Rights: `public.publish` for the event group. Errors: `not_found` for
 * unknown and archived events, `invalid` for a scope the event does not have.
 * One transaction covers all events.
 */
export const eventsPublishCommand = z.object({
  name: z.literal("events.publish.v1"),
  eventId: id,
  input: publishEventInput,
});
/**
 * Withdraws the publication with the same scopes, rights and errors. The
 * daily refresh of a series never publishes a withdrawn event again.
 */
export const eventsWithdrawCommand = z.object({
  name: z.literal("events.withdraw.v1"),
  eventId: id,
  input: withdrawEventInput,
});
/** Needs `public.publish` for the event group. */
export const eventsGetPublicationQuery = z.object({
  name: z.literal("events.get-publication.v1"),
  eventId: id,
});
export const eventPublication = z.object({
  /** Null while nobody outside can see the event. */
  published: publicationText.nullable(),
  /** What new events of the series take over; null if they stay internal. */
  series: publicationText.nullable(),
});

export const publicCampus = z.object({ id, name });
/** The only fields of an event that anybody can see. */
export const publicEvent = z.object({
  id,
  title: name,
  description: z.string(),
  startsAt: instant,
  endsAt: instant,
  venue: z.object({
    name: z.string(),
    room: z.string().nullish(),
    address: z.string().nullish(),
  }),
  campus: publicCampus,
  canceled: z.boolean(),
});
/** Filter of the public pages. */
export const publicEventFilter = z.object({ campusId: id.optional() });
/** Most events that one page or subscription shows, the next ones first. */
export const publicEventLimit = 300;

export const publicEventListFilter = publicEventFilter.extend({
  limit: previewLimit,
});

/** Published events from today on. No rights needed. */
export const eventsListPublicQuery = z.object({
  name: z.literal("events.list-public.v1"),
  filter: publicEventListFilter,
});
/** Campuses that have published events, to narrow the list. */
export const eventsListPublicCampusesQuery = z.object({
  name: z.literal("events.list-public-campuses.v1"),
});
/** One of them; unknown and internal events both answer `not_found`. */
export const eventsGetPublicQuery = z.object({
  name: z.literal("events.get-public.v1"),
  eventId: id,
});
/** The list as a calendar that programs subscribe to. */
export const eventsSubscribePublicQuery = z.object({
  name: z.literal("events.subscribe-public.v1"),
  filter: publicEventFilter,
});
/** One published event as a calendar file. */
export const eventsDownloadPublicQuery = z.object({
  name: z.literal("events.download-public.v1"),
  eventId: id,
});

export type PublicationText = z.infer<typeof publicationText>;
export type EventPublication = z.infer<typeof eventPublication>;
export type PublicEvent = z.infer<typeof publicEvent>;
export type EventsPublishCommand = z.infer<typeof eventsPublishCommand>;
export type EventsWithdrawCommand = z.infer<typeof eventsWithdrawCommand>;
export type EventsGetPublicationQuery = z.infer<
  typeof eventsGetPublicationQuery
>;
export type EventsListPublicQuery = z.infer<typeof eventsListPublicQuery>;
export type EventsListPublicCampusesQuery = z.infer<
  typeof eventsListPublicCampusesQuery
>;
export type PublicCampus = z.infer<typeof publicCampus>;
export type EventsGetPublicQuery = z.infer<typeof eventsGetPublicQuery>;
export type EventsSubscribePublicQuery = z.infer<
  typeof eventsSubscribePublicQuery
>;
export type EventsDownloadPublicQuery = z.infer<
  typeof eventsDownloadPublicQuery
>;
