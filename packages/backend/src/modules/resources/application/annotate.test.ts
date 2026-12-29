import { describe, expect, it } from "vitest";
import type { BookingNote } from "@gemeinde/contracts/resources";
import { annotateBooking } from "./annotate.js";
import type {
  Booking,
  Resource,
  ResourceActor,
  ResourceRight,
} from "./resources.js";

const bookingId = "22222222-2222-4222-8222-222222222222";
const visible = "33333333-3333-4333-8333-333333333333";
const hidden = "44444444-4444-4444-8444-444444444444";
const bus: Resource = {
  id: "bus",
  name: "Bus",
  campusId: "campus",
  kind: "VEHICLE",
  mode: "DIRECT",
  approvalGroupId: null,
  venueId: null,
  archivedAt: null,
};
const booking: Booking = {
  id: bookingId,
  resourceId: bus.id,
  eventId: null,
  status: "CONFIRMED",
  reason: null,
  startsAt: new Date("2027-01-04T10:00:00Z"),
  endsAt: new Date("2027-01-04T11:00:00Z"),
  requestedById: "rita",
  requestedBy: "Rita Request",
  purpose: null,
  contactId: null,
  bookedFor: null,
  occasion: null,
  seriesId: null,
  decidedAt: null,
};
const actor = (
  personId: string,
  right: ResourceRight,
  simulation = false,
): ResourceActor => ({
  personId,
  simulation,
  can: (asked) => asked === right,
  seesOccasion: () => false,
});
const requester = actor("rita", "resource.book");

/** Resolves to the saved note. */
async function annotate(
  who: ResourceActor,
  contactId: string | null = null,
  stored: Partial<Booking> = {},
) {
  const saved: BookingNote[] = [];
  await annotateBooking(
    who,
    {
      name: "resources.annotate.v1",
      bookingId,
      input: { purpose: "Trip", contactId },
    },
    {
      loadBooking: () =>
        Promise.resolve({ ...booking, ...stored, resource: bus }),
      mayChoose: (id) => Promise.resolve(id === visible),
      saveNote(_id, note) {
        saved.push(note);
        return Promise.resolve();
      },
    },
  );
  return saved;
}
const failure = (code: string): unknown => expect.objectContaining({ code });

describe("note about a booking", () => {
  it("lets the requester and resource managers change it", async () => {
    const saved = [{ purpose: "Trip", contactId: visible }];
    expect(await annotate(requester, visible)).toEqual(saved);
    const manager = actor("mia", "resource.manage");
    expect(await annotate(manager, visible)).toEqual(saved);
  });

  it("refuses everybody else and simulations", async () => {
    for (const who of [
      actor("otto", "resource.book"),
      actor("otto", "resource.approve"),
      actor("rita", "resource.read"),
      actor("rita", "resource.book", true),
    ])
      await expect(annotate(who)).rejects.toEqual(failure("forbidden"));
  });

  it("refuses bookings that ended or name their occasion themselves", async () => {
    const occasion = {
      kind: "appointment",
      title: "Service",
      campusId: "campus",
      eventGroupId: null,
    } as const;
    for (const stored of [{ occasion }, { status: "REJECTED" as const }])
      await expect(annotate(requester, null, stored)).rejects.toEqual(
        failure("conflict"),
      );
  });

  it("accepts a hidden person only as the current contact", async () => {
    await expect(annotate(requester, hidden)).rejects.toEqual(
      failure("not_found"),
    );
    expect(await annotate(requester, hidden, { contactId: hidden })).toEqual([
      { purpose: "Trip", contactId: hidden },
    ]);
  });
});
