import { describe, expect, it } from "vitest";
import { campusChoices, inCampus, usableCampus } from "./campus-filter";

const north = { id: "n", name: "Nord", archivedAt: null };
const south = { id: "s", name: "Süd", archivedAt: null };

describe("campus filter", () => {
  it("offers only campuses with a visible event group", () => {
    expect(campusChoices([north, south], [{ campusId: "s" }])).toEqual([south]);
  });

  it("forgets a campus that cannot be chosen", () => {
    expect(usableCampus([north, south], "s")).toBe("s");
    expect(usableCampus([north, south], "gone")).toBe("");
    // The choice stays hidden, so it must not hide anything either.
    expect(usableCampus([south], "s")).toBe("");
  });

  it("keeps entries without a campus", () => {
    expect(inCampus("", "n")).toBe(true);
    expect(inCampus("n", "n")).toBe(true);
    expect(inCampus("n", "s")).toBe(false);
    expect(inCampus("n", null)).toBe(true);
  });
});
