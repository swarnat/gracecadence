import { assertPeriod } from "@gemeinde/foundation";

/** The longest period that one calendar view may cover. */
const calendarMaxDays = 93;
const calendarPeriodMessage = `Wähle einen Zeitraum von höchstens ${calendarMaxDays} Tagen.`;

export function calendarPeriod(query: { from: string; to: string }) {
  const from = new Date(query.from);
  const to = new Date(query.to);
  assertPeriod(from, to, {
    maxDays: calendarMaxDays,
    message: calendarPeriodMessage,
    tooLong: calendarPeriodMessage,
  });
  return { from, to };
}
