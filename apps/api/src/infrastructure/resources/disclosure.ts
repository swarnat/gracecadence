import type { DisclosureOf, PersonData } from "@gemeinde/contracts/disclosure";
import type { BookingDatabase } from "./event-bookings";

type Part = PersonData["bookings"][number]["parts"][number];

export const createBookingDisclosure =
  (db: BookingDatabase): DisclosureOf<"bookings"> =>
  async (personIds) => {
    const theirs = { in: personIds };
    const bookings = await db.readOwned("resources", ({ booking }) =>
      booking.findMany({
        where: {
          OR: [
            { requestedById: theirs },
            { contactId: theirs },
            { decidedById: theirs },
          ],
        },
        include: { resource: { select: { name: true } } },
        orderBy: { startsAt: "desc" },
      }),
    );
    return {
      bookings: bookings.map((booking) => {
        const people: [Part, string | null][] = [
          ["REQUESTED", booking.requestedById],
          ["CONTACT", booking.contactId],
          ["DECIDED", booking.decidedById],
        ];
        return {
          resource: booking.resource.name,
          startsAt: booking.startsAt.toISOString(),
          endsAt: booking.endsAt.toISOString(),
          bookingState: booking.status,
          parts: people.flatMap(([part, id]) =>
            id && personIds.includes(id) ? [part] : [],
          ),
          purpose: booking.purpose,
          reason: booking.reason,
        };
      }),
    };
  };
