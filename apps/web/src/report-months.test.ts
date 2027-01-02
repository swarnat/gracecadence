import { describe, expect, it } from "vitest";
import { fitPeriod, monthChoices } from "./report-months";

describe("monthChoices", () => {
  it("lists each month once, newest first", () => {
    const months = monthChoices("2027-01-31");
    expect(months[0]).toBe("2027-07");
    expect(months.slice(6, 9)).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect(months.at(-1)).toBe("2024-01");
    expect(new Set(months).size).toBe(months.length);
  });
});

describe("fitPeriod", () => {
  it("moves the other end along", () => {
    const period = (from: string, to: string) => ({ from, to });
    expect(fitPeriod(period("2027-03", "2027-01"), "from")).toEqual(
      period("2027-03", "2027-03"),
    );
    expect(fitPeriod(period("2026-01", "2027-01"), "to")).toEqual(
      period("2027-01", "2027-01"),
    );
    expect(fitPeriod(period("2026-02", "2027-01"), "to")).toEqual(
      period("2026-02", "2027-01"),
    );
  });
});
