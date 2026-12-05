import type { ScheduleAssignmentEffects } from "@gemeinde/contracts/service-planning";
import {
  archiveEventCommand,
  createEventCommand,
  updateEventScheduleCommand,
  type ArchiveEventCommand,
  type CreateEventCommand,
  type UpdateEventScheduleCommand,
} from "@gemeinde/contracts/events";
import { UseCaseError } from "@gemeinde/foundation";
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
  archive(event: Event, at: Date): Promise<void>;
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

function assertWrite(actor: EventCommandActor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}

function requireEntry<T>(entry: T | null): T {
  if (entry === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return entry;
}

function assertEdit(actor: EventCommandActor, target: EventTarget) {
  if (!actor.canEdit(target))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}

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
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return eventSchedule(input);
}

export async function createEvent<Event>(
  command: CreateEventCommand,
  actor: EventCommandActor,
  port: EventCommandPort<Event>,
) {
  assertWrite(actor);
  const parsed = createEventCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { input } = parsed.data;

  return port.inTransaction(async (tx) => {
    const group = requireEntry(await tx.loadGroup(input.eventGroupId));
    assertEdit(actor, group);
    const schedule = await buildSchedule(tx, input, group.campusId);
    return tx.create(group.eventGroupId, schedule);
  });
}

export async function updateEventSchedule<Event>(
  command: UpdateEventScheduleCommand,
  actor: EventCommandActor,
  port: EventCommandPort<Event>,
) {
  assertWrite(actor);
  const parsed = updateEventScheduleCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { eventId, input, expectedRevision, reconfirm = false } = parsed.data;

  return port.inTransaction(async (tx) => {
    const previous = requireEntry(await tx.loadEvent(eventId));
    assertEdit(actor, previous.target);
    if (previous.series)
      throw new UseCaseError(
        "conflict",
        "Wähle den Umfang der Änderung im Seriendialog.",
      );
    if (
      expectedRevision !== undefined &&
      expectedRevision !== previous.revision
    )
      throw new UseCaseError(
        "conflict",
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
    const changedPeople = await applyScheduleChange(
      tx,
      event,
      eventId,
      previous.schedule,
      schedule,
      port.now(),
      reconfirm,
    );
    return { event, changedPeople };
  });
}

export async function applyScheduleChange<Event>(
  tx: EventTransaction<Event>,
  event: Event,
  eventId: string,
  previous: EventSchedule,
  schedule: EventSchedule,
  now: Date,
  reconfirm: boolean,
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
  assertWrite(actor);
  const parsed = archiveEventCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );

  return port.inTransaction(async (tx) => {
    const previous = requireEntry(await tx.loadEvent(parsed.data.eventId));
    assertEdit(actor, previous.target);
    const now = port.now();
    const people = await tx.cancelServiceAssignments(parsed.data.eventId, now);
    await tx.archive(previous.event, now);
    return people;
  });
}
