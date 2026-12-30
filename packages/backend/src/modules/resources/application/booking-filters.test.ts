import { describe, expect, it } from "vitest";
import { listOpenRequests } from "./open-requests.js";
import type { Resource, ResourceActor, ResourceStore } from "./resources.js";

describe("booking filters", () => {
  it("limits the approval view by campus and kind too without resource.read", async () => {
    const base = {
      name: "Raum",
      mode: "APPROVAL" as const,
      approvalGroupId: "approval",
      venueId: null,
      archivedAt: null,
    };
    const resources: Resource[] = [
      {
        ...base,
        id: "room-a",
        campusId: "11111111-1111-4111-8111-111111111111",
        kind: "ROOM",
      },
      { ...base, id: "room-b", campusId: "campus-b", kind: "ROOM" },
      {
        ...base,
        id: "bus-a",
        campusId: "11111111-1111-4111-8111-111111111111",
        kind: "VEHICLE",
      },
    ];
    const actor: ResourceActor = {
      personId: "approver",
      simulation: false,
      can: (right) => right === "resource.approve",
      seesOccasion: () => false,
    };
    const store = {
      list(filter) {
        return Promise.resolve(
          resources.filter(
            (r) =>
              (!filter.campusId || r.campusId === filter.campusId) &&
              (!filter.kind || r.kind === filter.kind),
          ),
        );
      },
      openRequests(ids) {
        return Promise.resolve(
          ids.map((resourceId) => ({
            id: "booking-" + resourceId,
            resourceId,
            eventId: null,
            startsAt: new Date("2026-03-01T10:00:00Z"),
            endsAt: new Date("2026-03-01T11:00:00Z"),
            status: "REQUESTED" as const,
            reason: null,
            requestedById: "requester",
            requestedBy: "Rita Request",
            purpose: "Ausflug",
            contactId: null,
            bookedFor: null,
            occasion: null,
            seriesId: null,
            decidedAt: null,
          })),
        );
      },
    } satisfies Pick<ResourceStore, "list" | "openRequests">;
    const result = await listOpenRequests(
      actor,
      {
        name: "resources.list-open-requests.v1",
        filter: {
          campusId: "11111111-1111-4111-8111-111111111111",
          kind: "ROOM",
        },
      },
      { ...store, now: () => new Date("2026-02-01T00:00:00Z") },
    );
    expect(result.map(({ resourceId }) => resourceId)).toEqual(["room-a"]);
  });
});
