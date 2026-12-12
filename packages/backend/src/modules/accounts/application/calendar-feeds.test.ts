import { describe, expect, it } from "vitest";
import { calendarFeedStart, canReadCalendar } from "./calendar-feeds.js";

describe("calendar feeds", () => {
  it("needs calendar.read for the event group", () => {
    const target = { eventGroupId: "group-1", campusId: "campus-1" };
    const principal = (groupId: string) => ({
      simulation: false,
      allows: (_permission: string, at?: typeof target) =>
        at?.eventGroupId === groupId,
    });
    expect(canReadCalendar(principal("group-1"), target)).toBe(true);
    expect(canReadCalendar(principal("group-2"), target)).toBe(false);
  });

  it("keeps appointments of the last 30 days", () => {
    expect(calendarFeedStart(new Date("2026-03-31T12:00:00Z"))).toEqual(
      new Date("2026-03-01T12:00:00Z"),
    );
  });
});
