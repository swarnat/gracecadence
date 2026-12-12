import { describe, expect, it } from "vitest";
import { agendaTimeline } from "./agenda.js";

describe("agendaTimeline", () => {
  it("chains item durations from the start", () => {
    expect(
      agendaTimeline("2026-01-01T10:00:00.000Z", [
        { duration: 5 },
        { duration: 10 },
      ]),
    ).toEqual([
      {
        startsAt: "2026-01-01T10:00:00.000Z",
        endsAt: "2026-01-01T10:05:00.000Z",
      },
      {
        startsAt: "2026-01-01T10:05:00.000Z",
        endsAt: "2026-01-01T10:15:00.000Z",
      },
    ]);
  });

  it("accepts a date and returns nothing for an empty agenda", () => {
    expect(agendaTimeline(new Date("2026-01-01T10:00:00Z"), [])).toEqual([]);
  });
});
