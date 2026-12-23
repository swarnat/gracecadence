import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { scheduleCanceledMail, scheduleMail } from "../../mail-kinds";

/**
 * A schedule notice is still delivered while its event version is current and
 * the recipient still serves, leads an agenda item or booked a resource.
 * Cancellations reach agenda tasks and bookings only; service assignments end
 * with the event.
 */
export function registerScheduleMailChecks(
  db: Database,
  mail: Mail,
  modules: { agenda: boolean; resources: boolean },
) {
  for (const canceled of [false, true])
    mail.registerDeliveryCheck(
      canceled ? scheduleCanceledMail : scheduleMail,
      async ({ eventId, version, personId }, { to }, now) => {
        const scheduleVersion = Number(version);
        if (!Number.isSafeInteger(scheduleVersion)) return false;
        const client = db.readClient("events");
        const current = {
          archivedAt: canceled ? { not: null } : null,
          eventGroup: { archivedAt: null },
          appointment: {
            archivedAt: canceled ? { not: null } : null,
            scheduleVersion,
            endsAt: { gt: now },
          },
        };
        const [event, person] = await Promise.all([
          client.event.findFirst({
            where: { id: eventId, ...current },
            select: { id: true },
          }),
          client.person.findFirst({
            where: { id: personId, archivedAt: null, email: to },
            select: { id: true },
          }),
        ]);
        if (!event || !person) return false;
        const [service, agenda, booking] = await Promise.all([
          canceled
            ? null
            : client.assignmentAttempt.findFirst({
                where: {
                  personId,
                  supersededAt: null,
                  OR: [
                    { state: { in: ["ACCEPTED", "SWAP_PENDING"] } },
                    { state: "REQUESTED", expiresAt: { gt: now } },
                  ],
                  position: { eventId, archivedAt: null, event: current },
                },
                select: { id: true },
              }),
          !modules.agenda
            ? null
            : client.eventAgenda.findFirst({
                where: {
                  eventId,
                  items: { array_contains: [{ tasks: [{ personId }] }] },
                },
                select: { id: true },
              }),
          !modules.resources
            ? null
            : client.booking.findFirst({
                where: { eventId, requestedById: personId },
                select: { id: true },
              }),
        ]);
        return !!(service || agenda || booking);
      },
    );
}
