import type { DatabaseReadClient } from "../../database";
import { dateObject, dayOf } from "../../primitives";

/** People with an absence on a parish day of the period. */
export async function absentPeople(
  read: DatabaseReadClient,
  personIds: string[],
  period: { startsAt: Date; endsAt: Date },
) {
  const absences = await read.absence.findMany({
    where: {
      personId: { in: personIds },
      archivedAt: null,
      from: { lte: dateObject(dayOf(new Date(+period.endsAt - 1))) },
      through: { gte: dateObject(dayOf(period.startsAt)) },
    },
    select: { personId: true },
  });
  return new Set(absences.map(({ personId }) => personId));
}
