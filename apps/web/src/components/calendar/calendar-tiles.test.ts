import { describe, expect, it } from "vitest";
import type { Appointment, EventItem } from "../../types";
import {
  buildTiles,
  movedSchedule,
  shiftAnchor,
  tilesForDay,
  type Tile,
} from "./calendar-tiles";

const appointment = (id: string, startsAt: string, endsAt: string) =>
  ({
    id,
    title: "Termin " + id,
    venueId: "v1",
    startsAt,
    endsAt,
    canEdit: true,
    seriesId: null,
  }) as unknown as Appointment;
const event = (id: string, eventGroupId: string, startsAt: string) =>
  ({
    id,
    eventGroupId,
    canEdit: true,
    canSeriesEdit: false,
    appointment: appointment(id, startsAt, startsAt),
  }) as unknown as EventItem;

describe("calendar tiles", () => {
  it("filters by group, hides appointments on request and sorts by start", () => {
    const events = [
      event("e2", "g1", "2027-02-14T09:00:00Z"),
      event("e3", "g2", "2027-02-14T08:00:00Z"),
    ];
    const singles = [
      appointment("a1", "2027-02-14T07:00:00Z", "2027-02-14T08:00:00Z"),
    ];
    const view = { filter: "", visibleGroups: ["g1"], showAppointments: true };
    expect(buildTiles(events, singles, view).map(({ id }) => id)).toEqual([
      "a1",
      "e2",
    ]);
    expect(
      buildTiles(events, singles, {
        ...view,
        filter: "g2",
        showAppointments: false,
      }).map(({ id }) => id),
    ).toEqual(["e3"]);
  });

  it("assigns tiles to every Berlin day they overlap", () => {
    const tile: Tile = {
      id: "a",
      appointment: appointment(
        "a",
        "2027-02-14T23:30:00Z",
        "2027-02-15T00:30:00Z",
      ),
      canEdit: true,
    };
    expect(tilesForDay([tile], "2027-02-14")).toEqual([]);
    expect(tilesForDay([tile], "2027-02-15")).toEqual([tile]);
  });

  it("keeps the local time when moving across daylight saving time", () => {
    const tile: Tile = {
      id: "a",
      appointment: appointment(
        "a",
        "2027-03-27T09:00:00Z",
        "2027-03-27T10:00:00Z",
      ),
      canEdit: true,
    };
    expect(movedSchedule(tile, "2027-03-29")).toEqual({
      title: "Termin a",
      venueId: "v1",
      startsAt: "2027-03-29T08:00:00.000Z",
      endsAt: "2027-03-29T09:00:00.000Z",
    });
    const night: Tile = {
      id: "n",
      appointment: appointment(
        "n",
        "2027-03-27T01:30:00Z",
        "2027-03-27T02:00:00Z",
      ),
      canEdit: true,
    };
    expect(movedSchedule(night, "2027-03-28")).toBeNull();
  });

  it("steps weeks and months", () => {
    expect(shiftAnchor("2027-02-14", false, 1)).toBe("2027-02-21");
    expect(shiftAnchor("2027-01-31", true, 1)).toBe("2027-02-01");
    expect(shiftAnchor("2027-01-15", true, -1)).toBe("2026-12-01");
  });
});
