import type {
  CreateSeriesCommand,
  UpdateSeriesCommand,
} from "@gemeinde/contracts/events";
import {
  assertWritable,
  changedRule,
  dayDifference,
  parishDay,
  Recurrence,
  requireAllowed,
  requireFound,
  seriesHorizon,
  shiftDay,
  slotMover,
  UseCaseError,
  type MoveSlot,
  type RecurrenceFields,
} from "@gemeinde/foundation";
import { eventSchedule, type EventSchedule } from "../domain/schedule.js";
import { exceptionSlots, skipMoves } from "../domain/series-slots.js";

type Target = { eventGroupId: string; campusId: string };
type Actor = { simulation: boolean; canEdit(target: Target): boolean };
export type SeriesData = Omit<CreateSeriesCommand["input"], "rule"> & {
  rule: RecurrenceFields;
  endsBefore: string | null;
};
export type Series = SeriesData & { id: string };
type ScheduledOccurrence = EventSchedule & { date: string };
export type SeriesOccurrence = ScheduledOccurrence & {
  id: string;
  seriesId: string;
  detached: boolean;
  archived: boolean;
  revision: number;
};
type OccurrenceChange = Pick<
  SeriesOccurrence,
  "seriesId" | "date" | "detached"
>;
export interface SeriesStore {
  target(eventGroupId: string): Promise<Target | null>;
  venueStatus(
    venueId: string,
    campusId: string,
  ): Promise<"active" | "archived" | null>;
  validTemplate(templateId: string, eventGroupId: string): Promise<boolean>;
  load(id: string): Promise<Series | null>;
  save(data: SeriesData, id?: string): Promise<Series>;
  occurrence(id: string): Promise<SeriesOccurrence | null>;
  occurrences(id: string): Promise<SeriesOccurrence[]>;
  add(seriesId: string, occurrence: ScheduledOccurrence): Promise<string>;
  change(
    occurrence: SeriesOccurrence,
    schedule: EventSchedule,
    change: OccurrenceChange,
    reconfirm: boolean,
  ): Promise<void>;
  /** Archives an occurrence the series no longer has and releases its slot. */
  archive(occurrence: SeriesOccurrence): Promise<void>;
  /** Takes an occurrence out of its series. */
  releaseSlot(occurrence: SeriesOccurrence): Promise<void>;
  setOccurrenceSlot(
    occurrence: SeriesOccurrence,
    seriesId: string,
    date: string,
  ): Promise<void>;
  skipped(id: string): Promise<string[]>;
  moveSkip(
    id: string,
    date: string,
    nextId: string,
    nextDate: string,
  ): Promise<void>;
}

const seriesMissing = "Serie, Termin oder Ort wurde nicht gefunden.";
async function permitted(
  actor: Actor,
  store: SeriesStore,
  eventGroupId: string,
) {
  const target = requireFound(await store.target(eventGroupId), seriesMissing);
  assertWritable(actor);
  requireAllowed(actor.canEdit(target));
  return target;
}

function materialization(series: SeriesData, from: string, now: Date) {
  const through = seriesHorizon(now);
  const end =
    series.endsBefore && series.endsBefore <= through
      ? shiftDay(series.endsBefore, -1)
      : through;
  return new Recurrence(series.rule).expand(from, end).map((occurrence) => ({
    ...occurrence,
    title: series.title,
    venueId: series.venueId,
  }));
}

export async function refreshSeries(
  id: string,
  store: SeriesStore,
  now: Date,
  initial = false,
) {
  const series = await store.load(id);
  if (!series) return [];
  const target = await store.target(series.eventGroupId);
  if (
    !target ||
    (await store.venueStatus(series.venueId, target.campusId)) !== "active"
  )
    return [];
  const used = new Set([
    ...(await store.skipped(id)),
    ...(await store.occurrences(id)).map(({ date }) => date),
  ]);
  const created: string[] = [];
  for (const occurrence of materialization(
    series,
    initial ? series.rule.startDate : parishDay(now),
    now,
  )) {
    if (!used.has(occurrence.date))
      created.push(await store.add(id, occurrence));
  }
  return created;
}

export async function createSeries(
  input: CreateSeriesCommand["input"],
  actor: Actor,
  store: SeriesStore,
  now: Date,
) {
  const { campusId } = await permitted(actor, store, input.eventGroupId);
  if ((await store.venueStatus(input.venueId, campusId)) !== "active")
    throw UseCaseError.notFound(seriesMissing);
  if (
    input.templateId &&
    !(await store.validTemplate(input.templateId, input.eventGroupId))
  )
    throw UseCaseError.notFound("Die Eventvorlage wurde nicht gefunden.");
  const rule = new Recurrence(input.rule);
  if (!rule.expand(rule.fields.startDate, seriesHorizon(now)).length)
    throw UseCaseError.invalid(
      "Im Planungshorizont muss mindestens ein Serientermin liegen.",
    );
  if (rule.fields.startDate < shiftDay(parishDay(now), -366))
    throw UseCaseError.invalid(
      "Der Serienbeginn darf höchstens ein Jahr zurückliegen.",
    );
  const { id } = await store.save({ ...input, endsBefore: null });
  return { id, eventIds: await refreshSeries(id, store, now, true) };
}

type SeriesUpdate = Omit<UpdateSeriesCommand, "name">;

/** The plan of one series update: which occurrences change and how. */
type UpdatePlan = {
  previous: Series;
  occurrence: SeriesOccurrence;
  nextData: SeriesData;
  /** First date that the new rule materializes from. */
  from: string;
  /** New occurrences by date that the update creates or moves to. */
  plan: Map<string, ScheduledOccurrence>;
  affected: SeriesOccurrence[];
  /** Occurrences changed or removed on their own, with their new slots. */
  exceptions: { occurrence: SeriesOccurrence; date: string | null }[];
  skipped: string[];
  moveSlot: MoveSlot;
  split: boolean;
};

function retainArchivedVenue(
  { previous, from, affected, plan, nextData }: UpdatePlan,
  now: Date,
) {
  const existing = new Map(
    affected
      .filter(({ archived, detached }) => !archived && !detached)
      .map((item) => [item.date, item]),
  );
  const originalDates = new Set(
    materialization(previous, from, now).map(({ date }) => date),
  );
  for (const date of plan.keys()) {
    const item = existing.get(date);
    if (item?.venueId === nextData.venueId) continue;
    if (item || !originalDates.has(date))
      throw UseCaseError.notFound(seriesMissing);
    // Existing rules can reach beyond the materialized horizon. Wait for an active venue.
    plan.delete(date);
  }
}

/** Lets the exceptions follow the series, so that removed dates stay removed. */
async function moveExceptions(
  store: SeriesStore,
  { previous, exceptions, skipped, moveSlot, split }: UpdatePlan,
  nextId: string,
) {
  const moving = exceptions.filter(
    ({ occurrence, date }) => split || date !== occurrence.date,
  );
  // One may move to the old slot of another, so all of them give way first.
  for (const { occurrence } of moving) await store.releaseSlot(occurrence);
  for (const { occurrence, date } of moving)
    if (date) await store.setOccurrenceSlot(occurrence, nextId, date);
  for (const { from, to } of skipMoves(skipped, moveSlot, split))
    await store.moveSkip(previous.id, from, nextId, to);
}

/** Loads the edited occurrence and checks rights, venue and revision. */
async function loadUpdate(
  input: SeriesUpdate,
  actor: Actor,
  store: SeriesStore,
) {
  const occurrence = requireFound(
    await store.occurrence(input.occurrenceId),
    seriesMissing,
  );
  const previous = requireFound(
    await store.load(occurrence.seriesId),
    seriesMissing,
  );
  const { campusId } = await permitted(actor, store, previous.eventGroupId);
  const venueId = input.schedule.venueId;
  const venue = requireFound(
    await store.venueStatus(venueId, campusId),
    seriesMissing,
  );
  if (venue === "archived" && venueId !== occurrence.venueId)
    throw UseCaseError.notFound(seriesMissing);
  if (occurrence.archived || (occurrence.detached && input.scope !== "single"))
    throw UseCaseError.conflict(
      "Der Termin kann in diesem Umfang nicht geändert werden.",
    );
  if (occurrence.revision !== input.expectedRevision)
    throw UseCaseError.conflict("Der Termin wurde zwischenzeitlich geändert.");
  return { occurrence, previous, venue };
}

/** The first day that belongs to the next part of a split series. */
const movedCutoff = (
  endsBefore: string,
  moveSlot: MoveSlot,
  { from, to }: { from: string; to: string },
) => moveSlot(endsBefore) ?? shiftDay(endsBefore, dayDifference(from, to));

async function planUpdate(
  input: SeriesUpdate & { scope: "all" | "following" },
  { previous, occurrence }: { previous: Series; occurrence: SeriesOccurrence },
  store: SeriesStore,
  now: Date,
): Promise<UpdatePlan> {
  const schedule = eventSchedule(input.schedule);
  const rule = changedRule(previous.rule, {
    date: occurrence.date,
    next: schedule,
    scope: input.scope,
    explicit: input.rule,
  });
  // A moved date also moves the split cutoff and the slots of the exceptions.
  // An explicit rule names its own days, so removed dates keep their slots.
  const newDay = parishDay(schedule.startsAt);
  const moveSlot = input.rule
    ? (day: string) => day
    : slotMover(previous.rule, occurrence.date, newDay);
  const split = input.scope === "following";
  const inScope = (date: string) => !split || date >= occurrence.date;
  const nextData = {
    ...previous,
    title: schedule.title,
    venueId: schedule.venueId,
    rule,
    endsBefore:
      previous.endsBefore &&
      movedCutoff(previous.endsBefore, moveSlot, {
        from: occurrence.date,
        to: input.rule ? occurrence.date : newDay,
      }),
  };
  const earliest = [rule.startDate, previous.rule.startDate].sort()[0];
  const from = split ? rule.startDate : (earliest ?? rule.startDate);
  const plan = new Map(
    materialization(nextData, from, now).map((entry) => [entry.date, entry]),
  );
  const affected = (await store.occurrences(previous.id)).filter(({ date }) =>
    inScope(date),
  );
  const exceptions = exceptionSlots(
    affected.filter(({ detached, archived }) => detached || archived),
    moveSlot,
  );
  const skipped = (await store.skipped(previous.id)).filter(inScope);
  for (const { date } of exceptions) if (date) plan.delete(date);
  for (const skip of skipped) plan.delete(moveSlot(skip) ?? skip);
  return {
    previous,
    occurrence,
    nextData,
    from,
    plan,
    affected,
    exceptions,
    skipped,
    moveSlot,
    split,
  };
}

/** Changes, archives and adds occurrences according to the plan. */
async function applyUpdate(
  store: SeriesStore,
  update: UpdatePlan,
  reconfirm: boolean,
) {
  const { previous, occurrence, nextData, plan, split } = update;
  if (split)
    await store.save({ ...previous, endsBefore: occurrence.date }, previous.id);
  const next = await store.save(nextData, split ? undefined : previous.id);
  const eventIds: string[] = [];
  for (const item of update.affected) {
    if (item.detached || item.archived) continue;
    const entry = plan.get(item.date);
    if (entry) {
      await store.change(
        item,
        entry,
        { seriesId: next.id, detached: false, date: item.date },
        reconfirm,
      );
      plan.delete(item.date);
      eventIds.push(item.id);
    } else await store.archive(item);
  }
  await moveExceptions(store, update, next.id);
  for (const entry of plan.values())
    eventIds.push(await store.add(next.id, entry));
  return { id: next.id, eventIds };
}

export async function updateSeries(
  input: SeriesUpdate,
  actor: Actor,
  store: SeriesStore,
  now: Date,
) {
  const loaded = await loadUpdate(input, actor, store);
  const { occurrence, previous } = loaded;
  if (input.scope === "single") {
    await store.change(
      occurrence,
      eventSchedule(input.schedule),
      { seriesId: previous.id, detached: true, date: occurrence.date },
      !!input.reconfirm,
    );
    return { id: previous.id, eventIds: [occurrence.id] };
  }
  const update = await planUpdate(
    { ...input, scope: input.scope },
    loaded,
    store,
    now,
  );
  if (loaded.venue === "archived") retainArchivedVenue(update, now);
  return applyUpdate(store, update, !!input.reconfirm);
}
