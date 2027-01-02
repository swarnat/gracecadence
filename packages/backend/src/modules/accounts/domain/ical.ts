type CalendarEntry = {
  id: string;
  title: string;
  location: string;
  description?: string;
  startsAt: Date;
  endsAt: Date;
  revision: number;
  /** Programs cross the appointment out instead of losing it. */
  canceled?: boolean;
};
const date = (value: Date) =>
  value.toISOString().replaceAll(/[-:]|\.\d{3}/g, "");
const escape = (text: string) =>
  text
    .replaceAll("\\", "\\\\")
    .replaceAll(/\r\n|\n|\r/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
const encoder = new TextEncoder();
function fold(value: string) {
  let length = 0;
  let content = "";
  for (const char of value) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      content += "\r\n ";
      length = 1;
    }
    content += char;
    length += bytes;
  }
  return content;
}
export function renderCalendar(entries: CalendarEntry[], generated: Date) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    "PRODID:-//Gemeindeplanung//Kalender//DE",
    ...entries.flatMap((entry) => [
      "BEGIN:VEVENT",
      `UID:${entry.id}@gemeindeplanung`,
      `SEQUENCE:${entry.revision}`,
      `DTSTAMP:${date(generated)}`,
      `DTSTART:${date(entry.startsAt)}`,
      `DTEND:${date(entry.endsAt)}`,
      `SUMMARY:${escape(entry.title)}`,
      ...(entry.canceled ? ["STATUS:CANCELLED"] : []),
      `LOCATION:${escape(entry.location)}`,
      ...(entry.description
        ? [`DESCRIPTION:${escape(entry.description)}`]
        : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
