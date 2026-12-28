import {
  parishDay,
  Recurrence,
  seriesHorizon,
  shiftDay,
  type RecurrenceFields,
} from "@gemeinde/foundation";

export type MeetingSeries = {
  title: string;
  location: string;
  rule: RecurrenceFields;
};
type MeetingData = {
  title: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
};
/** A meeting in the slot `date` of its series. */
export type SeriesMeeting = MeetingData & {
  id: string;
  /** Null once the meeting gave its slot away. */
  date: string | null;
  /** Changed or removed on its own; the series leaves it alone. */
  detached: boolean;
  archived: boolean;
};
export type PlannedMeeting = MeetingData & { date: string };

/** The meetings of a series that start between now and the horizon. */
export function upcomingMeetings(
  { title, location, rule }: MeetingSeries,
  now: Date,
): PlannedMeeting[] {
  return new Recurrence(rule)
    .expand(parishDay(now), seriesHorizon(now))
    .filter(({ startsAt }) => startsAt > now)
    .map((entry) => ({ ...entry, title, location }));
}

const differs = (a: SeriesMeeting, b: SeriesMeeting) =>
  a.date !== b.date ||
  a.archived !== b.archived ||
  a.title !== b.title ||
  a.location !== b.location ||
  +a.startsAt !== +b.startsAt ||
  +a.endsAt !== +b.endsAt;

/**
 * Compares the meetings of a series with its rule. Meetings that have started
 * stay as they are. `movedDays` shifts the slots, so that a removed week stays
 * removed when the series moves to another weekday. The changes come in an
 * order in which each one finds its new slot free.
 */
export function planSeries(
  series: MeetingSeries,
  meetings: readonly SeriesMeeting[],
  now: Date,
  movedDays = 0,
) {
  const placed = meetings.filter(
    (meeting): meeting is SeriesMeeting & { date: string } =>
      meeting.date !== null,
  );
  const open = placed.filter(({ startsAt }) => startsAt > now);
  const slots = new Set(
    placed.filter(({ startsAt }) => startsAt <= now).map(({ date }) => date),
  );
  const plan = new Map(
    upcomingMeetings(series, now).map((entry) => [entry.date, entry]),
  );
  for (const date of slots) plan.delete(date);
  open.sort((a, b) =>
    movedDays > 0 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date),
  );
  const changed: SeriesMeeting[] = [];
  for (const meeting of open) {
    const slot = shiftDay(meeting.date, movedDays);
    const date = slots.has(slot) ? null : slot;
    const planned = plan.get(slot);
    plan.delete(slot);
    const follow = planned
      ? { ...planned, archived: false }
      : { archived: true };
    const next = { ...meeting, ...(meeting.detached ? {} : follow), date };
    if (differs(meeting, next)) changed.push(next);
  }
  return { changed, added: [...plan.values()] };
}
