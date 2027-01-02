import { inCampus } from "../../campus-filter";
import {
  addDays,
  berlinDay,
  berlinInput,
  berlinMidnight,
  fromBerlin,
  noon,
} from "../../date";
import type { Appointment, CalendarMeeting, EventItem } from "../../types";

type TileBase = { id: string; canEdit: boolean };
/** An event or a single appointment. */
export type ScheduleTile = TileBase & {
  appointment: Appointment | EventItem["appointment"];
  event?: EventItem;
  meeting?: undefined;
};
export type MeetingTile = TileBase & {
  appointment: CalendarMeeting;
  meeting: CalendarMeeting;
  event?: undefined;
};
/** One entry in the calendar. */
export type Tile = ScheduleTile | MeetingTile;

/** What the person chose to see. */
export type CalendarView = {
  /** Event group to show alone; empty for all. */
  filter: string;
  /** Campus to show alone; an event group chosen above goes first. */
  campusId: string;
  visibleGroups: string[];
  showAppointments: boolean;
  /** Meetings of the groups that the person belongs to. */
  showOwnMeetings: boolean;
  showOtherMeetings: boolean;
};

const dayMs = 86400000;

function eventTiles(events: EventItem[], view: CalendarView): Tile[] {
  return events
    .filter((event) =>
      view.filter
        ? event.eventGroupId === view.filter
        : view.visibleGroups.includes(event.eventGroupId) &&
          inCampus(view.campusId, event.eventGroup.campusId),
    )
    .map((event) => ({
      id: event.id,
      appointment: event.appointment,
      event,
      canEdit: event.appointment.seriesId ? event.canSeriesEdit : event.canEdit,
    }));
}

/** The filter picks an event group, and meetings belong to none. */
function meetingTiles(meetings: CalendarMeeting[], view: CalendarView): Tile[] {
  if (view.filter) return [];
  return meetings
    .filter(
      ({ isMember, campusId }) =>
        (isMember ? view.showOwnMeetings : view.showOtherMeetings) &&
        inCampus(view.campusId, campusId),
    )
    .map((meeting) => ({
      id: meeting.id,
      appointment: meeting,
      meeting,
      canEdit: meeting.canEdit,
    }));
}

export function buildTiles(
  entries: {
    events: EventItem[];
    appointments: Appointment[];
    meetings: CalendarMeeting[];
  },
  view: CalendarView,
): Tile[] {
  const campusId = view.filter ? "" : view.campusId;
  const singles = view.showAppointments
    ? entries.appointments.filter(({ venue }) =>
        inCampus(campusId, venue.campusId),
      )
    : [];
  return [
    ...eventTiles(entries.events, view),
    ...singles.map((appointment) => ({
      id: appointment.id,
      appointment,
      canEdit: appointment.canEdit,
    })),
    ...meetingTiles(entries.meetings, view),
  ].sort((left, right) =>
    left.appointment.startsAt.localeCompare(right.appointment.startsAt),
  );
}

export const tilePlace = (tile: Tile) =>
  tile.meeting ? tile.meeting.location : tile.appointment.venue.name;
export const tileGroup = (tile: Tile) =>
  tile.meeting?.group.name ?? tile.event?.eventGroup.name;
/** Message key that marks an entry of a series. */
export function tileSeries(tile: Tile) {
  const inSeries = tile.meeting ? tile.meeting.rule : tile.appointment.seriesId;
  if (!inSeries) return undefined;
  return tile.appointment.detached ? "series.detached" : "series.label";
}

/** Tiles that overlap the Berlin calendar day. */
export function tilesForDay(tiles: Tile[], day: string) {
  const start = berlinMidnight(day);
  const end = berlinMidnight(addDays(day, 1));
  return tiles.filter(
    (tile) =>
      tile.appointment.startsAt < end && tile.appointment.endsAt > start,
  );
}

/**
 * Times of a tile dropped on another day, keeping its local times. Returns
 * null when a moved time does not exist in Europe/Berlin.
 */
export function movedTimes(tile: Tile, day: string) {
  const from = berlinDay(tile.appointment.startsAt);
  const shift = Math.round((+noon(day) - +noon(from)) / dayMs);
  const moved = (instant: string) =>
    fromBerlin(
      addDays(berlinDay(instant), shift) + berlinInput(instant).slice(10),
    );
  const startsAt = moved(tile.appointment.startsAt);
  const endsAt = moved(tile.appointment.endsAt);
  return startsAt && endsAt ? { startsAt, endsAt } : null;
}

/** Anchor day one week or month before or after the current one. */
export function shiftAnchor(anchor: string, month: boolean, direction: number) {
  if (!month) return addDays(anchor, 7 * direction);
  const date = noon(anchor.slice(0, 7) + "-01");
  date.setUTCMonth(date.getUTCMonth() + direction);
  return date.toISOString().slice(0, 10);
}
