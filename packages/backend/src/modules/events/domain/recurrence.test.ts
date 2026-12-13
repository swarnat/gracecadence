import { describe, expect, it } from "vitest";
import { parishDay } from "@gemeinde/foundation";
import { Recurrence } from "./recurrence.js";

const sunday = {
  frequency: "weekly",
  interval: 1,
  weekdays: [7],
  startDate: "2026-03-22",
  localTime: "10:00",
  durationMinutes: 75,
} as const;

const dates = (entries: { date: string }[]) => entries.map(({ date }) => date);

describe("recurrence rule", () => {
  it("keeps Sunday 10:00 across both Berlin clock changes", () => {
    const rule = new Recurrence(sunday);
    expect(
      rule
        .expand("2026-03-22", "2026-04-05")
        .map(({ startsAt }) => startsAt.toISOString()),
    ).toEqual([
      "2026-03-22T09:00:00.000Z",
      "2026-03-29T08:00:00.000Z",
      "2026-04-05T08:00:00.000Z",
    ]);
    const october = rule.expand("2026-10-18", "2026-11-01");
    expect(october.map(({ startsAt }) => startsAt.toISOString())).toEqual([
      "2026-10-18T08:00:00.000Z",
      "2026-10-25T09:00:00.000Z",
      "2026-11-01T09:00:00.000Z",
    ]);
    expect(october[1]?.endsAt.toISOString()).toBe("2026-10-25T10:15:00.000Z");
    expect(parishDay(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
  });

  it("computes first, third and last Sunday with interval and inclusive end date", () => {
    const monthly = {
      ...sunday,
      startDate: "2026-02-01",
      frequency: "monthly",
      until: "2026-06-21",
    } as const;
    expect(
      dates(
        new Recurrence({ ...monthly, interval: 2, ordinals: [1, 3] }).expand(
          "2026-01-01",
          "2026-12-31",
        ),
      ),
    ).toEqual([
      "2026-02-01",
      "2026-02-15",
      "2026-04-05",
      "2026-04-19",
      "2026-06-07",
      "2026-06-21",
    ]);
    expect(
      dates(
        new Recurrence({ ...monthly, ordinals: [-1] }).expand(
          "2026-02-01",
          "2026-04-30",
        ),
      ),
    ).toEqual(["2026-02-22", "2026-03-29", "2026-04-26"]);
  });

  it("counts from the series start and does not rematerialize skipped or detached occurrences", () => {
    const rule = new Recurrence({ ...sunday, count: 4 });
    expect(
      dates(
        rule.expand(
          "2026-03-29",
          "2026-04-30",
          new Map([
            ["2026-03-29", "skipped"],
            ["2026-04-05", "detached"],
          ]),
        ),
      ),
    ).toEqual(["2026-04-12"]);
    expect(rule.expand("2026-04-13", "2026-05-01")).toEqual([]);
  });

  it("shifts a nonexistent time past the spring gap and takes the later time in autumn", () => {
    const rule = new Recurrence({ ...sunday, localTime: "02:30" });
    expect(
      rule.expand("2026-03-29", "2026-03-29")[0]?.startsAt.toISOString(),
    ).toBe("2026-03-29T01:30:00.000Z");
    expect(
      rule.expand("2026-10-25", "2026-10-25")[0]?.startsAt.toISOString(),
    ).toBe("2026-10-25T01:30:00.000Z");
  });

  it("rejects impossible dates and contradictory rules", () => {
    for (const patch of [
      { startDate: "2026-02-30" },
      { localTime: "24:00" },
      { interval: 0 },
      { weekdays: [] },
      { weekdays: [8] },
      { weekdays: [7, 7] },
      { durationMinutes: 0 },
      { count: 0 },
      { count: 2, until: "2026-04-01" },
      { until: "2026-03-21" },
      { ordinals: [1] },
      { frequency: "monthly", ordinals: [] },
    ] as const) {
      expect(() => new Recurrence({ ...sunday, ...patch })).toThrow();
    }
  });
});
