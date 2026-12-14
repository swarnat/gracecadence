import {
  addDays,
  berlinDay,
  berlinInput,
  berlinMidnight,
  fromBerlin,
  noon,
} from "../../date";
import type { Appointment, EventItem, ScheduleInput } from "../../types";

/** One entry in the calendar: an event or a single appointment. */
export type Tile = {
  id: string;
  appointment: Appointment | EventItem["appointment"];
  event?: EventItem;
  canEdit: boolean;
};

const dayMs = 86400000;

export function buildTiles(
  events: EventItem[],
  appointments: Appointment[],
  view: { filter: string; visibleGroups: string[]; showAppointments: boolean },
): Tile[] {
  return [
    ...events
      .filter((event) =>
        view.filter
          ? event.eventGroupId === view.filter
          : view.visibleGroups.includes(event.eventGroupId),
      )
      .map((event) => ({
        id: event.id,
        appointment: event.appointment,
        event,
        canEdit: event.appointment.seriesId
          ? event.canSeriesEdit
          : event.canEdit,
      })),
    ...(view.showAppointments ? appointments : []).map((appointment) => ({
      id: appointment.id,
      appointment,
      canEdit: appointment.canEdit,
    })),
  ].sort((left, right) =>
    left.appointment.startsAt.localeCompare(right.appointment.startsAt),
  );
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
 * Schedule of a tile dropped on another day, keeping its local times.
 * Returns null when a moved time does not exist in Europe/Berlin.
 */
export function movedSchedule(tile: Tile, day: string): ScheduleInput | null {
  const from = berlinDay(tile.appointment.startsAt);
  const shift = Math.round((+noon(day) - +noon(from)) / dayMs);
  const moved = (instant: string) =>
    fromBerlin(
      addDays(berlinDay(instant), shift) + berlinInput(instant).slice(10),
    );
  const startsAt = moved(tile.appointment.startsAt);
  const endsAt = moved(tile.appointment.endsAt);
  if (!startsAt || !endsAt) return null;
  return {
    title: tile.appointment.title,
    venueId: tile.appointment.venueId,
    startsAt,
    endsAt,
  };
}

/** Anchor day one week or month before or after the current one. */
export function shiftAnchor(anchor: string, month: boolean, direction: number) {
  if (!month) return addDays(anchor, 7 * direction);
  const date = noon(anchor.slice(0, 7) + "-01");
  date.setUTCMonth(date.getUTCMonth() + direction);
  return date.toISOString().slice(0, 10);
}
