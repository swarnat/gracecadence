import { berlinInstant, hours, shiftDay } from "@gemeinde/foundation";

/** A calendar month of the parish with its bounds as instants and days. */
export type Month = {
  name: string;
  from: Date;
  /** Start of the next month; not part of this one. */
  until: Date;
  firstDay: string;
  lastDay: string;
};

/** The month `count` months later, or earlier for a negative count. */
export function shiftMonth(name: string, count: number) {
  const date = new Date(name + "-01T00:00:00.000Z");
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 7);
}

/** The names of the months from the first to the last, both included. */
export function monthsBetween(first: string, last: string) {
  const names: string[] = [];
  for (let name = first; name <= last; name = shiftMonth(name, 1))
    names.push(name);
  return names;
}

export function monthOf(name: string): Month {
  const firstDay = name + "-01";
  const nextDay = shiftMonth(name, 1) + "-01";
  return {
    name,
    from: berlinInstant(firstDay, "00:00"),
    until: berlinInstant(nextDay, "00:00"),
    firstDay,
    lastDay: shiftDay(nextDay, -1),
  };
}

const hour = hours(1);
/** How many hours of a period lie in the month. */
export const hoursWithin = (
  { from, until }: Month,
  { startsAt, endsAt }: { startsAt: Date; endsAt: Date },
) => Math.max(0, Math.min(+until, +endsAt) - Math.max(+from, +startsAt)) / hour;
