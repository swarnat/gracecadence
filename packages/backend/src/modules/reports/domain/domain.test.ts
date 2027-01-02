import { describe, expect, it } from "vitest";
import { countsNow, monthsToClose } from "./closing.js";
import { monthOf, monthsBetween, shiftMonth } from "./months.js";

describe("months", () => {
  it("counts over the turn of the year", () => {
    expect(shiftMonth("2027-01", -2)).toBe("2026-11");
    expect(monthsBetween("2026-11", "2027-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("begins and ends in the time zone of the parish", () => {
    expect(monthOf("2027-03")).toEqual({
      name: "2027-03",
      from: new Date("2027-02-28T23:00:00.000Z"),
      until: new Date("2027-03-31T22:00:00.000Z"),
      firstDay: "2027-03-01",
      lastDay: "2027-03-31",
    });
  });
});

describe("closing", () => {
  it("keeps what happened open for the whole next month", () => {
    const months = monthsToClose("FLOW", "2027-02-28");
    expect(months.at(-1)).toBe("2026-12");
    expect(months).toHaveLength(24);
    expect(monthsToClose("FLOW", "2027-03-01").at(-1)).toBe("2027-01");
  });

  it("counts what exists only shortly after the month", () => {
    expect(monthsToClose("STOCK", "2027-02-01")).toEqual(["2027-01"]);
    expect(monthsToClose("STOCK", "2027-02-07")).toEqual(["2027-01"]);
    expect(monthsToClose("STOCK", "2027-02-08")).toEqual([]);
  });

  it("tells an open month only while that is possible", () => {
    expect(countsNow("FLOW", "2026-05", "2027-02-20")).toBe(true);
    expect(countsNow("STOCK", "2027-02", "2027-02-20")).toBe(true);
    expect(countsNow("STOCK", "2027-01", "2027-02-20")).toBe(false);
    expect(countsNow("STOCK", "2027-03", "2027-02-20")).toBe(false);
  });
});
