import { days, minutes, parishDay } from "@gemeinde/foundation";
import {
  berlinWallTime,
  Recurrence,
  type RecurrenceFields,
} from "./recurrence.js";
import type { EventSchedule } from "./schedule.js";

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

/** Moves the monthly ordinal that matched the old date to the new date. */
function shiftOrdinals(
  ordinals: readonly number[],
  date: string,
  newDay: string,
) {
  const matches = (value: number) =>
    date !== newDay &&
    (value === ordinal(date) || (value === -1 && isLastWeek(date)));
  const moved = (value: number) =>
    value === -1 && isLastWeek(newDay) ? -1 : ordinal(newDay);
  return [
    ...new Set(
      ordinals.map((value) => (matches(value) ? moved(value) : value)),
    ),
  ];
}

export type RuleChange = {
  /** The date of the occurrence the person edited. */
  date: string;
  /** The new schedule of that occurrence. */
  next: EventSchedule;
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
  const elapsed =
    scope === "following" && old.count !== undefined
      ? new Recurrence(old).expand(old.startDate, shiftDay(date, -1)).length
      : 0;
  return new Recurrence({
    ...old,
    startDate: scope === "following" ? newDay : shiftDay(old.startDate, moved),
    weekdays: old.weekdays.map((day) => shiftWeekday(day, moved)),
    ordinals: old.ordinals && shiftOrdinals(old.ordinals, date, newDay),
    localTime: berlinWallTime(next.startsAt),
    durationMinutes: (+next.endsAt - +next.startsAt) / minutes(1),
    until: old.until && shiftDay(old.until, moved),
    count: old.count === undefined ? undefined : old.count - elapsed,
  }).fields;
}
