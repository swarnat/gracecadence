import { expect, it } from "vitest";
import { offerDay, takenPlaces } from "./registrations.js";

it("uses the first day before, today during and the last day after an offer", () => {
  const offer = { startsOn: "2027-07-10", endsOn: "2027-07-17" };
  expect(offerDay(offer, "2027-01-01")).toBe("2027-07-10");
  expect(offerDay(offer, "2027-07-12")).toBe("2027-07-12");
  expect(offerDay(offer, "2027-08-01")).toBe("2027-07-17");
});

it("counts each person with an occupying role once", () => {
  const members = [
    { personId: "ada", roleId: "participant" },
    { personId: "ada", roleId: "guest" },
    { personId: "ben", roleId: "guest" },
    { personId: "eva", roleId: "staff" },
  ];
  expect(
    takenPlaces(members, { occupyingRoleIds: ["participant", "guest"] }),
  ).toBe(2);
});
