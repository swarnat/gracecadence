import { describe, expect, it } from "vitest";
import type { RecurrenceFields } from "./recurrence.js";
import {
  changedRule,
  dayDifference,
  seriesHorizon,
  shiftDay,
} from "./series-rule.js";

const weekly: RecurrenceFields = {
  frequency: "weekly",
  interval: 1,
  weekdays: [7],
  startDate: "2026-03-22",
  localTime: "10:00",
  durationMinutes: 60,
};
const schedule = (startsAt: string, endsAt: string) => ({
  title: "Gottesdienst",
  venueId: "saal",
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
});

describe("series dates", () => {
  it("shifts dates and counts days across month and year ends", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(dayDifference("2026-03-28", "2026-03-30")).toBe(2);
    expect(dayDifference("2026-03-30", "2026-03-28")).toBe(-2);
  });

  it("materializes one year ahead of the parish day", () => {
    expect(seriesHorizon(new Date("2026-12-31T23:30:00Z"))).toBe("2028-01-01");
  });
});

describe("changedRule", () => {
  it("moves weekdays, start and time with an edited occurrence", () => {
    const rule = changedRule(weekly, {
      date: "2026-03-29",
      next: schedule("2026-03-30T16:00:00Z", "2026-03-30T17:30:00Z"),
      scope: "all",
    });
    expect(rule).toMatchObject({
      weekdays: [1],
      startDate: "2026-03-23",
      localTime: "18:00",
      durationMinutes: 90,
    });
  });

  it("starts a following split at the new day and keeps the remaining count", () => {
    const rule = changedRule(
      { ...weekly, count: 6 },
      {
        date: "2026-04-05",
        next: schedule("2026-04-05T08:00:00Z", "2026-04-05T09:00:00Z"),
        scope: "following",
      },
    );
    expect(rule).toMatchObject({ startDate: "2026-04-05", count: 4 });
  });

  it("moves a matching monthly ordinal and keeps the last week", () => {
    const monthly: RecurrenceFields = {
      ...weekly,
      frequency: "monthly",
      weekdays: [7],
      ordinals: [-1],
      startDate: "2026-03-29",
    };
    const rule = changedRule(monthly, {
      date: "2026-03-29",
      next: schedule("2026-03-30T08:00:00Z", "2026-03-30T09:00:00Z"),
      scope: "all",
    });
    expect(rule).toMatchObject({ weekdays: [1], ordinals: [-1] });
  });

  it("uses an explicit rule unchanged", () => {
    const explicit = { ...weekly, weekdays: [3] };
    expect(
      changedRule(weekly, {
        date: "2026-03-29",
        next: schedule("2026-03-30T08:00:00Z", "2026-03-30T09:00:00Z"),
        scope: "all",
        explicit,
      }).weekdays,
    ).toEqual([3]);
  });
});
