import { describe, expect, it } from "vitest";
import { assertOfferTerms } from "./offer.js";

const terms = {
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-31",
  occupyingRoleIds: ["participant"],
  minAge: 8,
  maxAge: 12,
};
const roles = ["participant", "staff"];
const check = (change: Partial<typeof terms> | object = {}) =>
  assertOfferTerms({ ...terms, ...change }, roles);

describe("offer terms", () => {
  it("accepts single days, equal ages and open age limits", () => {
    expect(() => check()).not.toThrow();
    expect(() => check({ endsOn: terms.startsOn })).not.toThrow();
    expect(() => check({ minAge: 12 })).not.toThrow();
    expect(() => check({ minAge: null })).not.toThrow();
    expect(() => check({ maxAge: null })).not.toThrow();
  });

  it("lets registration stay open until the last day, but no longer", () => {
    expect(() => check({ deadline: "2027-07-17" })).not.toThrow();
    expect(() => check({ deadline: "2027-07-18" })).toThrow("Anmeldefrist");
  });

  it("rejects reversed periods and ages", () => {
    expect(() => check({ endsOn: "2027-07-09" })).toThrow("Ende");
    expect(() => check({ minAge: 13 })).toThrow("Mindestalter");
  });

  it("rejects a role of another group type", () => {
    expect(() =>
      check({ occupyingRoleIds: ["participant", "foreign"] }),
    ).toThrow("Rollen");
  });
});
