import {
  eventsGetPublicationQuery,
  eventsPublishCommand,
  eventsWithdrawCommand,
  type EventPublication,
  type EventsGetPublicationQuery,
  type EventsPublishCommand,
  type EventsWithdrawCommand,
  type PublicationText,
} from "@gemeinde/contracts/event-publication";
import type { UpdateSeriesCommand } from "@gemeinde/contracts/events";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";

type Target = { eventGroupId: string; campusId: string };
type Actor = { simulation: boolean; canPublish(target: Target): boolean };
type Scope = UpdateSeriesCommand["scope"];

interface PublicationReads {
  /** The event unless it was removed. */
  load(eventId: string): Promise<
    | (EventPublication & {
        target: Target;
        /** Its place in the series, if it belongs to one. */
        slot: { seriesId: string; date: string } | null;
      })
    | null
  >;
}
export interface PublicationStore extends PublicationReads {
  /** The remaining events of a series with their days in it. */
  seriesEvents(seriesId: string): Promise<{ id: string; date: string }[]>;
  saveEvent(eventId: string, text: PublicationText | null): Promise<void>;
  saveSeries(seriesId: string, text: PublicationText | null): Promise<void>;
}
interface PublicationPort {
  inTransaction<T>(work: (store: PublicationStore) => Promise<T>): Promise<T>;
}

async function permitted(
  reads: PublicationReads,
  actor: Actor,
  eventId: string,
) {
  const event = requireFound(await reads.load(eventId));
  requireAllowed(actor.canPublish(event.target));
  return event;
}

/** Publishes or withdraws the events of the scope, and the series with them. */
async function change(
  store: PublicationStore,
  actor: Actor,
  { eventId, scope }: { eventId: string; scope: Scope },
  text: PublicationText | null,
) {
  const { slot } = await permitted(store, actor, eventId);
  if (scope === "single") {
    await store.saveEvent(eventId, text);
    return;
  }
  if (!slot)
    throw UseCaseError.invalid("Der Termin gehört zu keiner Terminserie.");
  for (const { id, date } of await store.seriesEvents(slot.seriesId))
    if (id !== eventId && (scope === "all" || date > slot.date))
      await store.saveEvent(id, text);
  await store.saveEvent(eventId, text);
  await store.saveSeries(slot.seriesId, text);
}

const done = { ok: true as const };

export async function publishEvent(
  actor: Actor,
  command: EventsPublishCommand,
  port: PublicationPort,
) {
  assertWritable(actor);
  const { eventId, input } = parseInput(eventsPublishCommand, command);
  const { scope, ...text } = input;
  await port.inTransaction((store) =>
    change(store, actor, { eventId, scope }, text),
  );
  return done;
}

export async function withdrawEvent(
  actor: Actor,
  command: EventsWithdrawCommand,
  port: PublicationPort,
) {
  assertWritable(actor);
  const { eventId, input } = parseInput(eventsWithdrawCommand, command);
  await port.inTransaction((store) =>
    change(store, actor, { eventId, scope: input.scope }, null),
  );
  return done;
}

export async function getEventPublication(
  actor: Pick<Actor, "canPublish">,
  query: EventsGetPublicationQuery,
  reads: PublicationReads,
): Promise<EventPublication> {
  const { eventId } = parseInput(eventsGetPublicationQuery, query);
  const { published, series } = await permitted(
    reads,
    { simulation: false, ...actor },
    eventId,
  );
  return { published, series };
}
