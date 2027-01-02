import type { ScheduleAssignmentEffects } from "@gemeinde/contracts/service-planning";
import {
  archiveEventCommand,
  createEventCommand,
  updateEventScheduleCommand,
  type ArchiveEventCommand,
  type CreateEventCommand,
  type EventRemoval,
  type UpdateEventScheduleCommand,
} from "@gemeinde/contracts/events";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  eventSchedule,
  scheduleMoved,
  type EventSchedule,
} from "../domain/schedule.js";

type EventTarget = { eventGroupId: string; campusId: string };
type EventState<Event> = {
  target: EventTarget;
  schedule: EventSchedule;
  event: Event;
  revision: number;
  series: boolean;
};
type Recipient = ScheduleAssignmentEffects["recipients"][number];
export interface EventTransaction<Event> {
  loadGroup(eventGroupId: string): Promise<EventTarget | null>;
  loadEvent(eventId: string): Promise<EventState<Event> | null>;
  venueAvailable(venueId: string, campusId: string): Promise<boolean>;
  create(eventGroupId: string, schedule: EventSchedule): Promise<Event>;
  update(event: Event, schedule: EventSchedule, moved: boolean): Promise<Event>;
  /** Its publication shows the cancellation or ends with it. */
  archive(event: Event, at: Date, publicly: EventRemoval): Promise<void>;
  cancelServiceAssignments(eventId: string, now: Date): Promise<string[]>;
  reconcileServiceAssignments(
    eventId: string,
    startsAt: Date,
    now: Date,
    reconfirm?: boolean,
  ): Promise<ScheduleAssignmentEffects>;
  moveBookings(eventId: string, schedule: EventSchedule): Promise<void>;
  extraRecipients(eventId: string): Promise<Recipient[]>;
  recordChange(
    event: Event,
    previous: EventSchedule,
    schedule: EventSchedule,
    reconfirm: boolean,
  ): Promise<void>;
  queueScheduleNotice(event: Event, recipient: Recipient): Promise<void>;
}

export interface EventCommandPort<Event> {
  inTransaction<T>(
    work: (transaction: EventTransaction<Event>) => Promise<T>,
  ): Promise<T>;
  now(): Date;
}

type EventCommandActor = {
  simulation: boolean;
  canEdit(target: EventTarget): boolean;
};

async function buildSchedule<Event>(
  tx: EventTransaction<Event>,
  input: CreateEventCommand["input"] | UpdateEventScheduleCommand["input"],
  campusId: string,
  existingVenueId?: string,
) {
  if (
    input.venueId !== existingVenueId &&
    !(await tx.venueAvailable(input.venueId, campusId))
  )
    throw UseCaseError.notFound();
  return eventSchedule(input);
}

export async function createEvent<Event>(
  command: CreateEventCommand,
  actor: EventCommandActor,
  port: EventCommandPort<Event>,
) {
  assertWritable(actor);
  const { input } = parseInput(createEventCommand, command);

  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroup(input.eventGroupId));
    requireAllowed(actor.canEdit(group));
    const schedule = await buildSchedule(tx, input, group.campusId);
    return tx.create(group.eventGroupId, schedule);
  });
}

export async function updateEventSchedule<Event>(
  command: UpdateEventScheduleCommand,
  actor: EventCommandActor,
  port: EventCommandPort<Event>,
) {
  assertWritable(actor);
  const {
    eventId,
    input,
    expectedRevision,
    reconfirm = false,
  } = parseInput(updateEventScheduleCommand, command);

  return port.inTransaction(async (tx) => {
    const previous = requireFound(await tx.loadEvent(eventId));
    requireAllowed(actor.canEdit(previous.target));
    if (previous.series)
      throw UseCaseError.conflict(
        "Wähle den Umfang der Änderung im Seriendialog.",
      );
    if (
      expectedRevision !== undefined &&
      expectedRevision !== previous.revision
    )
      throw UseCaseError.conflict(
        "Der Termin wurde zwischenzeitlich geändert.",
      );
    const schedule = await buildSchedule(
      tx,
      input,
      previous.target.campusId,
      previous.schedule.venueId,
    );
    const moved = scheduleMoved(previous.schedule, schedule);
    const event = await tx.update(previous.event, schedule, moved);
    if (!moved) return { event, changedPeople: [] };
    const changedPeople = await applyScheduleChange(tx, {
      event,
      eventId,
      previous: previous.schedule,
      schedule,
      now: port.now(),
      reconfirm,
    });
    return { event, changedPeople };
  });
}

/** A moved event: its schedule before and after the change. */
type ScheduleChange<Event> = {
  event: Event;
  eventId: string;
  previous: EventSchedule;
  schedule: EventSchedule;
  now: Date;
  /** Asks assigned people to confirm their service again. */
  reconfirm: boolean;
};

export async function applyScheduleChange<Event>(
  tx: EventTransaction<Event>,
  { event, eventId, previous, schedule, now, reconfirm }: ScheduleChange<Event>,
) {
  const extras = await tx.extraRecipients(eventId);
  await tx.moveBookings(eventId, schedule);
  const { changedPeople, recipients } = await tx.reconcileServiceAssignments(
    eventId,
    schedule.startsAt,
    now,
    reconfirm,
  );
  await tx.recordChange(event, previous, schedule, reconfirm);
  const byPerson = new Map(
    [...extras, ...recipients].map((recipient) => [
      recipient.personId,
      recipient,
    ]),
  );
  for (const recipient of byPerson.values())
    await tx.queueScheduleNotice(event, recipient);
  return [...new Set([...changedPeople, ...byPerson.keys()])];
}

export async function archiveEvent<Event>(
  command: ArchiveEventCommand,
  actor: EventCommandActor,
  port: EventCommandPort<Event>,
) {
  assertWritable(actor);
  const request = parseInput(archiveEventCommand, command);

  return port.inTransaction(async (tx) => {
    const previous = requireFound(await tx.loadEvent(request.eventId));
    requireAllowed(actor.canEdit(previous.target));
    const now = port.now();
    const people = await tx.cancelServiceAssignments(request.eventId, now);
    await tx.archive(
      previous.event,
      now,
      request.input?.publicly ?? "CANCELED",
    );
    return people;
  });
}
