import type { MetricSource } from "@gemeinde/backend/reports";
import type { Database } from "../../database";

/** Counts everybody on record by campus and status. */
export const createPeopleMetrics =
  (db: Database): MetricSource<"people"> =>
  async ({ until }) => {
    const rows = await db.readClient("people").person.groupBy({
      by: ["campusId", "statusId"],
      where: {
        mergedIntoId: null,
        OR: [{ archivedAt: null }, { archivedAt: { gte: until } }],
      },
      _count: { _all: true },
    });
    return {
      people: rows.map(({ campusId, statusId, _count }) => ({
        campusId,
        partId: statusId,
        value: _count._all,
      })),
    };
  };
