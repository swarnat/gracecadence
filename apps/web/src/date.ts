const zone = "Europe/Berlin";
/** Display language; i18n.ts keeps it in sync with the vue-i18n locale. */
let displayLocale = "de";
export function setDateLocale(locale: string) {
  displayLocale = locale;
}
/** ISO calendar days (YYYY-MM-DD) independent of the display language. */
const dates = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const formats = {
  time: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  date: { dateStyle: "medium" },
  today: { dateStyle: "full" },
  month: { month: "long", year: "numeric" },
  range: { day: "numeric", month: "long", year: "numeric" },
  weekday: { weekday: "short", day: "numeric", month: "numeric" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;
type Format = keyof typeof formats;

const cache = new Map<string, Intl.DateTimeFormat>();
const numbers = new Map<string, Intl.NumberFormat>();
/** One cached formatter per display language and format, always in the parish time zone. */
function formatter(format: Format) {
  const locale = displayLocale;
  const key = locale + ":" + format;
  let cached = cache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(locale, {
      ...formats[format],
      timeZone: zone,
    });
    cache.set(key, cached);
  }
  return cached;
}

/** Number in the display language, for example "1.234,5". */
export function formatNumber(value: number) {
  const locale = displayLocale;
  let cached = numbers.get(locale);
  if (!cached) {
    cached = new Intl.NumberFormat(locale, { maximumSignificantDigits: 16 });
    numbers.set(locale, cached);
  }
  return cached.format(value);
}

/** Amount in euros, for example "1.234,50 €". */
export const formatMoney = (value: number) =>
  new Intl.NumberFormat(displayLocale, {
    style: "currency",
    currency: "EUR",
  }).format(value);

export const berlinDay = (value: Date | string = new Date()) =>
  dates.format(new Date(value));
export const berlinTime = (value: Date | string) =>
  formatter("time").format(new Date(value));
export const berlinInput = (value: Date | string) =>
  berlinDay(value) + "T" + berlinTime(value);
export const dateTime = (value: string) =>
  formatter("dateTime").format(new Date(value));
/** Noon UTC lies on the same calendar day in Europe/Berlin all year. */
export const noon = (day: string) => new Date(day + "T12:00:00Z");
/**
 * From start to end such as "Sonntag, 14. Februar 2027, 10:00 – 11:30"; the
 * end names its day only if it is another one.
 */
export function formatPeriod(startsAt: string, endsAt: string) {
  const start = formatToday(new Date(startsAt)) + ", " + berlinTime(startsAt);
  const end =
    berlinDay(startsAt) === berlinDay(endsAt)
      ? berlinTime(endsAt)
      : formatToday(new Date(endsAt)) + ", " + berlinTime(endsAt);
  return start + " – " + end;
}
/** Calendar day such as "14.02.2027" for a date-only value. */
export const formatDay = (day: string) => formatter("date").format(noon(day));
/** Month heading such as "Februar 2027". */
export const formatMonth = (day: string) =>
  formatter("month").format(noon(day));
/** Range of calendar days such as "8.–14. Februar 2027". */
export const formatDayRange = (first: string, last: string) =>
  formatter("range").formatRange(noon(first), noon(last));
/** Short weekday with day and month such as "Mo., 8.2.". */
export const formatWeekday = (day: string) =>
  formatter("weekday").format(noon(day));
/** Long form of a day such as "Sonntag, 14. Februar 2027"; defaults to today. */
export const formatToday = (value: Date = new Date()) =>
  formatter("today").format(value);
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
