import type { EventQueryFilter } from "@gemeinde/contracts/events";
import type { Venue } from "@prisma/client";
import type { Actor } from "./access";
import type { StandaloneAppointmentView } from "./appointment-command";
import type {
  serializeEvent,
  serializeEventGroup,
  withPositions,
} from "./event-view";

export const EVENT_QUERIES = Symbol("event queries");

type EventDetails = Awaited<ReturnType<typeof withPositions>>;

export interface EventQueries {
  listCalendar(
    actor: Actor,
    filter: EventQueryFilter,
  ): Promise<ReturnType<typeof serializeEvent>[]>;
  getDetails(actor: Actor, eventId: string): Promise<EventDetails>;
  listStandalone(
    actor: Actor,
    filter: EventQueryFilter,
  ): Promise<StandaloneAppointmentView[]>;
  listServicePlan(
    actor: Actor,
    filter: EventQueryFilter,
  ): Promise<EventDetails[]>;
  listEventGroups(
    actor: Actor,
  ): Promise<ReturnType<typeof serializeEventGroup>[]>;
  listVenues(actor: Actor, eventGroupId?: string): Promise<Venue[]>;
}
