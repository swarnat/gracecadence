import type { BookingDatabase } from "./event-bookings";

/**
 * Keeps the bookings, but no longer who requested or decided them, nor what
 * the person wrote about the purpose.
 */
export const createBookingErasure =
  (db: BookingDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("resources", async ({ booking }) => {
      await booking.updateMany({
        where: { requestedById: { in: personIds } },
        data: { requestedById: null, purpose: null },
      });
      await booking.updateMany({
        where: { decidedById: { in: personIds } },
        data: { decidedById: null },
      });
    });
