import { describe, expect, it } from "vitest";
import { turnover } from "./turnover.js";

const day = (value: string) => new Date(value + "T00:00:00.000Z");
const period = (from: string, to: string | null, personId = "anna") => ({
  personId,
  groupId: "choir",
  validFrom: day(from),
  validTo: to ? day(to) : null,
});
const inMay = (...periods: ReturnType<typeof period>[]) =>
  turnover(periods, day("2027-05-01"), day("2027-05-31"));

describe("turnover", () => {
  it("counts the first and the last day of a month", () => {
    const first = period("2027-05-01", null);
    const last = period("2027-05-31", null, "ben");
    expect(
      inMay(first, last, period("2027-06-01", null, "cem")).joined,
    ).toEqual([first, last]);
  });

  it("counts a leave on the last day of the membership", () => {
    const may = period("2027-01-01", "2027-06-01");
    const april = period("2027-01-01", "2027-05-01", "ben");
    expect(inMay(may, april).left).toEqual([may]);
  });

  it("takes a new role for neither a join nor a leave", () => {
    expect(
      inMay(period("2027-01-01", "2027-05-10"), period("2027-05-10", null)),
    ).toEqual({ joined: [], left: [] });
  });

  it("counts both for somebody who comes back later", () => {
    const before = period("2027-01-01", "2027-05-10");
    const after = period("2027-05-20", null);
    expect(inMay(before, after)).toEqual({ joined: [after], left: [before] });
  });
});
