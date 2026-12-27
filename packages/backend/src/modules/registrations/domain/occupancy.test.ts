import { expect, it } from "vitest";
import { activeMembers, freePlaces, isOpen, givesPlaces } from "./occupancy.js";

it("is open for active groups up to the deadline", () => {
  const offer = { deadline: "2027-05-31", group: { state: "ACTIVE" } };
  expect(isOpen(offer, "2027-05-31")).toBe(true);
  expect(isOpen(offer, "2027-06-01")).toBe(false);
  expect(isOpen({ ...offer, group: { state: "DRAFT" } }, "2027-05-01")).toBe(
    false,
  );
});

it("gives away places until the last day of an active offer", () => {
  const offer = {
    endsOn: "2027-07-17",
    group: { state: "ACTIVE" },
  };
  expect(givesPlaces(offer, "2027-07-17")).toBe(true);
  expect(givesPlaces(offer, "2027-07-18")).toBe(false);
  expect(
    givesPlaces({ ...offer, group: { state: "ENDED" } }, "2027-07-01"),
  ).toBe(false);
});

it("counts active members and never less than no free place", () => {
  const active = { personId: "ada", state: "ACTIVE" } as const;
  const requested = { personId: "ben", state: "PENDING" } as const;
  expect(activeMembers([active, requested])).toEqual([active]);
  expect(freePlaces(3, 1)).toBe(2);
  expect(freePlaces(1, 3)).toBe(0);
});
