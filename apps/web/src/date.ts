const zone = "Europe/Berlin";
const dates = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const times = new Intl.DateTimeFormat("de-DE", {
  timeZone: zone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const display = new Intl.DateTimeFormat("de-DE", {
  timeZone: zone,
  dateStyle: "medium",
  timeStyle: "short",
});

export const berlinDay = (value: Date | string = new Date()) =>
  dates.format(new Date(value));
export const berlinTime = (value: Date | string) =>
  times.format(new Date(value));
export const berlinInput = (value: Date | string) =>
  berlinDay(value) + "T" + berlinTime(value);
export const dateTime = (value: string) => display.format(new Date(value));
export const noon = (day: string) => new Date(day + "T12:00:00Z");
export const dayIndex = (day: string) => (noon(day).getUTCDay() + 6) % 7;
export function addDays(day: string, days: number) {
  const value = noon(day);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function fromBerlin(value: string) {
  const wall = Date.parse(value + ":00Z");
  if (!Number.isFinite(wall)) return null;
  for (const offset of [1, 2]) {
    const time = new Date(wall - offset * 3600000);
    if (berlinInput(time) === value) return time.toISOString();
  }
  return null;
}

export function berlinMidnight(day: string) {
  const instant = fromBerlin(day + "T00:00");
  if (!instant) throw new RangeError("Ungültiges Kalenderdatum: " + day);
  return instant;
}

export function calendarRange(anchor: string, month: boolean) {
  const start = month ? anchor.slice(0, 7) + "-01" : anchor;
  const first = addDays(start, -dayIndex(start));
  let days = 7;
  if (month) {
    const next = noon(start);
    next.setUTCMonth(next.getUTCMonth() + 1);
    days = Math.ceil((+next - +noon(first)) / 604800000) * 7;
  }
  return {
    first,
    last: addDays(first, days - 1),
    days: Array.from({ length: days }, (_, index) => addDays(first, index)),
    from: berlinMidnight(first),
    to: berlinMidnight(addDays(first, days)),
  };
}
