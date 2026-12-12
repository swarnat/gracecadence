import { describe, expect, it } from "vitest";
import type { Schedule } from "../../types";
import { buildRule, initialRule, ruleFingerprint } from "./schedule-rule";

const times = {
  starts: "2027-02-14T10:00",
  startsAt: "2027-02-14T09:00:00.000Z",
  endsAt: "2027-02-14T10:30:00.000Z",
};

describe("schedule rule", () => {
  it("starts weekly without end and derives the end from an existing rule", () => {
    expect(initialRule()).toMatchObject({
      frequency: "weekly",
      interval: 1,
      seriesEnd: "open",
      ordinals: [1],
    });
    const existing = {
      frequency: "monthly" as const,
      interval: 2,
      weekdays: [7],
      ordinals: [-1],
      startDate: "2027-01-03",
      localTime: "10:00",
      durationMinutes: 90,
      until: "2027-12-31",
    };
    expect(initialRule(existing)).toMatchObject({
      seriesEnd: "date",
      until: "2027-12-31",
      ordinals: [-1],
    });
    expect(
      initialRule({ ...existing, until: undefined, count: 3 }).seriesEnd,
    ).toBe("count");
  });

  it("detects changed rule fields only", () => {
    const rule = initialRule();
    const before = ruleFingerprint(rule);
    rule.ordinals = [2];
    expect(ruleFingerprint(rule)).toBe(before);
    rule.frequency = "monthly";
    expect(ruleFingerprint(rule)).not.toBe(before);
  });

  it("builds a rule from the form and defaults to the start weekday", () => {
    const rule = { ...initialRule(), seriesEnd: "count" as const, count: 6 };
    expect(buildRule(rule, times)).toEqual({
      frequency: "weekly",
      interval: 1,
      weekdays: [7],
      ordinals: undefined,
      startDate: "2027-02-14",
      localTime: "10:00",
      durationMinutes: 90,
      count: 6,
      until: undefined,
    });
  });

  it("shifts the series start when all occurrences move", () => {
    const existing = {
      frequency: "weekly" as const,
      interval: 1,
      weekdays: [5],
      startDate: "2027-01-01",
      localTime: "10:00",
      durationMinutes: 60,
    };
    const item = { startsAt: "2027-02-12T09:00:00.000Z" } as Schedule;
    const series = { item, rule: existing, scope: "all" as const };
    expect(buildRule(initialRule(existing), times, series).startDate).toBe(
      "2027-01-03",
    );
    expect(
      buildRule(initialRule(existing), times, { ...series, scope: "following" })
        .startDate,
    ).toBe("2027-02-14");
  });
});
