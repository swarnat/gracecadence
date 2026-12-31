import {
  berlinWallTime,
  Recurrence,
  type RecurrenceFields,
} from "./recurrence.js";
import { days, minutes, parishDay } from "./time.js";

const dayMillis = (date: string) => Date.parse(date + "T00:00:00Z");

/** Moves a `YYYY-MM-DD` date by whole calendar days. */
export const shiftDay = (date: string, count: number) =>
  new Date(dayMillis(date) + days(count)).toISOString().slice(0, 10);

/** Whole calendar days from one `YYYY-MM-DD` date to another. */
export const dayDifference = (from: string, to: string) =>
  Math.round((dayMillis(to) - dayMillis(from)) / days(1));

/** The last day that series materialize: one year after today in the parish. */
export function seriesHorizon(now: Date) {
  const next = new Date(dayMillis(parishDay(now)));
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next.toISOString().slice(0, 10);
}

/** Moves a weekday (1 = Monday … 7 = Sunday) by a number of days. */
const shiftWeekday = (day: number, moved: number) =>
  ((((day - 1 + moved) % 7) + 7) % 7) + 1;
const ordinal = (day: string) => Math.ceil(Number(day.slice(8, 10)) / 7);
const isLastWeek = (day: string) =>
  day.slice(0, 7) !== shiftDay(day, 7).slice(0, 7);

const matchesOrdinal = (value: number, day: string) =>
  value === ordinal(day) || (value === -1 && isLastWeek(day));

/** Moves a monthly ordinal if it matched the old date to the new date. */
function shiftOrdinal(value: number, date: string, newDay: string) {
  if (date === newDay || !matchesOrdinal(value, date)) return value;
  return value === -1 && isLastWeek(newDay) ? -1 : ordinal(newDay);
}
const shiftOrdinals = (
  ordinals: readonly number[],
  date: string,
  newDay: string,
) => [...new Set(ordinals.map((value) => shiftOrdinal(value, date, newDay)))];

const weekdayOf = (day: string) => new Date(dayMillis(day)).getUTCDay() || 7;
/** The first day of the month that lies `count` months after the given day. */
function monthStart(day: string, count: number) {
  const date = new Date(dayMillis(day.slice(0, 7) + "-01"));
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}
/** The weekday with this ordinal in a month; null if the month has none. */
function nthWeekday(first: string, weekday: number, nth: number) {
  const start = shiftDay(first, (weekday - weekdayOf(first) + 7) % 7);
  const days = [0, 7, 14, 21, 28]
    .map((offset) => shiftDay(start, offset))
    .filter((day) => day.slice(0, 7) === first.slice(0, 7));
  return days.at(nth === -1 ? -1 : nth - 1) ?? null;
}

/** Finds the day of a series that takes the place of an old one. */
export type MoveSlot = (day: string) => string | null;

/**
 * Follows the occurrences of a rule after the one on `date` moved to `newDay`,
 * like `changedRule` derives the new rule. Monthly occurrences move by
 * different numbers of days. Null when a day has no counterpart.
 */
export function slotMover(
  { frequency, ordinals = [] }: RecurrenceFields,
  date: string,
  newDay: string,
): MoveSlot {
  const moved = dayDifference(date, newDay);
  if (frequency === "weekly" || !moved) return (day) => shiftDay(day, moved);
  const months =
    (Number(newDay.slice(0, 4)) - Number(date.slice(0, 4))) * 12 +
    Number(newDay.slice(5, 7)) -
    Number(date.slice(5, 7));
  return (day) => {
    const first = monthStart(day, months);
    const weekday = shiftWeekday(weekdayOf(day), moved);
    // A day can be the fourth and the last one; either may lead on.
    const found = ordinals
      .filter((nth) => matchesOrdinal(nth, day))
      .map((nth) =>
        nthWeekday(first, weekday, shiftOrdinal(nth, date, newDay)),
      );
    return found.find((next) => next !== null) ?? null;
  };
}

/** A monthly occurrence moves by less than this more or fewer days than others. */
const maxDeviation = 60;
/** A fifth Sunday every 52 months is rare, but recurs within this. */
const searchedYears = 60;
const lastDay = "9999-12-31";

/** Shifts a day, but not beyond the last one with a four-digit year. */
function shiftWithinCalendar(day: string, days: number) {
  const shifted = shiftDay(day, days);
  return shifted.startsWith("+") ? lastDay : shifted;
}

/** The new days of the occurrences between two days; some may have none. */
const movedDays = (
  rule: RecurrenceFields,
  moveSlot: MoveSlot,
  from: string,
  through: string,
) =>
  new Recurrence(rule)
    .expand(from, through)
    .map(({ date }) => moveSlot(date))
    .filter((day) => day !== null)
    .sort();

/** The first occurrence with a new day. Searches yearly, as most are close. */
function firstMovable(rule: RecurrenceFields, moveSlot: MoveSlot) {
  const recurrence = new Recurrence(rule);
  for (let year = 0; year < searchedYears; year++) {
    const from = shiftWithinCalendar(rule.startDate, year * 366);
    const found = recurrence
      .expand(from, shiftWithinCalendar(from, 365))
      .find(({ date }) => moveSlot(date) !== null);
    if (found) return found.date;
  }
  return undefined;
}

/**
 * The start after a move. Monthly occurrences move by different numbers of
 * days, so the start follows the first one. Otherwise it could be cut off, or
 * the interval could count from another month.
 */
function movedStart(old: RecurrenceFields, moveSlot: MoveSlot, moved: number) {
  const shifted = shiftDay(old.startDate, moved);
  if (old.frequency === "weekly" || !moved) return shifted;
  const first = firstMovable(old, moveSlot);
  if (!first) return shifted;
  const through = shiftWithinCalendar(first, maxDeviation);
  return movedDays(old, moveSlot, first, through)[0] ?? shifted;
}

/**
 * The end after a move: as many occurrences lie before it as until now. Only
 * those close to the end can cross it, so a distant end costs nothing.
 */
function movedUntil(
  old: RecurrenceFields & { until: string },
  moveSlot: MoveSlot,
  moved: number,
) {
  const { until } = old;
  const shifted = shiftWithinCalendar(until, moved);
  if (old.frequency === "weekly" || !moved) return shifted;
  const near = shiftDay(until, -maxDeviation);
  const last = movedDays(old, moveSlot, near, until).at(-1);
  const [next] = movedDays(
    { ...old, until: undefined },
    moveSlot,
    shiftWithinCalendar(until, 1),
    shiftWithinCalendar(until, maxDeviation),
  );
  const early = next && next <= shifted ? shiftDay(next, -1) : shifted;
  return last && last > early ? last : early;
}

/**
 * The first day after a series that was split, once the occurrence on `date`
 * moved to `newDay`. Days of a month can change their order in a move, so the
 * cutoff follows the occurrences before it. It never drops one of them.
 */
export function movedCutoff(
  rule: RecurrenceFields,
  endsBefore: string,
  date: string,
  newDay: string,
) {
  const segment = {
    ...rule,
    count: undefined,
    until: shiftDay(endsBefore, -1),
  };
  const last = movedUntil(
    segment,
    slotMover(rule, date, newDay),
    dayDifference(date, newDay),
  );
  return shiftDay(last, 1);
}

type RuleChange = {
  /** The date of the occurrence the person edited. */
  date: string;
  /** The new schedule of that occurrence. */
  next: { startsAt: Date; endsAt: Date };
  scope: "all" | "following";
  /** A rule the person set explicitly; it replaces the derived one. */
  explicit?: RecurrenceFields;
};

/**
 * Derives the rule after one occurrence moved: weekdays, ordinals, start,
 * end and remaining count follow the move; time and duration follow the
 * new schedule.
 */
export function changedRule(
  old: RecurrenceFields,
  { date, next, scope, explicit }: RuleChange,
) {
  if (explicit) return new Recurrence(explicit).fields;
  const newDay = parishDay(next.startsAt);
  const moved = dayDifference(date, newDay);
  const moveSlot = slotMover(old, date, newDay);
  const elapsed =
    scope === "following" && old.count !== undefined
      ? new Recurrence(old).expand(old.startDate, shiftDay(date, -1)).length
      : 0;
  return new Recurrence({
    ...old,
    startDate: movedStart(
      scope === "following" ? { ...old, startDate: date } : old,
      moveSlot,
      moved,
    ),
    weekdays: old.weekdays.map((day) => shiftWeekday(day, moved)),
    ordinals: old.ordinals && shiftOrdinals(old.ordinals, date, newDay),
    localTime: berlinWallTime(next.startsAt),
    durationMinutes: (+next.endsAt - +next.startsAt) / minutes(1),
    until:
      old.until && movedUntil({ ...old, until: old.until }, moveSlot, moved),
    count: old.count === undefined ? undefined : old.count - elapsed,
  }).fields;
}
