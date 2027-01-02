import { describe, expect, it } from "vitest";
import type { Appointment, CalendarMeeting, EventItem } from "../../types";
import {
  buildTiles,
  movedTimes,
  shiftAnchor,
  tileGroup,
  tilePlace,
  tilesForDay,
  tileSeries,
  type CalendarView,
  type Tile,
} from "./calendar-tiles";

const appointment = (id: string, startsAt: string, endsAt: string) =>
  ({
    id,
    title: "Termin " + id,
    venueId: "v1",
    venue: { campusId: "north" },
    startsAt,
    endsAt,
    canEdit: true,
    seriesId: null,
  }) as unknown as Appointment;
const event = (id: string, eventGroupId: string, startsAt: string) =>
  ({
    id,
    eventGroupId,
    eventGroup: { campusId: "north" },
    canEdit: true,
    canSeriesEdit: false,
    appointment: appointment(id, startsAt, startsAt),
  }) as unknown as EventItem;

const everything = {
  filter: "",
  campusId: "",
  visibleGroups: [],
  showAppointments: true,
  showOwnMeetings: true,
  showOtherMeetings: true,
};

describe("calendar tiles", () => {
  it("shows meetings of own and other groups on request", () => {
    const meeting = (id: string, isMember: boolean) =>
      ({
        id,
        title: "Hauskreis",
        location: "",
        startsAt: "2027-02-14T18:00:00Z",
        endsAt: "2027-02-14T20:00:00Z",
        group: { id: "g", name: "Hauskreis Nord" },
        rule: { frequency: "weekly" },
        detached: false,
        isMember,
        canEdit: false,
      }) as unknown as CalendarMeeting;
    const entries = {
      events: [],
      appointments: [],
      meetings: [meeting("own", true), meeting("other", false)],
    };
    const shown = (view: Partial<typeof everything>) =>
      buildTiles(entries, { ...everything, ...view });
    expect(shown({}).map(({ id }) => id)).toEqual(["own", "other"]);
    const own = shown({ showOtherMeetings: false });
    expect(own.map(({ id }) => id)).toEqual(["own"]);
    expect(shown({ showOwnMeetings: false }).map(({ id }) => id)).toEqual([
      "other",
    ]);
    // A chosen event group leaves out everything outside of it.
    expect(shown({ filter: "g1" })).toEqual([]);
    expect(own.map(tileGroup)).toEqual(["Hauskreis Nord"]);
    expect(own.map(tilePlace)).toEqual([""]);
    expect(own.map(tileSeries)).toEqual(["series.label"]);
  });

  it("filters by group, hides appointments on request and sorts by start", () => {
    const events = [
      event("e2", "g1", "2027-02-14T09:00:00Z"),
      event("e3", "g2", "2027-02-14T08:00:00Z"),
    ];
    const singles = [
      appointment("a1", "2027-02-14T07:00:00Z", "2027-02-14T08:00:00Z"),
    ];
    const view = { ...everything, visibleGroups: ["g1"] };
    expect(
      buildTiles({ events, appointments: singles, meetings: [] }, view).map(
        ({ id }) => id,
      ),
    ).toEqual(["a1", "e2"]);
    expect(
      buildTiles(
        { events, appointments: singles, meetings: [] },
        {
          ...view,
          filter: "g2",
          showAppointments: false,
        },
      ).map(({ id }) => id),
    ).toEqual(["e3"]);
  });

  it("narrows the calendar to one campus", () => {
    const entries = {
      events: [
        event("e1", "g1", "2027-02-14T09:00:00Z"),
        {
          ...event("e2", "g1", "2027-02-14T10:00:00Z"),
          eventGroup: { campusId: "south" },
        } as unknown as EventItem,
      ],
      appointments: [
        {
          ...appointment("a1", "2027-02-14T11:00:00Z", "2027-02-14T12:00:00Z"),
          venue: { campusId: "south" },
        } as unknown as Appointment,
      ],
      meetings: [],
    };
    const ids = (chosen: Partial<CalendarView>) =>
      buildTiles(entries, {
        ...everything,
        visibleGroups: ["g1"],
        ...chosen,
      }).map(({ id }) => id);
    expect(ids({ campusId: "north" })).toEqual(["e1"]);
    expect(ids({ campusId: "south" })).toEqual(["e2", "a1"]);
    // Hidden entries stay hidden.
    expect(ids({ campusId: "south", visibleGroups: [] })).toEqual(["a1"]);
    // An event group belongs to one campus, so it is enough on its own.
    expect(ids({ campusId: "north", filter: "g1" })).toHaveLength(3);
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
    expect(movedTimes(tile, "2027-03-29")).toEqual({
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
    expect(movedTimes(night, "2027-03-28")).toBeNull();
  });

  it("steps weeks and months", () => {
    expect(shiftAnchor("2027-02-14", false, 1)).toBe("2027-02-21");
    expect(shiftAnchor("2027-01-31", true, 1)).toBe("2027-02-01");
    expect(shiftAnchor("2027-01-15", true, -1)).toBe("2026-12-01");
  });
});
