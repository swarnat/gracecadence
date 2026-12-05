import { describe, expect, it } from "vitest";
import { berlinDay, berlinTime, calendarRange, fromBerlin } from "./date";

describe("Europe/Berlin", () => {
  it("speichert Termine in UTC und behandelt die Sommerzeit", () => {
    expect(fromBerlin("2027-02-14T10:00")).toBe("2027-02-14T09:00:00.000Z");
    expect(fromBerlin("2027-06-13T10:00")).toBe("2027-06-13T08:00:00.000Z");
    expect(fromBerlin("2027-03-28T02:30")).toBe(null);
    expect(berlinDay("2027-06-13T22:01:00Z")).toBe("2027-06-14");
    expect(berlinTime("2027-06-13T08:00:00Z")).toBe("10:00");
  });
  it("beginnt Kalenderwochen am Montag und deckt Monatsgrenzen ab", () => {
    expect(calendarRange("2027-02-14", false).days).toEqual([
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
      "2027-02-14",
    ]);
    const march = calendarRange("2027-03-09", true);
    expect(march.from).toBe("2027-02-28T23:00:00.000Z");
    expect(march.to).toBe("2027-04-04T22:00:00.000Z");
  });
});
