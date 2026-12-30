import { describe, expect, it } from "vitest";
import {
  groupOpenRequests,
  type BookingDecision,
} from "@gemeinde/contracts/resources";
import { listOpenRequests } from "./open-requests.js";
import type {
  Booking,
  Resource,
  ResourceActor,
  ResourceStore,
} from "./resources.js";
import { decideBookingSeries } from "./series-decision.js";

const now = new Date("2027-01-04T00:00:00Z");
/** The booking that the decisions name. */
const named = "22222222-2222-4222-8222-222222222222";
const day = (date: number) => ({
  startsAt: new Date(Date.UTC(2027, 0, date, 10)),
  endsAt: new Date(Date.UTC(2027, 0, date, 11)),
});
const request = (id: string, date: number, extra: Partial<Booking> = {}) => ({
  id,
  resourceId: "hall",
  eventId: null,
  status: "REQUESTED" as const,
  reason: null,
  requestedById: "requester",
  requestedBy: null,
  purpose: null,
  contactId: null,
  bookedFor: null,
  occasion: null,
  seriesId: "series",
  decidedAt: null,
  ...day(date),
  ...extra,
});
const hall: Resource = {
  id: "hall",
  name: "Saal",
  campusId: "campus",
  kind: "ROOM",
  mode: "APPROVAL",
  approvalGroupId: "approval",
  venueId: null,
  archivedAt: null,
};
const approver: ResourceActor = {
  personId: "approver",
  simulation: false,
  can: (right) => right === "resource.approve",
  seesOccasion: () => false,
};

function memory(initial: Booking[]) {
  const bookings = new Map(initial.map((item) => [item.id, item]));
  const notified: string[][] = [];
  const all = () =>
    [...bookings.values()].sort((a, b) => +a.startsAt - +b.startsAt);
  const store: Partial<ResourceStore> = {
    list: () => Promise.resolve([hall]),
    lockBookings: () => Promise.resolve(),
    loadBooking(id) {
      const booking = bookings.get(id);
      return Promise.resolve(booking ? { ...booking, resource: hall } : null);
    },
    openRequests: (resourceIds, after, seriesId) =>
      Promise.resolve(
        all().filter(
          (item) =>
            resourceIds.includes(item.resourceId) &&
            (!seriesId || item.seriesId === seriesId) &&
            item.status === "REQUESTED" &&
            item.endsAt > after,
        ),
      ),
    conflicts: (resourceId, period, excludeId) =>
      Promise.resolve(
        all().filter(
          (item) =>
            item.resourceId === resourceId &&
            item.id !== excludeId &&
            item.status === "CONFIRMED" &&
            item.startsAt < period.endsAt &&
            item.endsAt > period.startsAt,
        ),
      ),
    recordDecision(id, { status, reason }) {
      const found = bookings.get(id);
      if (!found) throw new Error("missing booking");
      const decided = { ...found, status, reason: reason ?? null };
      bookings.set(id, decided);
      return Promise.resolve(decided);
    },
    notifySeries(decided) {
      notified.push(decided.map(({ id }) => id));
      return Promise.resolve();
    },
  };
  return {
    store: store as ResourceStore,
    notified,
    states: () =>
      Object.fromEntries(all().map(({ id, status }) => [id, status])),
  };
}

const decide = (
  store: ResourceStore,
  decision: BookingDecision,
  actor = approver,
) =>
  decideBookingSeries(
    actor,
    { name: "resources.decide-series.v1", bookingId: named, input: decision },
    { ...store, now: () => now },
  );

describe("decisions about a series", () => {
  it("confirms the free times and leaves occupied ones open", async () => {
    const { store, states, notified } = memory([
      request("past", 1),
      request("a", 5),
      request(named, 12),
      request("c", 19),
      request("taken", 12, { status: "CONFIRMED", seriesId: null }),
      request("other series", 19, { seriesId: "other" }),
      request("other room", 5, { resourceId: "bus" }),
    ]);
    const { startsAt, endsAt } = day(12);
    expect(await decide(store, { status: "CONFIRMED" })).toEqual({
      decided: 2,
      occupied: [
        { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      ],
    });
    expect(states()).toEqual({
      past: "REQUESTED",
      a: "CONFIRMED",
      [named]: "REQUESTED",
      c: "CONFIRMED",
      taken: "CONFIRMED",
      "other series": "REQUESTED",
      "other room": "REQUESTED",
    });
    expect(notified).toEqual([["a", "c"]]);
  });

  it("confirms only one of two overlapping requests in the series", async () => {
    const { store } = memory([request("a", 12), request(named, 12)]);
    expect(await decide(store, { status: "CONFIRMED" })).toMatchObject({
      decided: 1,
      occupied: [{}],
    });
  });

  it("rejects every open request with one reason", async () => {
    const { store, states } = memory([request("a", 5), request(named, 12)]);
    await expect(
      decide(store, { status: "REJECTED", reason: " " }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(
      await decide(store, { status: "REJECTED", reason: "Umbau" }),
    ).toEqual({ decided: 2, occupied: [] });
    expect(states()).toEqual({ a: "REJECTED", [named]: "REJECTED" });
  });

  it("checks the command itself", async () => {
    const { store, states } = memory([request(named, 12)]);
    await expect(
      decide(store, { status: "CANCELED" } as unknown as BookingDecision),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(states()).toEqual({ [named]: "REQUESTED" });
  });

  it("refuses without the right, in a simulation and without open requests", async () => {
    const { store, states } = memory([request(named, 12)]);
    const confirm = { status: "CONFIRMED" as const };
    await expect(
      decide(store, confirm, { ...approver, can: () => false }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      decide(store, confirm, { ...approver, simulation: true }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(states()).toEqual({ [named]: "REQUESTED" });
    const single = memory([request(named, 12, { seriesId: null })]);
    await expect(decide(single.store, confirm)).rejects.toMatchObject({
      code: "conflict",
    });
  });
});

describe("open requests", () => {
  const list = (store: ResourceStore, actor = approver) =>
    listOpenRequests(
      actor,
      { name: "resources.list-open-requests.v1", filter: {} },
      { ...store, now: () => now },
    );

  it("lists every upcoming request with what is open in its series", async () => {
    const { store } = memory([
      request("past", 1),
      request("a", 5),
      request("alone", 6, { seriesId: null }),
      request(named, 12),
      request("next year", 400),
      request("taken", 7, { status: "CONFIRMED", seriesId: null }),
    ]);
    const requests = await list(store);
    const open = {
      id: "series",
      requests: 3,
      until: day(400).endsAt.toISOString(),
    };
    expect(requests.map(({ id, series }) => [id, series])).toEqual([
      ["a", open],
      ["alone", null],
      [named, open],
      ["next year", open],
    ]);
    // One decision settles the series, so it counts once.
    expect(
      groupOpenRequests(requests).map((group) => group.map(({ id }) => id)),
    ).toEqual([["a", named, "next year"], ["alone"]]);
  });

  it("needs the right to decide, not the right to see resources", async () => {
    const { store } = memory([request("a", 5)]);
    expect(
      await list(store, {
        ...approver,
        can: (right) => right !== "resource.approve",
      }),
    ).toEqual([]);
  });
});
