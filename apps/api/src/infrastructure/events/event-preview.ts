import {
  calendarEditor,
  eventEditor,
  previewEventChange,
  previewShowsPerson,
  scheduleMoved,
  updateSeries,
  type SeriesStore,
} from "@gemeinde/backend/events";
import type { EventChangePreview } from "@gemeinde/contracts/events";
import { requireFound } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { principal, type Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import type { EventCommands } from "../../event-command";
import { activeEvents, eventInclude, eventTarget } from "../../event-view";
import { seriesStoreFor, type EventDeps } from "./event-deps";

type Query = Parameters<EventCommands["preview"]>[1];
type Schedule = Query["schedule"];
type StoredSchedule = {
  title: string;
  venueId: string;
  startsAt: Date;
  endsAt: Date;
};
type Plan = { id: string; schedule: Schedule };
type Assess = (id: string, schedule: Schedule) => Promise<EventChangePreview>;

async function venueSelectable(
  read: DatabaseReadClient,
  schedule: Schedule,
  campusId: string,
  currentVenueId: string,
) {
  return !!(await read.venue.findFirst({
    where: {
      id: schedule.venueId,
      campusId,
      // The current venue stays selectable after it was archived.
      archivedAt: schedule.venueId === currentVenueId ? undefined : null,
    },
    select: { id: true },
  }));
}

const planOf = (
  id: string,
  { title, venueId, startsAt, endsAt }: StoredSchedule,
): Plan => ({
  id,
  schedule: {
    title,
    venueId,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  },
});

/** A series store that records the planned changes instead of writing them. */
function dryRunStore(store: SeriesStore, plans: Plan[]): SeriesStore {
  return {
    ...store,
    save: (data, id) => Promise.resolve({ ...data, id: id ?? randomUUID() }),
    add: (_id, row) => {
      const id = randomUUID();
      plans.push(planOf(id, row));
      return Promise.resolve(id);
    },
    change: (row, next) => {
      if (scheduleMoved(row, next)) plans.push(planOf(row.id, next));
      return Promise.resolve();
    },
    archive: (row) => {
      plans.push(planOf(row.id, row));
      return Promise.resolve();
    },
    setOccurrenceSlot: () => Promise.resolve(),
    moveSkip: () => Promise.resolve(),
  };
}

/** Sums up the impact of every occurrence the series change touches. */
function previewSeries(
  deps: EventDeps,
  actor: Actor,
  query: Query & { scope: NonNullable<Query["scope"]>; revision: number },
  assess: Assess,
) {
  return deps.db.readOwned("events", async (tx: Prisma.TransactionClient) => {
    const plans: Plan[] = [];
    await updateSeries(
      {
        occurrenceId: query.eventId,
        scope: query.scope,
        schedule: query.schedule,
        rule: query.rule,
        expectedRevision: query.revision,
      },
      calendarEditor(principal(actor)),
      dryRunStore(seriesStoreFor(deps, tx, actor), plans),
      new Date(),
    );
    const result: EventChangePreview = {
      revision: query.revision,
      assignments: [],
      tasks: [],
      bookings: [],
    };
    for (const plan of plans) {
      const impact = await assess(plan.id, plan.schedule);
      result.assignments.push(...impact.assignments);
      result.tasks.push(...impact.tasks);
      result.bookings.push(...impact.bookings);
    }
    return result;
  });
}

export async function previewChange(
  deps: EventDeps,
  actor: Actor,
  query: Query,
) {
  const read = deps.db.readClient("events");
  const event = requireFound(
    await read.event.findFirst({
      where: { id: query.eventId, ...activeEvents },
      include: eventInclude,
    }),
    "Das Event wurde nicht gefunden.",
  );
  const { revision, seriesId, venueId } = event.appointment;
  const target = eventTarget(event);
  const editor = seriesId ? calendarEditor : eventEditor;
  const editable = editor(principal(actor)).canEdit(target);
  const validVenue =
    editable &&
    (await venueSelectable(read, query.schedule, target.campusId, venueId));
  const assess: Assess = (id, proposal) =>
    previewEventChange(
      proposal,
      { id, revision, editable, validVenue },
      {
        assignments: deps.assignmentPreview,
        agenda: deps.tasks,
        bookings: () =>
          deps.bookings.preview(id, {
            ...proposal,
            startsAt: new Date(proposal.startsAt),
            endsAt: new Date(proposal.endsAt),
          }),
        visible: previewShowsPerson(principal(actor)),
      },
    );
  const { scope } = query;
  if (!seriesId || !scope || scope === "single" || !validVenue)
    return assess(query.eventId, query.schedule);
  return previewSeries(deps, actor, { ...query, scope, revision }, assess);
}
