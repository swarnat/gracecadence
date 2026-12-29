import type { BookingDatabase } from "./event-bookings";

/**
 * Keeps the bookings, but no longer who requested or decided them, nor whom
 * they are for. The purpose goes as well, as it may tell about the person.
 */
export const createBookingErasure =
  (db: BookingDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("resources", async ({ booking }) => {
      const erased = { in: personIds };
      await booking.updateMany({
        where: { requestedById: erased },
        data: { requestedById: null, purpose: null },
      });
      await booking.updateMany({
        where: { contactId: erased },
        data: { contactId: null, purpose: null },
      });
      await booking.updateMany({
        where: { decidedById: erased },
        data: { decidedById: null },
      });
    });
