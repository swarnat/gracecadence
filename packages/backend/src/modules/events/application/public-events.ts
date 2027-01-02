import {
  eventsGetPublicQuery,
  eventsListPublicQuery,
  publicEventLimit,
  type EventsGetPublicQuery,
  type EventsListPublicQuery,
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
  campus: { id: string; name: string };
  canceledAt: Date | null;
  revision: number;
};
export interface PublicEventPort {
  now(): Date;
  /** Published events that end at or after the time, the next ones first. */
  published(filter: {
    endsFrom: Date;
    take: number;
    campusId?: string;
    eventId?: string;
  }): Promise<PublishedEvent[]>;
}

/** A canceled event stays until the evening, a past one leaves the page. */
const visible = (event: PublishedEvent, now: Date) =>
  event.canceledAt !== null || event.endsAt > now;

async function visibleEvents(
  port: PublicEventPort,
  filter: { campusId?: string; eventId?: string },
) {
  const now = port.now();
  const events = await port.published({
    ...filter,
    endsFrom: berlinInstant(parishDay(now), "00:00"),
    take: publicEventLimit,
  });
  return events.filter((event) => visible(event, now));
}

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
