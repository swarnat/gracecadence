import { describe, expect, it, vi } from "vitest";
import { Recurrence, type RecurrenceFields } from "./recurrence.js";
import {
  changedRule,
  dayDifference,
  seriesHorizon,
  shiftDay,
  slotMover,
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

const monthly = (weekday: number, ordinals: number[], startDate: string) =>
  ({
    frequency: "monthly",
    interval: 1,
    weekdays: [weekday],
    ordinals,
    startDate,
    localTime: "18:00",
    durationMinutes: 60,
  }) satisfies RecurrenceFields;

describe("slotMover", () => {
  it.each([
    ["to the next weekday", monthly(1, [1], "2027-03-01"), "2027-03-02"],
    ["into another week", monthly(1, [1], "2027-03-01"), "2027-03-10"],
    ["into the month before", monthly(1, [1], "2027-03-01"), "2027-02-28"],
    ["from the last week", monthly(1, [-1], "2027-03-29"), "2027-04-01"],
    ["with two dates a month", monthly(1, [1, 3], "2027-03-01"), "2027-03-02"],
  ])("leads to the days of the changed rule %s", (_name, rule, newDay) => {
    const { startDate } = rule;
    const days = (fields: RecurrenceFields) =>
      new Recurrence(fields)
        .expand(startDate, "2027-12-31")
        .map(({ date }) => date);
    const changed = changedRule(rule, {
      date: startDate,
      next: {
        startsAt: new Date(newDay + "T12:00:00Z"),
        endsAt: new Date(newDay + "T13:00:00Z"),
      },
      scope: "all",
    });
    const old = days(rule).slice(0, 6);
    const expected = new Recurrence(changed)
      .expand(changed.startDate, "2028-02-28")
      .map(({ date }) => date)
      .slice(0, 6);
    expect(old.map(slotMover(rule, startDate, newDay))).toEqual(expected);
  });

  it("follows the last week when the numbered one has no counterpart", () => {
    const rule = monthly(4, [4, -1], "2027-01-28");
    const move = slotMover(rule, "2027-01-28", "2027-01-29");
    // February 2027 has no fifth Friday, but a last one.
    expect(move("2027-02-25")).toBe("2027-02-26");
  });

  it("has no counterpart for days outside of the rule or a fifth week", () => {
    const rule = monthly(1, [4], "2027-03-22");
    const move = slotMover(rule, "2027-03-22", "2027-03-31");
    // April 2027 has only four Wednesdays.
    expect(move("2027-04-26")).toBeNull();
    expect(move("2027-04-05")).toBeNull();
  });
});

describe("changedRule for monthly series", () => {
  const moved = (rule: RecurrenceFields, date: string, newDay: string) =>
    changedRule(rule, {
      date,
      next: {
        startsAt: new Date(newDay + "T12:00:00Z"),
        endsAt: new Date(newDay + "T13:00:00Z"),
      },
      scope: "all",
    });
  const days = (rule: RecurrenceFields) =>
    new Recurrence(rule)
      .expand("2026-01-01", "2026-12-31")
      .map(({ date }) => date);

  it("keeps the first month when its date moves the other way", () => {
    // The first Sunday of June is the 7th, the first Monday the 1st.
    const rule = monthly(7, [1], "2026-06-07");
    const next = moved(rule, "2026-07-05", "2026-07-06");
    expect(next.startDate).toBe("2026-06-01");
    expect(days(next)).toHaveLength(days(rule).length);
  });

  it("keeps the months of an interval when the start is a month's last day", () => {
    const rule = { ...monthly(7, [-1], "2026-05-31"), interval: 2 };
    expect(days(moved(rule, "2026-07-26", "2026-07-27"))).toEqual([
      "2026-05-25",
      "2026-07-27",
      "2026-09-28",
      "2026-11-30",
    ]);
  });

  it.each([
    ["the last date moves later", "2026-06-01", "2026-06-07", 3],
    ["the next date would move before it", "2026-06-05", "2026-05-31", 3],
    ["nothing is close", "2026-06-20", "2026-06-19", 3],
  ])("keeps the number of dates if %s", (_name, until, expected, count) => {
    const toSunday = until !== "2026-06-05";
    const rule = {
      ...(toSunday
        ? monthly(1, [1], "2026-04-06")
        : monthly(7, [1], "2026-03-01")),
      until,
    };
    const next = toSunday
      ? moved(rule, "2026-04-06", "2026-04-05")
      : moved(rule, "2026-04-05", "2026-04-06");
    expect(days(rule)).toHaveLength(count);
    expect(days(next)).toHaveLength(count);
    expect(next.until).toBe(expected);
  });

  it("reads only the days close to a distant end", () => {
    const expand = vi.spyOn(Recurrence.prototype, "expand");
    const rule = { ...monthly(7, [1], "2026-04-05"), until: "9999-12-31" };
    const next = moved(rule, "2026-04-05", "2026-04-06");
    const occurrences = expand.mock.results.flatMap(({ type, value }) =>
      type === "return" ? (value as unknown[]) : [],
    );
    expand.mockRestore();
    expect(next.until).toBe("9999-12-31");
    expect(occurrences.length).toBeLessThan(30);
  });

  it("finds the first date of a series with a long interval", () => {
    // The start lies after the first Sunday, so the first date is years away.
    const rule = { ...monthly(7, [1], "2026-06-08"), interval: 52 };
    const next = moved(rule, "2030-10-06", "2030-10-07");
    expect(next.startDate).toBe("2030-10-07");
  });
});
