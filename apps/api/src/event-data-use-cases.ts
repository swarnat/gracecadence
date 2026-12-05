import type { Entry } from "@gemeinde/backend/event-data";
import type {
  EventDataCommand,
  EventDataQuery,
  EventDataView,
  EventEntryCommand,
  EventOverview,
  EventType,
  EventTypeCommand,
} from "@gemeinde/contracts/event-data";
import type { Actor } from "./access";

export const EVENT_DATA_USE_CASES = Symbol("event data use cases");
type Query<Name extends EventDataQuery["name"]> = Extract<
  EventDataQuery,
  { name: Name }
>;

export interface EventDataUseCases {
  changeType(actor: Actor, command: EventTypeCommand): Promise<EventType>;
  changeData(actor: Actor, command: EventDataCommand): Promise<EventDataView>;
  changeEntry(actor: Actor, command: EventEntryCommand): Promise<Entry>;
  listAgendaTeams(
    actor: Actor,
    query: Query<"event-types.list-agenda-teams.v1">,
  ): Promise<{ id: string; name: string; campus: { name: string } | null }[]>;
  listTypes(actor: Actor): Promise<EventType[]>;
  listOverview(
    actor: Actor,
    filter: Query<"event-data.list-overview.v1">["filter"],
  ): Promise<EventOverview[]>;
  getData(actor: Actor, eventId: string): Promise<EventDataView>;
  listEntries(
    actor: Actor,
    eventId: string,
    filter: Query<"event-entries.list.v1">["filter"],
  ): Promise<{ entries: Entry[]; hasMore: boolean }>;
  getEntry(actor: Actor, eventId: string, entryId: string): Promise<Entry>;
}
