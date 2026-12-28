import { describe, expect, it } from "vitest";
import { eventSchedule } from "./schedule.js";

describe("eventSchedule", () => {
  const input = { title: "Gottesdienst", venueId: "venue" };

  it("keeps a period whose end follows its start", () => {
    expect(
      eventSchedule({
        ...input,
        startsAt: "2027-01-03T10:00:00Z",
        endsAt: "2027-01-03T11:00:00Z",
      }).endsAt,
    ).toEqual(new Date("2027-01-03T11:00:00Z"));
  });

  it("rejects an end at the start", () => {
    expect(() =>
      eventSchedule({
        ...input,
        startsAt: "2027-01-03T10:00:00Z",
        endsAt: "2027-01-03T10:00:00Z",
      }),
    ).toThrow("Das Ende muss nach dem Beginn liegen.");
  });
});
