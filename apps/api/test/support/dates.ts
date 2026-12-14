import { requireFixture } from "../../../../tests/fixture";
import {
  addDays,
  berlinDay,
  dayIndex,
  fromBerlin,
} from "../../../web/src/date";

/**
 * Dates relative to the start of the test file, in the parish time zone.
 *
 * The API compares against the real server clock, so fixtures lie in the
 * future. Appointments start at a fixed wall-clock time several days ahead.
 * They therefore never cross midnight and keep their local time across a
 * daylight saving change, whatever the time of the test run.
 */
export const today = berlinDay();

/** The calendar day `offset` days after today as YYYY-MM-DD. */
export function dayAfter(offset: number) {
  return addDays(today, offset);
}

/** The instant of a Berlin wall-clock time `offset` days after today. */
export function berlinAt(offset: number, time = "10:00") {
  return new Date(requireFixture(fromBerlin(dayAfter(offset) + "T" + time)));
}

/** Days from today to the Sunday that lies 7 to 13 days ahead. */
export function sundayInSecondWeek() {
  return 13 - dayIndex(today);
}

/** ISO start and end of a one-hour appointment three days ahead. */
export const futureStart = berlinAt(3, "10:00").toISOString();
export const futureEnd = berlinAt(3, "11:00").toISOString();
