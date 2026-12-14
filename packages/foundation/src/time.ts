import { errorMessages, UseCaseError } from "./errors.js";

export const second = 1_000;
export const minute = 60 * second;
export const hour = 60 * minute;
export const day = 24 * hour;

export const minutes = (count: number) => count * minute;
export const hours = (count: number) => count * hour;
export const days = (count: number) => count * day;

/** The time zone of the parish. Calendar days and mail texts use it. */
export const parishTimeZone = "Europe/Berlin";

/** Source of the current time. Inject it where tests need a fixed time. */
export type Clock = { now(): Date };
export const systemClock: Clock = { now: () => new Date() };

/**
 * Raises `invalid` unless the end lies after the start. Invalid dates count
 * as a wrong order, so callers need no separate check for them.
 */
export function assertPeriod(
  start: Date,
  end: Date,
  options: { maxDays?: number; message?: string; tooLong?: string } = {},
) {
  if (!(start < end))
    throw UseCaseError.invalid(options.message ?? errorMessages.periodOrder);
  if (
    options.maxDays !== undefined &&
    end.getTime() - start.getTime() > days(options.maxDays)
  )
    throw UseCaseError.invalid(
      options.tooLong ??
        `Der Zeitraum darf höchstens ${options.maxDays} Tage umfassen.`,
    );
}

const parishDays = new Intl.DateTimeFormat("en-CA", {
  timeZone: parishTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar day of an instant in the parish time zone as `YYYY-MM-DD`. */
export function parishDay(instant: Date) {
  return parishDays.format(instant);
}
