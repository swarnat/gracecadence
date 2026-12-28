import { describe, expect, it } from "vitest";
import { calendarPeriod } from "./time.js";

const limit = "Wähle einen Zeitraum von höchstens 93 Tagen.";

describe("calendarPeriod", () => {
  it("accepts up to 93 days", () => {
    const period = calendarPeriod({
      from: "2027-01-01T00:00:00Z",
      to: "2027-04-04T00:00:00Z",
    });
    expect(period.to.toISOString()).toBe("2027-04-04T00:00:00.000Z");
  });

  it("rejects longer, empty, reversed and invalid periods with one message", () => {
    for (const to of [
      "2027-04-04T00:00:01Z",
      "2027-01-01T00:00:00Z",
      "2026-12-31T00:00:00Z",
      "kein Datum",
    ])
      expect(() =>
        calendarPeriod({ from: "2027-01-01T00:00:00Z", to }),
      ).toThrow(limit);
  });
});
