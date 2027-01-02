import { tally, type MetricSource } from "@gemeinde/backend/reports";
import type { PositionState } from "@prisma/client";
import type { Database } from "../../database";
import { activeEvents } from "../../event-view";

const filled: ReadonlySet<PositionState> = new Set([
  "ACCEPTED",
  "SWAP_PENDING",
  "RECONFIRM_PENDING",
]);

/** Counts the positions of a month by how far they are filled. */
export const createServiceMetrics =
  (db: Database): MetricSource<"services"> =>
  async ({ from, until }) => {
    const rows = await db.readClient("service-planning").position.findMany({
      where: {
        archivedAt: null,
        state: { not: "CANCELED" },
        event: {
          ...activeEvents,
          appointment: {
            ...activeEvents.appointment,
            startsAt: { gte: from, lt: until },
          },
        },
      },
      select: {
        state: true,
        event: {
          select: {
            eventGroupId: true,
            eventGroup: { select: { campusId: true } },
          },
        },
      },
    });
    const positions = rows.map(({ state, event }) => ({
      state,
      campusId: event.eventGroup.campusId,
      partId: event.eventGroupId,
    }));
    const isRequested = (state: PositionState) => state === "REQUESTED";
    const count = (matches: (state: PositionState) => boolean) =>
      tally(positions.filter(({ state }) => matches(state)));
    return {
      servicesNeeded: tally(positions),
      servicesFilled: count((state) => filled.has(state)),
      servicesRequested: count(isRequested),
      servicesOpen: count((state) => !filled.has(state) && !isRequested(state)),
    };
  };
