import type { Prisma } from "@prisma/client";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { ResourceActor, ResourceStore } from "@gemeinde/backend/resources";
import { UseCaseError } from "@gemeinde/foundation";

export type Tx = Prisma.TransactionClient;
type Period = { startsAt: Date; endsAt: Date };

/** Adapter ports that app.ts wires in for the resource use cases. */
export type Ports = {
  verify(actor: AccountActor): () => Promise<void>;
  can(actor: AccountActor, ...args: Parameters<ResourceActor["can"]>): boolean;
  /** Holds an exclusive lock on the key until the transaction ends. */
  lock(key: string): Promise<void>;
  canEditEvent(
    actor: AccountActor,
    target: { campusId: string; eventGroupId: string },
  ): boolean;
  notify(
    key: string,
    message: { to: string; recipientId: string; subject: string; text: string },
  ): Promise<void>;
};

export const activeBooking: Prisma.EnumBookingStateFilter = {
  in: ["REQUESTED", "CONFIRMED"],
};
export const interval = (period: Period) => ({
  startsAt: { lt: period.endsAt },
  endsAt: { gt: period.startsAt },
});
/** Names the overlap that the database refused instead of a server error. */
export function translateBookingConflict(error: unknown): never {
  if (
    error instanceof Error &&
    (error.message.includes("Booking_confirmed_resource_period_excl") ||
      error.message.includes("23P01"))
  )
    throw UseCaseError.conflict(
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
  throw error;
}

const idOnly = { id: true } as const;

/** True when another confirmed booking of the resource overlaps the period. */
export async function overlaps(
  tx: Tx,
  resourceId: string,
  period: Period,
  except: Prisma.BookingWhereInput = {},
) {
  return !!(await tx.booking.findFirst({
    where: { resourceId, status: "CONFIRMED", ...except, ...interval(period) },
    select: idOnly,
  }));
}

function resourceRecords(
  tx: Tx,
): Pick<
  ResourceStore,
  "find" | "list" | "save" | "archive" | "hasActiveBookings"
> {
  return {
    find: (id) => tx.resource.findUnique({ where: { id } }),
    list: ({ campusId, kind }) =>
      tx.resource.findMany({
        where: { campusId, kind, archivedAt: null },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    save: (data, id) =>
      id
        ? tx.resource.update({ where: { id }, data })
        : tx.resource.create({ data }),
    archive: (id, archivedAt) =>
      tx.resource.update({ where: { id }, data: { archivedAt } }),
    async hasActiveBookings(resourceId, at) {
      return !!(await tx.booking.findFirst({
        where: { resourceId, status: activeBooking, endsAt: { gt: at } },
        select: idOnly,
      }));
    },
  };
}

/** Campus, approval group and venue must exist and belong together. */
async function validateResource(
  tx: Tx,
  {
    campusId,
    approvalGroupId,
    venueId,
  }: Parameters<ResourceStore["validate"]>[0],
) {
  const campus = await tx.campus.findFirst({
    where: { id: campusId, archivedAt: null },
    select: idOnly,
  });
  if (!campus) return false;
  const group =
    !approvalGroupId ||
    (await tx.group.findFirst({
      where: {
        id: approvalGroupId,
        state: "ACTIVE",
        OR: [{ campusId }, { campusId: null }],
      },
      select: idOnly,
    }));
  const venue =
    !venueId ||
    (await tx.venue.findFirst({
      where: { id: venueId, campusId, archivedAt: null },
      select: idOnly,
    }));
  return !!group && !!venue;
}

function bookingRecords(
  tx: Tx,
): Pick<
  ResourceStore,
  | "conflicts"
  | "createBooking"
  | "loadBooking"
  | "listBookings"
  | "recordDecision"
> {
  return {
    conflicts: (resourceId, period, excludeId) =>
      tx.booking.findMany({
        where: {
          ...interval(period),
          resourceId,
          status: "CONFIRMED",
          id: excludeId ? { not: excludeId } : undefined,
        },
        select: { startsAt: true, endsAt: true },
        orderBy: { startsAt: "asc" },
      }),
    async createBooking(data) {
      const event = data.eventId
        ? await tx.event.findUniqueOrThrow({
            where: { id: data.eventId },
            select: { appointmentId: true },
          })
        : null;
      return tx.booking.create({
        data: { ...data, appointmentId: event?.appointmentId },
      });
    },
    loadBooking: (id) =>
      tx.booking.findUnique({ where: { id }, include: { resource: true } }),
    listBookings: (ids, period, filter) =>
      tx.booking.findMany({
        where: {
          resourceId: { in: ids },
          ...interval(period),
          eventId: filter.eventId,
          status: filter.approvals === "true" ? "REQUESTED" : activeBooking,
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      }),
    recordDecision: (id, { status, reason }, decidedById) =>
      tx.booking.update({
        where: { id },
        data: {
          status,
          reason: reason ?? null,
          decidedById,
          decidedAt: new Date(),
        },
      }),
  };
}

type Notified = Parameters<ResourceStore["notify"]>;

/** Tells the requester whether the booking was confirmed or declined. */
async function notifyRequester(
  tx: Tx,
  ports: Ports,
  [booking, resource]: Notified,
) {
  if (!booking.requestedById) return;
  const person = await tx.person.findFirst({
    where: { id: booking.requestedById, archivedAt: null },
    select: { id: true, email: true },
  });
  if (!person?.email) return;
  const status = booking.status === "CONFIRMED" ? "bestätigt" : "abgelehnt";
  const reason = booking.reason ? "\n\n" + booking.reason : "";
  await ports.notify("booking:" + booking.id + ":" + booking.status, {
    to: person.email,
    recipientId: person.id,
    subject: "Buchung " + status + ": " + resource.name,
    text: `Deine Buchungsanfrage für „${resource.name}“ wurde ${status}.${reason}`,
  });
}

async function validateEvent(
  tx: Tx,
  context: { actor: AccountActor; ports: Ports },
  eventId: string,
  campusId: string,
) {
  const event = await tx.event.findFirst({
    where: {
      id: eventId,
      archivedAt: null,
      eventGroup: { campusId, archivedAt: null },
      appointment: { archivedAt: null },
    },
    select: { eventGroupId: true },
  });
  return (
    !!event && context.ports.canEditEvent(context.actor, { campusId, ...event })
  );
}

export function store(
  tx: Tx,
  actor: AccountActor,
  ports: Ports,
): ResourceStore {
  return {
    ...resourceRecords(tx),
    ...bookingRecords(tx),
    lockBookings: (resourceId) => ports.lock("bookings:" + resourceId),
    validate: (resource) => validateResource(tx, resource),
    validateEvent: (eventId, campusId) =>
      validateEvent(tx, { actor, ports }, eventId, campusId),
    notify: (...args) => notifyRequester(tx, ports, args),
  };
}
