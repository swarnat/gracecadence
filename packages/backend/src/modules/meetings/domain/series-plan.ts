import {
  berlinWallTime,
  parishDay,
  Recurrence,
  seriesHorizon,
  type MoveSlot,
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

/** How a series changes: its time so far and the way to its new days. */
export type SeriesMove = { localTime: string; moveSlot: MoveSlot };

/**
 * Meetings that still follow a move of the series. One that was changed or
 * removed on its own may have a start that says nothing about its slot.
 */
function isOpen(
  { startsAt, detached, date }: SeriesMeeting & { date: string },
  localTime: string,
  now: Date,
) {
  if (startsAt > now) return true;
  const clock = `${parishDay(now)}T${berlinWallTime(now)}`;
  return detached && `${date}T${localTime}` > clock;
}

/**
 * Compares the meetings of a series with its rule. Meetings that have started
 * stay as they are. The move leads from the old days to the new ones, so that a
 * removed week stays removed when the series moves to another weekday.
 */
export function planSeries(
  series: MeetingSeries,
  meetings: readonly SeriesMeeting[],
  now: Date,
  { localTime, moveSlot }: SeriesMove = {
    localTime: series.rule.localTime,
    moveSlot: (day) => day,
  },
) {
  const placed = meetings.filter(
    (meeting): meeting is SeriesMeeting & { date: string } =>
      meeting.date !== null,
  );
  // Two old days can lead to the same new one. Meetings that were changed or
  // removed on their own come first, so that they keep their slot.
  const open = placed
    .filter((meeting) => isOpen(meeting, localTime, now))
    .sort((a, b) => Number(b.detached) - Number(a.detached));
  const taken = new Set(
    placed.filter((meeting) => !open.includes(meeting)).map(({ date }) => date),
  );
  const plan = new Map(
    upcomingMeetings(series, now).map((entry) => [entry.date, entry]),
  );
  for (const date of taken) plan.delete(date);
  const changed: SeriesMeeting[] = [];
  for (const meeting of open) {
    const slot = moveSlot(meeting.date);
    const date = slot && !taken.has(slot) ? slot : null;
    const planned = date ? plan.get(date) : undefined;
    if (date) {
      taken.add(date);
      plan.delete(date);
    }
    const follow = planned
      ? { ...planned, archived: false }
      : { archived: true };
    const next = { ...meeting, ...(meeting.detached ? {} : follow), date };
    if (differs(meeting, next)) changed.push(next);
  }
  return { changed, added: [...plan.values()] };
}
