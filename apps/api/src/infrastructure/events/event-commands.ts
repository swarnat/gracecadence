import {
  archiveEvent,
  createEvent,
  eventEditor,
  updateEventSchedule,
  type EventCommandPort,
} from "@gemeinde/backend/events";
import type { EventTemplateEffects } from "@gemeinde/contracts/events";
import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import type {
  ArchiveEventCommand,
  CreateEventCommand,
  CreateSeriesCommand,
  PreviewEventChangeQuery,
  RescheduleEventCommand,
  UpdateEventScheduleCommand,
  UpdateSeriesCommand,
} from "@gemeinde/contracts/events";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import { serializeEvent, type EventRow } from "../../event-view";
import type { Mail } from "../../mail";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import type { EventAssignmentReconciliation } from "../../service-planning-command";
import {
  eventTransactionFor,
  publishAfterCommit,
  type EventDeps,
} from "./event-deps";
import { previewChange } from "./event-preview";
import { scheduleNotices } from "./schedule-notice";
import { createEventSeries, updateEventSeries } from "./series-commands";
import { eventsWrite } from "./write";

/** The providers app.ts injects, in this order. */
type EventCommandInjections = [
  db: Database,
  auth: Auth,
  access: Access,
  mail: Mail,
  config: AppConfig,
  updates: PersonalServiceUpdates,
  reconcileAssignments: EventAssignmentReconciliation,
  bookings: EventResourceBookings,
  templates: EventTemplateEffects,
  tasks: AgendaChangeTasks,
  assignmentPreview: AssignmentChangePreview,
];

function port(deps: EventDeps, actor: Actor): EventCommandPort<EventRow> {
  return {
    now: () => new Date(),
    inTransaction: (work) =>
      eventsWrite(deps, actor, (tx) =>
        work(eventTransactionFor(deps, tx, actor)),
      ),
  };
}

const editor = (actor: Actor) => eventEditor(principal(actor));

async function updateSchedule(
  deps: EventDeps,
  actor: Actor,
  command: UpdateEventScheduleCommand,
) {
  const { event, changedPeople } = await updateEventSchedule(
    command,
    editor(actor),
    port(deps, actor),
  );
  publishAfterCommit(deps, changedPeople);
  return serializeEvent(actor, event);
}

function reschedule(
  deps: EventDeps,
  actor: Actor,
  { eventId, schedule, expectedRevision, reconfirm }: RescheduleEventCommand,
) {
  return updateSchedule(deps, actor, {
    name: "events.update-schedule.v1",
    eventId,
    input: schedule,
    expectedRevision,
    reconfirm,
  });
}

async function create(
  deps: EventDeps,
  actor: Actor,
  command: CreateEventCommand,
) {
  const event = await createEvent(command, editor(actor), port(deps, actor));
  return serializeEvent(actor, event);
}

async function archive(
  deps: EventDeps,
  actor: Actor,
  command: ArchiveEventCommand,
) {
  const people = await archiveEvent(command, editor(actor), port(deps, actor));
  publishAfterCommit(deps, people);
  return { ok: true as const };
}

export function createEventCommands(...injected: EventCommandInjections) {
  const [db, auth, access, mail, config, updates, ...collaborators] = injected;
  const [reconcileAssignments, bookings, templates, tasks, assignmentPreview] =
    collaborators;
  const deps: EventDeps = {
    db,
    auth,
    access,
    updates,
    reconcileAssignments,
    bookings,
    templates,
    tasks,
    assignmentPreview,
    queueScheduleNotice: scheduleNotices(mail, config),
  };
  return {
    preview: (actor: Actor, query: PreviewEventChangeQuery) =>
      previewChange(deps, actor, query),
    reschedule: (actor: Actor, command: RescheduleEventCommand) =>
      reschedule(deps, actor, command),
    createSeries: (actor: Actor, command: CreateSeriesCommand) =>
      createEventSeries(deps, actor, command),
    updateSeries: (actor: Actor, command: UpdateSeriesCommand) =>
      updateEventSeries(deps, actor, command),
    create: (actor: Actor, command: CreateEventCommand) =>
      create(deps, actor, command),
    updateSchedule: (actor: Actor, command: UpdateEventScheduleCommand) =>
      updateSchedule(deps, actor, command),
    archive: (actor: Actor, command: ArchiveEventCommand) =>
      archive(deps, actor, command),
  };
}
export type EventCommands = ReturnType<typeof createEventCommands>;
