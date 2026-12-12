import { describe, expect, it } from "vitest";
import {
  membershipDates,
  planMembershipPeriod,
  unoccupied,
  type MemberPeriod,
} from "./membership.js";

const day = (value: string) => new Date(value + "T00:00:00.000Z");
const period = (
  id: string,
  validFrom: string,
  validTo: string | null,
): MemberPeriod => ({
  id,
  validFrom: day(validFrom),
  validTo: validTo ? day(validTo) : null,
  roleId: "role",
  state: "ACTIVE",
});

describe("membershipDates", () => {
  it("reads open and closed periods", () => {
    expect(membershipDates("2027-01-01")).toEqual({
      validFrom: day("2027-01-01"),
      requestedEnd: null,
    });
    expect(membershipDates("2027-01-01", "2027-02-01").requestedEnd).toEqual(
      day("2027-02-01"),
    );
  });

  it("rejects an end on or before the start", () => {
    expect(() => membershipDates("2027-01-01", "2027-01-01")).toThrow(
      "Das Ende muss nach dem Beginn liegen.",
    );
  });
});

describe("planMembershipPeriod", () => {
  it("ends the new period where a later version begins", () => {
    const plan = planMembershipPeriod(
      [period("a", "2027-01-01", null), period("b", "2027-03-01", null)],
      day("2027-02-01"),
      null,
    );
    expect(plan.validTo).toEqual(day("2027-03-01"));
    expect(plan.current?.id).toBe("a");
    expect(plan.replace).toBe(false);
  });

  it("replaces a version that starts on the same day", () => {
    const plan = planMembershipPeriod(
      [period("a", "2027-01-01", null)],
      day("2027-01-01"),
      day("2027-02-01"),
    );
    expect(plan).toMatchObject({ replace: true, validTo: day("2027-02-01") });
  });
});

describe("unoccupied", () => {
  it("returns the gaps between other versions", () => {
    expect(
      unoccupied(
        [period("b", "2027-02-01", "2027-03-01")],
        period("a", "2027-01-01", "2027-04-01"),
      ),
    ).toEqual([
      { from: day("2027-01-01"), to: day("2027-02-01") },
      { from: day("2027-03-01"), to: day("2027-04-01") },
    ]);
  });
});
