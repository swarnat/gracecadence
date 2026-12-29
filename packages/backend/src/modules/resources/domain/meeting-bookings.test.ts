import { describe, expect, it } from "vitest";
import {
  bookingConflicts,
  planMeetingBookings,
  type HeldBooking,
} from "./meeting-bookings.js";

const at = (hour: number, day = 1) => new Date(Date.UTC(2027, 0, day, hour));
const period = (day = 1) => ({ startsAt: at(18, day), endsAt: at(20, day) });
const resources = new Map(
  [
    { id: "hall", mode: "DIRECT" as const, archivedAt: null },
    { id: "bus", mode: "APPROVAL" as const, archivedAt: null },
    { id: "old", mode: "DIRECT" as const, archivedAt: at(1) },
  ].map((resource) => [resource.id, resource]),
);
const slot = (meetingId: string, day = 1, resourceIds?: string[]) => ({
  meetingId,
  ...period(day),
  resourceIds,
});
const held = (
  id: string,
  day = 1,
  extra: Partial<HeldBooking> = {},
): HeldBooking => ({
  id,
  meetingId: "m1",
  resourceId: "hall",
  status: "CONFIRMED",
  ...period(day),
  ...extra,
});
const nothing = { cancel: [], move: [], create: [] };

describe("planMeetingBookings", () => {
  it("confirms what is free and requests the rest", () => {
    const plan = planMeetingBookings(
      [slot("m1", 1, ["hall", "bus", "old"]), slot("m2", 8, ["hall"])],
      [],
      resources,
      [{ resourceId: "hall", startsAt: at(19, 8), endsAt: at(22, 8) }],
    );
    expect(plan).toMatchObject({ cancel: [], move: [] });
    expect(
      plan.create.map(({ meetingId, resourceId, status }) =>
        [meetingId, resourceId, status].join(" "),
      ),
    ).toEqual(["m1 hall CONFIRMED", "m1 bus REQUESTED", "m2 hall REQUESTED"]);
  });

  it("confirms a resource only once for overlapping meetings", () => {
    const { create } = planMeetingBookings(
      [slot("m1", 1, ["hall"]), slot("m2", 1, ["hall"])],
      [],
      resources,
      [],
    );
    expect(create.map(({ status }) => status)).toEqual([
      "CONFIRMED",
      "REQUESTED",
    ]);
  });

  it("leaves bookings alone while the time stays, also declined ones", () => {
    for (const status of ["CONFIRMED", "REQUESTED", "REJECTED"] as const)
      expect(
        planMeetingBookings(
          [slot("m1", 1, ["hall"])],
          [held("b1", 1, { status })],
          resources,
          [],
        ),
      ).toEqual(nothing);
  });

  it("moves bookings of a series onto each other's former days", () => {
    const { cancel, move, create } = planMeetingBookings(
      [slot("m1", 8), slot("m2", 15)],
      [held("b1", 1), held("b2", 8, { meetingId: "m2" })],
      resources,
      [],
    );
    expect([cancel, create]).toEqual([[], []]);
    expect(move).toEqual([
      { id: "b1", status: "CONFIRMED", ...period(8) },
      { id: "b2", status: "CONFIRMED", ...period(15) },
    ]);
  });

  it("asks again when a moved booking needs a new decision", () => {
    const occupied = [{ resourceId: "hall", ...period(2) }];
    const bus = { resourceId: "bus" };
    for (const [booking, foreign, status] of [
      [held("b1"), occupied, "REQUESTED"],
      [held("b1", 1, bus), [], "REQUESTED"],
      [held("b1", 1, { status: "REJECTED" }), [], "CONFIRMED"],
    ] as const)
      expect(
        planMeetingBookings([slot("m1", 2)], [booking], resources, foreign),
      ).toMatchObject({ cancel: ["b1"], move: [], create: [{ status }] });
    // A request that finds a free time needs no approval any more.
    expect(
      planMeetingBookings(
        [slot("m1", 2)],
        [held("b1", 1, { status: "REQUESTED" })],
        resources,
        [],
      ),
    ).toMatchObject({ cancel: [], move: [{ id: "b1", status: "CONFIRMED" }] });
  });

  it("never books an archived resource again", () => {
    for (const status of ["REJECTED", "CONFIRMED"] as const)
      expect(
        planMeetingBookings(
          [slot("m1", 2)],
          [held("b1", 1, { resourceId: "old", status })],
          resources,
          [],
        ),
      ).toEqual({ ...nothing, cancel: ["b1"] });
  });

  it("gives back what a meeting no longer needs", () => {
    expect(
      planMeetingBookings([slot("m1", 1, [])], [held("b1")], resources, []),
    ).toEqual({ ...nothing, cancel: ["b1"] });
  });
});

describe("bookingConflicts", () => {
  it("names the planned times that collide, not adjacent ones", () => {
    expect(
      bookingConflicts(
        ["hall", "bus"],
        [period(1), period(2)],
        [
          { resourceId: "hall", startsAt: at(19), endsAt: at(21) },
          { resourceId: "hall", startsAt: at(20, 2), endsAt: at(21, 2) },
        ],
      ),
    ).toEqual([{ resourceId: "hall", ...period(1) }]);
  });
});
