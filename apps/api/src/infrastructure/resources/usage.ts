import { hoursWithin, type UsageSource } from "@gemeinde/backend/reports";
import type { Prisma, ResourceKind } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type UsageDatabase = {
  readOwned<T>(owner: "resources", work: (tx: Tx) => Promise<T>): Promise<T>;
};
const kinds = {
  ROOM: "Raum",
  VEHICLE: "Fahrzeug",
  EQUIPMENT: "Technik",
} satisfies Record<ResourceKind, string>;

/** Adds up the confirmed hours; the purpose of a booking stays out. */
export const createResourceUse =
  (db: UsageDatabase): UsageSource =>
  async (month, campusIds) => {
    const resources = await db.readOwned("resources", (tx) =>
      tx.resource.findMany({
        where: { campusId: { in: campusIds } },
        select: {
          id: true,
          name: true,
          kind: true,
          campus: { select: { name: true } },
          bookings: {
            where: {
              status: "CONFIRMED",
              startsAt: { lt: month.until },
              endsAt: { gt: month.from },
            },
            select: { startsAt: true, endsAt: true },
          },
        },
      }),
    );
    return resources.flatMap(({ id, name, kind, campus, bookings }) =>
      bookings.length
        ? [
            {
              id,
              texts: [name, kinds[kind], campus.name],
              value: bookings.reduce(
                (sum, booking) => sum + hoursWithin(month, booking),
                0,
              ),
            },
          ]
        : [],
    );
  };
