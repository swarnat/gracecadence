import { days, type Principal } from "@gemeinde/foundation";

type CalendarTarget = { eventGroupId: string; campusId: string };

/** How far back a subscribed calendar still lists past appointments. */
const feedHistory = days(30);

/** Calendars of an event group need calendar.read for that group. */
export function canReadCalendar(
  principal: Principal<"calendar.read", CalendarTarget>,
  target: CalendarTarget,
) {
  return principal.allows("calendar.read", target);
}

/** The earliest end of an appointment that a feed still contains. */
export function calendarFeedStart(now: Date) {
  return new Date(+now - feedHistory);
}
