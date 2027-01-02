import {
  eventsGetPublicQuery,
  eventsListPublicCampusesQuery,
  eventsListPublicQuery,
  publicEventLimit,
  type EventsGetPublicQuery,
  type EventsListPublicCampusesQuery,
  type EventsListPublicQuery,
  type PublicCampus,
  type PublicEvent,
} from "@gemeinde/contracts/event-publication";
import {
  berlinInstant,
  parishDay,
  parseInput,
  requireFound,
} from "@gemeinde/foundation";

export type PublishedEvent = {
  id: string;
  appointmentId: string;
  /** Title for the public, if it differs from the one of the event. */
  publicTitle: string | null;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date;
  venue: { name: string; room: string | null; address: string | null };
  campus: PublicCampus;
  canceledAt: Date | null;
  revision: number;
};
export interface PublicEventPort {
  now(): Date;
  /** Published events that end after the given times, the next ones first. */
  published(
    filter: PublicPeriod & {
      take: number;
      campusId?: string;
      eventId?: string;
    },
  ): Promise<PublishedEvent[]>;
  /** Campuses by name that have such an event. */
  campuses(period: PublicPeriod): Promise<PublicCampus[]>;
}
type PublicPeriod = { endsAfter: Date; canceledEndsAfter: Date };

/** A canceled event stays until the evening, a past one leaves the page. */
const publicPeriod = (now: Date): PublicPeriod => ({
  endsAfter: now,
  canceledEndsAfter: berlinInstant(parishDay(now), "00:00"),
});

const visibleEvents = (
  port: PublicEventPort,
  {
    limit = publicEventLimit,
    ...filter
  }: { campusId?: string; eventId?: string; limit?: number },
) =>
  port.published({
    ...filter,
    ...publicPeriod(port.now()),
    take: limit,
  });

/** Names each field, so that nothing internal slips in. */
const publicEvent = ({ venue, campus, ...event }: PublishedEvent) =>
  ({
    id: event.id,
    title: event.publicTitle ?? event.title,
    description: event.description,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    venue: { name: venue.name, room: venue.room, address: venue.address },
    campus: { id: campus.id, name: campus.name },
    canceled: event.canceledAt !== null,
  }) satisfies PublicEvent;

export async function listPublicEvents(
  query: EventsListPublicQuery,
  port: PublicEventPort,
): Promise<PublicEvent[]> {
  const { filter } = parseInput(eventsListPublicQuery, query);
  return (await visibleEvents(port, filter)).map(publicEvent);
}

/** What the list can be narrowed to, even beyond its limit. */
export async function listPublicCampuses(
  query: EventsListPublicCampusesQuery,
  port: PublicEventPort,
): Promise<PublicCampus[]> {
  parseInput(eventsListPublicCampusesQuery, query);
  return port.campuses(publicPeriod(port.now()));
}

export async function getPublicEvent(
  query: EventsGetPublicQuery,
  port: PublicEventPort,
): Promise<PublicEvent> {
  const { eventId } = parseInput(eventsGetPublicQuery, query);
  const [event] = await visibleEvents(port, { eventId });
  return publicEvent(requireFound(event));
}

/** Calendar entries; moving or canceling an event keeps its identity. */
export async function publicCalendarEntries(
  filter: { campusId?: string; eventId?: string },
  port: PublicEventPort,
) {
  const events = await visibleEvents(port, filter);
  if (filter.eventId) requireFound(events[0]);
  return events.map((event) => {
    const { title, venue, canceled } = publicEvent(event);
    return {
      id: event.appointmentId,
      title,
      description: event.description,
      location: [venue.name, venue.room, venue.address]
        .filter(Boolean)
        .join(" · "),
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      revision: event.revision + (canceled ? 1 : 0),
      canceled,
    };
  });
}
