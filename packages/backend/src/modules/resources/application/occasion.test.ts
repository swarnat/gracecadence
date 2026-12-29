import { describe, expect, it } from "vitest";
import { visibleOccasion, type OccasionSource } from "./occasion.js";

const manual: OccasionSource = {
  requestedById: "rita",
  requestedBy: "Rita Request",
  purpose: "Birthday",
  contactId: "bea",
  bookedFor: "Bea Birthday",
  occasion: null,
};
const service: OccasionSource = {
  ...manual,
  purpose: null,
  contactId: null,
  bookedFor: null,
  occasion: {
    kind: "appointment",
    title: "Service",
    campusId: "campus",
    eventGroupId: null,
  },
};
const rehearsal: OccasionSource = {
  ...manual,
  purpose: null,
  contactId: null,
  bookedFor: null,
  occasion: {
    kind: "meeting",
    title: "Rehearsal",
    group: {
      id: "choir",
      name: "Choir",
      campusId: null,
      state: "ACTIVE",
      purpose: "TEAM",
      isMember: false,
    },
  },
};
const viewer = (extra: object = {}) => ({
  personId: "somebody",
  responsible: false,
  seesOccasion: () => false,
  ...extra,
});
const nothing = { occasion: null, requestedBy: null, bookedFor: null };

describe("occasion of a booking", () => {
  it.each([
    ["approvers and managers", viewer({ responsible: true })],
    ["the requester", viewer({ personId: "rita" })],
  ])("shows everything to %s", (_name, somebody) => {
    const requestedBy = "Rita Request";
    expect(visibleOccasion(manual, somebody)).toEqual({
      occasion: { title: "Birthday", groupName: null },
      requestedBy,
      bookedFor: "Bea Birthday",
    });
    expect(visibleOccasion(service, somebody)).toEqual({
      occasion: { title: "Service", groupName: null },
      requestedBy,
      bookedFor: null,
    });
    expect(visibleOccasion(rehearsal, somebody)).toEqual({
      occasion: { title: "Rehearsal", groupName: "Choir" },
      requestedBy,
      bookedFor: null,
    });
  });

  it("shows others only what the calendar or the group shows them", () => {
    for (const booking of [manual, service, rehearsal])
      expect(visibleOccasion(booking, viewer())).toEqual(nothing);
    const reader = viewer({ seesOccasion: () => true });
    expect(visibleOccasion(rehearsal, reader)).toEqual({
      occasion: { title: "Rehearsal", groupName: "Choir" },
      requestedBy: null,
      bookedFor: null,
    });
    expect(visibleOccasion(manual, reader)).toEqual(nothing);
  });

  it("does not mistake a missing requester for the viewer", () => {
    const erased = { ...manual, requestedById: null, requestedBy: null };
    expect(visibleOccasion(erased, viewer())).toEqual(nothing);
  });
});
