import type {
  CreateSeriesCommand,
  UpdateSeriesCommand,
} from "@gemeinde/contracts/events";
import { UseCaseError } from "@gemeinde/foundation";
import {
  Recurrence,
  berlinDate,
  berlinWallTime,
  type RecurrenceFields,
} from "../domain/recurrence.js";
import { eventSchedule, type EventSchedule } from "../domain/schedule.js";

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
  archive(occurrence: SeriesOccurrence, releaseSlot: boolean): Promise<void>;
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

const dayLength = 86400000;
const dayMillis = (date: string) => Date.parse(date + "T00:00:00Z");
const shift = (date: string, days: number) =>
  new Date(dayMillis(date) + days * dayLength).toISOString().slice(0, 10);
function horizon(now: Date) {
  const day = berlinDate(now);
  const next = new Date(dayMillis(day));
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next.toISOString().slice(0, 10);
}

const missing = () =>
  new UseCaseError("not_found", "Serie, Termin oder Ort wurde nicht gefunden.");

function required<T>(entry: T | null): T {
  if (entry === null) throw missing();
  return entry;
}
async function permitted(
  actor: Actor,
  store: SeriesStore,
  eventGroupId: string,
) {
  const target = required(await store.target(eventGroupId));
  if (actor.simulation || !actor.canEdit(target))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return target;
}

function materialization(series: SeriesData, from: string, now: Date) {
  const through = horizon(now);
  const end =
    series.endsBefore && series.endsBefore <= through
      ? shift(series.endsBefore, -1)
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
    initial ? series.rule.startDate : berlinDate(now),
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
    throw missing();
  if (
    input.templateId &&
    !(await store.validTemplate(input.templateId, input.eventGroupId))
  )
    throw new UseCaseError(
      "not_found",
      "Die Eventvorlage wurde nicht gefunden.",
    );
  const rule = new Recurrence(input.rule);
  if (!rule.expand(rule.fields.startDate, horizon(now)).length)
    throw new UseCaseError(
      "invalid",
      "Im Planungshorizont muss mindestens ein Serientermin liegen.",
    );
  if (rule.fields.startDate < shift(berlinDate(now), -366))
    throw new UseCaseError(
      "invalid",
      "Der Serienbeginn darf höchstens ein Jahr zurückliegen.",
    );
  const { id } = await store.save({ ...input, endsBefore: null });
  return { id, eventIds: await refreshSeries(id, store, now, true) };
}

function changedRule(
  old: RecurrenceFields,
  date: string,
  next: EventSchedule,
  scope: "all" | "following",
  explicit?: RecurrenceFields,
) {
  if (explicit) return new Recurrence(explicit).fields;
  const newDay = berlinDate(next.startsAt);
  const days = Math.round((dayMillis(newDay) - dayMillis(date)) / dayLength);
  const durationMinutes = (+next.endsAt - +next.startsAt) / 60000;
  const weekdays = old.weekdays.map(
    (day) => ((((day - 1 + days) % 7) + 7) % 7) + 1,
  );
  const ordinal = (day: string) => Math.ceil(Number(day.slice(8, 10)) / 7);
  const isLast = (day: string) => day.slice(0, 7) !== shift(day, 7).slice(0, 7);
  const ordinals = old.ordinals && [
    ...new Set(
      old.ordinals.map((value) => {
        if (
          !days ||
          (value !== ordinal(date) && !(value === -1 && isLast(date)))
        )
          return value;
        return value === -1 && isLast(newDay) ? -1 : ordinal(newDay);
      }),
    ),
  ];
  const startDate = scope === "following" ? newDay : shift(old.startDate, days);
  const elapsed =
    scope === "following" && old.count !== undefined
      ? new Recurrence(old).expand(old.startDate, shift(date, -1)).length
      : 0;
  return new Recurrence({
    ...old,
    startDate,
    weekdays,
    ordinals,
    localTime: berlinWallTime(next.startsAt),
    durationMinutes,
    until: old.until && shift(old.until, days),
    count: old.count === undefined ? undefined : old.count - elapsed,
  }).fields;
}

function retainArchivedVenue(
  previous: Series,
  from: string,
  now: Date,
  affected: SeriesOccurrence[],
  plan: Map<string, ScheduledOccurrence>,
  venueId: string,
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
    if (item?.venueId === venueId) continue;
    if (item || !originalDates.has(date)) throw missing();
    // Existing rules can reach beyond the materialized horizon. Wait for an active venue.
    plan.delete(date);
  }
}

async function moveExceptionSlots(
  store: SeriesStore,
  previousId: string,
  nextId: string,
  exceptions: SeriesOccurrence[],
  skipped: string[],
  movedDays: number,
) {
  // Free destinations in movement order before reusing them in the same series.
  const inMoveOrder = (a: string, b: string) =>
    movedDays > 0 ? b.localeCompare(a) : a.localeCompare(b);
  exceptions.sort((a, b) => inMoveOrder(a.date, b.date));
  for (const item of exceptions)
    await store.setOccurrenceSlot(item, nextId, shift(item.date, movedDays));
  for (const date of skipped.sort(inMoveOrder))
    await store.moveSkip(previousId, date, nextId, shift(date, movedDays));
}

export async function updateSeries(
  input: Omit<UpdateSeriesCommand, "name">,
  actor: Actor,
  store: SeriesStore,
  now: Date,
) {
  const occurrence = required(await store.occurrence(input.occurrenceId));
  const previous = required(await store.load(occurrence.seriesId));
  const { campusId } = await permitted(actor, store, previous.eventGroupId);
  const venueId = input.schedule.venueId;
  const venue = required(await store.venueStatus(venueId, campusId));
  if (venue === "archived" && venueId !== occurrence.venueId) throw missing();
  if (occurrence.archived || (occurrence.detached && input.scope !== "single"))
    throw new UseCaseError(
      "conflict",
      "Der Termin kann in diesem Umfang nicht geändert werden.",
    );
  if (occurrence.revision !== input.expectedRevision)
    throw new UseCaseError(
      "conflict",
      "Der Termin wurde zwischenzeitlich geändert.",
    );
  const schedule = eventSchedule(input.schedule);
  if (input.scope === "single") {
    await store.change(
      occurrence,
      schedule,
      { seriesId: previous.id, detached: true, date: occurrence.date },
      !!input.reconfirm,
    );
    return { id: previous.id, eventIds: [occurrence.id] };
  }
  const rule = changedRule(
    previous.rule,
    occurrence.date,
    schedule,
    input.scope,
    input.rule,
  );
  // An implicit date move shifts the split cutoff and the logical exception slots.
  const movedDays = input.rule
    ? 0
    : Math.round(
        (dayMillis(berlinDate(schedule.startsAt)) -
          dayMillis(occurrence.date)) /
          dayLength,
      );
  const split = input.scope === "following";
  const rows = await store.occurrences(previous.id);
  const skips = await store.skipped(previous.id);
  const nextData = {
    ...previous,
    title: schedule.title,
    venueId: schedule.venueId,
    rule,
    endsBefore: previous.endsBefore && shift(previous.endsBefore, movedDays),
  };
  const from = split
    ? rule.startDate
    : rule.startDate < previous.rule.startDate
      ? rule.startDate
      : previous.rule.startDate;
  const plan = new Map(
    materialization(nextData, from, now).map((entry) => [entry.date, entry]),
  );
  const affected = rows.filter(({ date }) => !split || date >= occurrence.date);
  const exceptions = affected.filter(
    ({ detached, archived }) => detached || archived,
  );
  const skipped = skips.filter((date) => !split || date >= occurrence.date);
  const movedDate = (date: string) => shift(date, movedDays);
  const exceptionSlots = new Set(exceptions.map(({ date }) => movedDate(date)));
  for (const date of exceptionSlots) plan.delete(date);
  for (const date of skipped) plan.delete(movedDate(date));

  if (venue === "archived")
    retainArchivedVenue(previous, from, now, affected, plan, venueId);

  if (split)
    await store.save({ ...previous, endsBefore: occurrence.date }, previous.id);
  const next = await store.save(nextData, split ? undefined : previous.id);

  const eventIds: string[] = [];
  for (const item of affected) {
    if (item.detached || item.archived) continue;
    const entry = plan.get(item.date);
    if (entry) {
      await store.change(
        item,
        entry,
        { seriesId: next.id, detached: false, date: item.date },
        !!input.reconfirm,
      );
      plan.delete(item.date);
      eventIds.push(item.id);
    } else await store.archive(item, !split && exceptionSlots.has(item.date));
  }

  if (split || movedDays)
    await moveExceptionSlots(
      store,
      previous.id,
      next.id,
      exceptions,
      skipped,
      movedDays,
    );
  for (const entry of plan.values())
    eventIds.push(await store.add(next.id, entry));
  return { id: next.id, eventIds };
}
