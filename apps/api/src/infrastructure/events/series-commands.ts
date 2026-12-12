import {
  applyScheduleChange,
  calendarEditor,
  createSeries,
  scheduleMoved,
  updateSeries,
  type EventTransaction,
} from "@gemeinde/backend/events";
import type { Prisma } from "@prisma/client";
import { principal, type Actor } from "../../access";
import type { EventCommands } from "../../event-command";
import { eventInclude, type EventRow } from "../../event-view";
import {
  eventTransactionFor,
  publishAfterCommit,
  seriesStoreFor,
  type EventDeps,
} from "./event-deps";
import type { SeriesEffects } from "./series";
import { eventsWrite } from "./write";

type Command<K extends keyof EventCommands> = Parameters<EventCommands[K]>[1];
interface EffectScope {
  readonly deps: EventDeps;
  readonly tx: Prisma.TransactionClient;
  readonly notice: EventTransaction<EventRow>;
  readonly now: Date;
}

export function createEventSeries(
  deps: EventDeps,
  actor: Actor,
  { input }: Command<"createSeries">,
) {
  return eventsWrite(deps, actor, (tx) =>
    createSeries(
      input,
      calendarEditor(principal(actor)),
      seriesStoreFor(deps, tx, actor),
      new Date(),
    ),
  );
}

async function occurrenceChanged(
  { deps, notice, now }: EffectScope,
  ...[eventId, previous, reconfirm]: Parameters<SeriesEffects["changed"]>
) {
  const current = await notice.loadEvent(eventId);
  if (!current || !scheduleMoved(previous, current.schedule)) return;
  const changedPeople = await applyScheduleChange(notice, {
    event: current.event,
    eventId,
    previous,
    schedule: current.schedule,
    now,
    reconfirm,
  });
  publishAfterCommit(deps, changedPeople);
}

/** Cancels services and bookings of an archived occurrence and tells everyone involved. */
async function occurrenceArchived(
  { deps, tx, notice, now }: EffectScope,
  eventId: string,
) {
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    include: eventInclude,
  });
  // Capture bookers before cancellation removes them from active participants.
  const extras = await notice.extraRecipients(eventId);
  await deps.bookings.cancel(eventId);
  const changedPeople = await notice.cancelServiceAssignments(eventId, now);
  await notice.recordChange(event, event.appointment, event.appointment, false);
  const recipients = new Map(
    extras.map((recipient) => [recipient.personId, recipient]),
  );
  // Service cancellation already sends its own notice.
  for (const id of changedPeople) recipients.delete(id);
  if (event.appointment.endsAt > now)
    for (const recipient of recipients.values())
      await notice.queueScheduleNotice(event, recipient);
  publishAfterCommit(deps, [...changedPeople, ...recipients.keys()]);
}

export function updateEventSeries(
  deps: EventDeps,
  actor: Actor,
  command: Command<"updateSeries">,
) {
  return eventsWrite(deps, actor, (tx) => {
    const scope: EffectScope = {
      deps,
      tx,
      notice: eventTransactionFor(deps, tx, actor),
      now: new Date(),
    };
    const store = seriesStoreFor(deps, tx, actor, {
      changed: (...args) => occurrenceChanged(scope, ...args),
      archived: (eventId) => occurrenceArchived(scope, eventId),
    });
    return updateSeries(
      command,
      calendarEditor(principal(actor)),
      store,
      scope.now,
    );
  });
}
