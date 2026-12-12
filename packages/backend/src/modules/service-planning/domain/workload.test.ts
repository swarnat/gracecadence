import { describe, expect, it } from "vitest";
import { countWorkload, workloadWindow } from "./workload.js";

const now = new Date("2026-06-15T10:00:00.000Z");
const service = (personId: string, startsAt: string, serviceId = "music") => ({
  personId,
  serviceId,
  startsAt: new Date(startsAt),
});

describe("workloadWindow", () => {
  it("covers eight weeks before now and the padded parish month of the event", () => {
    const window = workloadWindow(new Date("2026-07-31T22:30:00.000Z"), now);
    // 00:30 on 1 August in Berlin belongs to August.
    expect(window.month).toBe("2026-08");
    expect(window.recent).toEqual({
      from: new Date("2026-04-20T10:00:00.000Z"),
      to: now,
    });
    expect(window.monthRange).toEqual({
      from: new Date("2026-07-31T00:00:00.000Z"),
      to: new Date("2026-09-02T00:00:00.000Z"),
    });
  });
});

describe("countWorkload", () => {
  const window = workloadWindow(new Date("2026-07-12T08:00:00.000Z"), now);

  it("counts accepted services of the last eight weeks regardless of the service", () => {
    const workload = countWorkload(
      [
        service("anna", "2026-04-21T08:00:00.000Z", "tech"),
        service("anna", "2026-06-14T08:00:00.000Z"),
        service("anna", "2026-04-19T08:00:00.000Z"),
        service("anna", "2026-06-16T08:00:00.000Z"),
      ],
      "music",
      window,
    );
    expect(workload("anna", null)).toEqual({
      acceptedLastEightWeeks: 2,
      aboveMonthlyLimit: false,
    });
  });

  it("reaches the monthly limit with services of the same service in the event month", () => {
    const workload = countWorkload(
      [
        service("ben", "2026-07-05T08:00:00.000Z"),
        service("ben", "2026-07-19T08:00:00.000Z"),
        service("ben", "2026-07-26T08:00:00.000Z", "tech"),
        // 23:30 UTC on 30 June is already July in Berlin.
        service("carla", "2026-06-30T23:30:00.000Z"),
        service("carla", "2026-06-30T20:00:00.000Z"),
      ],
      "music",
      window,
    );
    expect(workload("ben", 2).aboveMonthlyLimit).toBe(true);
    expect(workload("ben", 3).aboveMonthlyLimit).toBe(false);
    expect(workload("carla", 1).aboveMonthlyLimit).toBe(true);
    expect(workload("carla", 2).aboveMonthlyLimit).toBe(false);
  });

  it("treats people without accepted services and without a limit as free", () => {
    const workload = countWorkload([], "music", window);
    expect(workload("dora", null)).toEqual({
      acceptedLastEightWeeks: 0,
      aboveMonthlyLimit: false,
    });
    expect(workload("dora", 0).aboveMonthlyLimit).toBe(true);
  });
});
