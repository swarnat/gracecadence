import { describe, expect, it } from "vitest";
import { offersWithoutAttendance } from "./missing-attendance";
import type { OfferGroup } from "./types";

const group = (
  change: Partial<OfferGroup>,
  offer: Partial<NonNullable<OfferGroup["offer"]>> = {},
) =>
  ({
    state: "ACTIVE",
    canManage: true,
    offer: { startsOn: "2027-05-10", attended: null, ...offer },
    ...change,
  }) as OfferGroup;
const listed = (row: OfferGroup) =>
  offersWithoutAttendance([row], "2027-05-10").length === 1;

describe("offersWithoutAttendance", () => {
  it("asks for offers from their first day for one year", () => {
    expect(listed(group({}))).toBe(true);
    expect(listed(group({ state: "ENDED" }))).toBe(true);
    expect(listed(group({}, { startsOn: "2027-05-11" }))).toBe(false);
    expect(listed(group({}, { startsOn: "2026-05-09" }))).toBe(false);
  });

  it("leaves out recorded, foreign and unused ones", () => {
    expect(listed(group({}, { attended: 0 }))).toBe(false);
    expect(listed(group({ canManage: false }))).toBe(false);
    expect(listed(group({ state: "DRAFT" }))).toBe(false);
    expect(listed(group({ offer: null }))).toBe(false);
  });
});
