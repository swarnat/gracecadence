import { UseCaseError } from "@gemeinde/foundation";

export type RecurrenceFields = {
  frequency: "weekly" | "monthly";
  interval: number;
  weekdays: readonly number[];
  ordinals?: readonly number[];
  startDate: string;
  localTime: string;
  durationMinutes: number;
  until?: string;
  count?: number;
};

type Exception = "skipped" | "detached";
type Occurrence = { date: string; startsAt: Date; endsAt: Date };
const berlin = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  dateStyle: "short",
});
const timeInBerlin = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dayLength = 86400000;
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const midnight = (date: string) => new Date(date + "T00:00:00Z");
const validDay = (day: string) => {
  const date = midnight(day);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(+date) &&
    isoDate(date) === day
  );
};
const integerIn = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;
const distinct = (numbers: readonly number[]) =>
  new Set(numbers).size === numbers.length;
const weekday = (date: Date) => date.getUTCDay() || 7;
const monthNumber = (date: Date) =>
  date.getUTCFullYear() * 12 + date.getUTCMonth();
const dayInMonth = (date: Date) => Math.ceil(date.getUTCDate() / 7);
const lastWeek = (date: Date) =>
  new Date(+date + 7 * dayLength).getUTCMonth() !== date.getUTCMonth();

export const berlinDate = (date: Date) => berlin.format(date);
export const berlinWallTime = (date: Date) => timeInBerlin.format(date);

function berlinInstant(day: string, time: string) {
  const wall = Date.parse(day + "T" + time + ":00Z");
  const winter = new Date(wall - 3600000);
  const summer = new Date(wall - 7200000);
  // In the autumn fold prefer the later instant, like the calendar editor.
  // In the spring gap the winter offset advances the time by the skipped hour.
  if (berlinWallTime(winter) === time) return winter;
  return berlinWallTime(summer) === time ? summer : winter;
}

export class Recurrence {
  readonly fields: RecurrenceFields;

  constructor(fields: RecurrenceFields) {
    const {
      frequency,
      interval,
      weekdays,
      ordinals,
      startDate,
      localTime,
      durationMinutes,
      until,
      count,
    } = fields;
    if (
      !validDay(startDate) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime) ||
      !integerIn(durationMinutes, 1, 10080) ||
      !integerIn(interval, 1, 52) ||
      !weekdays.length ||
      !distinct(weekdays) ||
      weekdays.some((day) => !integerIn(day, 1, 7)) ||
      (frequency === "weekly" && ordinals !== undefined) ||
      (frequency === "monthly" &&
        (!ordinals?.length ||
          !distinct(ordinals) ||
          ordinals.some((n) => n !== -1 && !integerIn(n, 1, 5)))) ||
      (until !== undefined &&
        (!validDay(until) || until < startDate || count !== undefined)) ||
      (count !== undefined && !integerIn(count, 1, 1000))
    )
      throw new UseCaseError("invalid", "Die Wiederholungsregel ist ungültig.");
    this.fields = {
      ...fields,
      weekdays: [...weekdays],
      ...(ordinals && { ordinals: [...ordinals] }),
    };
  }

  private matches(date: Date, origin: Date, monday: number) {
    const { frequency, interval, weekdays, ordinals } = this.fields;
    if (!weekdays.includes(weekday(date))) return false;
    if (frequency === "weekly")
      return Math.floor((+date - monday) / (7 * dayLength)) % interval === 0;
    return (
      (monthNumber(date) - monthNumber(origin)) % interval === 0 &&
      (ordinals?.includes(dayInMonth(date)) ||
        (ordinals?.includes(-1) && lastWeek(date)))
    );
  }

  expand(
    from: string,
    through: string,
    exceptions: ReadonlyMap<string, Exception> = new Map(),
  ): Occurrence[] {
    const { startDate, until, count, localTime, durationMinutes } = this.fields;
    if (!validDay(from) || !validDay(through))
      throw new UseCaseError(
        "invalid",
        "Der Zeitraum der Wiederholung ist ungültig.",
      );
    const origin = midnight(startDate);
    const monday = +origin - (weekday(origin) - 1) * dayLength;
    const first = count !== undefined || from < startDate ? startDate : from;
    const end = until && until < through ? until : through;
    const results: Occurrence[] = [];
    let matched = 0;
    for (
      let ts = +midnight(first), last = +midnight(end);
      ts <= last;
      ts += dayLength
    ) {
      const date = new Date(ts);
      if (!this.matches(date, origin, monday)) continue;
      if (count !== undefined && ++matched > count) break;
      const day = isoDate(date);
      if (day < from || exceptions.has(day)) continue;
      const startsAt = berlinInstant(day, localTime);
      results.push({
        date: day,
        startsAt,
        endsAt: new Date(+startsAt + durationMinutes * 60000),
      });
    }
    return results;
  }
}
