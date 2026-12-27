import { describe, expect, it } from "vitest";
import { ageOn, assertAge } from "./applicant.js";

const limits = { startsOn: "2027-07-10", minAge: 8, maxAge: 12 };
const mia = (birthDate: string | null) => ({ firstName: "Mia", birthDate });

describe("applicant", () => {
  it("counts a year from the birthday on", () => {
    expect(ageOn("2019-07-10", "2027-07-10")).toBe(8);
    expect(ageOn("2019-07-11", "2027-07-10")).toBe(7);
  });

  it("accepts both ages at the limits", () => {
    expect(() => assertAge(mia("2019-07-10"), limits)).not.toThrow();
    expect(() => assertAge(mia("2014-07-11"), limits)).not.toThrow();
  });

  it("rejects ages outside the limits", () => {
    expect(() => assertAge(mia("2019-07-11"), limits)).toThrow("Altersgruppe");
    expect(() => assertAge(mia("2014-07-10"), limits)).toThrow("Altersgruppe");
  });

  it("needs a birth date only with a limit", () => {
    expect(() => assertAge(mia(null), limits)).toThrow("Geburtsdatum");
    expect(() =>
      assertAge(mia(null), { ...limits, minAge: null, maxAge: null }),
    ).not.toThrow();
  });
});
