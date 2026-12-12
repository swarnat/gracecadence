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
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { EventCommands } from "../../event-command";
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

type Command<K extends keyof EventCommands> = Parameters<EventCommands[K]>[1];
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
  command: Command<"updateSchedule">,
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
  { eventId, schedule, expectedRevision, reconfirm }: Command<"reschedule">,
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
  command: Command<"create">,
) {
  const event = await createEvent(command, editor(actor), port(deps, actor));
  return serializeEvent(actor, event);
}

async function archive(
  deps: EventDeps,
  actor: Actor,
  command: Command<"archive">,
) {
  const people = await archiveEvent(command, editor(actor), port(deps, actor));
  publishAfterCommit(deps, people);
  return { ok: true as const };
}

export function createEventCommands(
  ...injected: EventCommandInjections
): EventCommands {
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
    preview: (actor, query) => previewChange(deps, actor, query),
    reschedule: (actor, command) => reschedule(deps, actor, command),
    createSeries: (actor, command) => createEventSeries(deps, actor, command),
    updateSeries: (actor, command) => updateEventSeries(deps, actor, command),
    create: (actor, command) => create(deps, actor, command),
    updateSchedule: (actor, command) => updateSchedule(deps, actor, command),
    archive: (actor, command) => archive(deps, actor, command),
  };
}
