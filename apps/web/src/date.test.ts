import { describe, expect, it } from "vitest";
import {
  berlinDay,
  berlinTime,
  calendarRange,
  dateTime,
  formatDay,
  formatDayRange,
  formatMonth,
  formatNumber,
  formatToday,
  formatWeekday,
  fromBerlin,
} from "./date";

describe("Europe/Berlin", () => {
  it("stores appointments in UTC and handles daylight saving time", () => {
    expect(fromBerlin("2027-02-14T10:00")).toBe("2027-02-14T09:00:00.000Z");
    expect(fromBerlin("2027-06-13T10:00")).toBe("2027-06-13T08:00:00.000Z");
    expect(fromBerlin("2027-03-28T02:30")).toBe(null);
    expect(berlinDay("2027-06-13T22:01:00Z")).toBe("2027-06-14");
    expect(berlinTime("2027-06-13T08:00:00Z")).toBe("10:00");
  });
  it("starts calendar weeks on Monday and covers month boundaries", () => {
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
  it("formats calendar days in German for the parish time zone", () => {
    expect(formatDay("2027-02-14")).toBe("14.02.2027");
    expect(formatMonth("2027-02-14")).toBe("Februar 2027");
    expect(formatDayRange("2027-02-08", "2027-02-14")).toBe(
      "8.–14. Februar 2027",
    );
    expect(formatDayRange("2027-03-29", "2027-04-04")).toBe(
      "29. März\u2009–\u20094. April 2027",
    );
    expect(formatWeekday("2027-02-08")).toBe("Mo., 8.2.");
    expect(dateTime("2027-06-13T08:00:00Z")).toBe("13.06.2027, 10:00");
    expect(formatNumber(1234.5)).toBe("1.234,5");
  });
  it("shows the Berlin day even when UTC is still on the previous day", () => {
    expect(formatToday(new Date("2027-06-13T22:30:00Z"))).toBe(
      "Montag, 14. Juni 2027",
    );
  });
});
