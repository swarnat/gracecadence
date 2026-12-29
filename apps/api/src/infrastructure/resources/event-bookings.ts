import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import { UseCaseError } from "@gemeinde/foundation";
import { bookingStatus } from "@gemeinde/backend/resources";
import { activeBooking, overlaps, type Tx } from "./store";

type Period = { startsAt: Date; endsAt: Date };
type Schedule = Period & { venueId: string };
export type BookingDatabase = {
  readOwned<T>(owner: "resources", work: (tx: Tx) => Promise<T>): Promise<T>;
  joinOwnedWrite<T>(
    owner: "resources",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};

/** A confirmed booking that lost its slot goes back to the approval queue. */
const reopened = {
  status: "REQUESTED",
  decidedById: null,
  decidedAt: null,
  reason: null,
} as const;
export const canceled = { status: "CANCELED" } as const;

const venueRoom = (tx: Tx, venueId: string) =>
  tx.resource.findFirst({ where: { venueId, archivedAt: null } });

const related = (tx: Tx, eventId: string) =>
  tx.booking.findMany({
    where: { eventId, status: activeBooking },
    include: { resource: true },
  });

/** Overlap with bookings that do not belong to the event itself. */
const foreignOverlap = (
  tx: Tx,
  resourceId: string,
  eventId: string,
  period: Period,
) =>
  overlaps(tx, resourceId, period, {
    OR: [{ eventId: null }, { eventId: { not: eventId } }],
  });

async function standalone(
  tx: Tx,
  appointmentId: string,
  schedule: Schedule | null,
  requestedById: string | null,
) {
  const existing = await tx.booking.findFirst({
    where: { appointmentId, eventId: null, status: activeBooking },
  });
  const room = schedule && (await venueRoom(tx, schedule.venueId));
  if (existing && existing.resourceId !== room?.id)
    await tx.booking.update({ where: { id: existing.id }, data: canceled });
  if (!room) return;
  const period = { startsAt: schedule.startsAt, endsAt: schedule.endsAt };
  const overlap = await overlaps(
    tx,
    room.id,
    period,
    existing ? { id: { not: existing.id } } : {},
  );
  if (existing?.resourceId === room.id) {
    await tx.booking.update({
      where: { id: existing.id },
      data: { ...period, ...(overlap && reopened) },
    });
    return;
  }
  await tx.booking.create({
    data: {
      ...period,
      appointmentId,
      resourceId: room.id,
      requestedById,
      origin: "VENUE",
      status: bookingStatus(room.mode, overlap),
    },
  });
}

export function assertMovable(booked: boolean) {
  if (booked)
    throw UseCaseError.conflict(
      "Zum Verschieben gebuchter Termine muss die Ressourcenverwaltung aktiv sein.",
    );
}
async function preview(tx: Tx, eventId: string, schedule: Schedule) {
  const existing = await related(tx, eventId);
  const room = await venueRoom(tx, schedule.venueId);
  const rows = await Promise.all(
    existing.map(async (booking) => ({
      resourceId: booking.resourceId,
      name: booking.resource.name,
      status: booking.status,
      conflict:
        (booking.origin !== "VENUE" || booking.resourceId === room?.id) &&
        (await foreignOverlap(tx, booking.resourceId, eventId, schedule)),
    })),
  );
  if (room && !existing.some(({ resourceId }) => resourceId === room.id)) {
    const occupied = await foreignOverlap(tx, room.id, eventId, schedule);
    rows.push({
      resourceId: room.id,
      name: room.name,
      status: bookingStatus(room.mode, occupied),
      conflict: occupied,
    });
  }
  return rows;
}

type RelatedBooking = Awaited<ReturnType<typeof related>>[number];

/** Moves one booking of the event; a booking of a former venue is canceled. */
async function moveBooking(
  tx: Tx,
  booking: RelatedBooking,
  period: Period,
  roomId: string | undefined,
) {
  if (booking.origin === "VENUE" && booking.resourceId !== roomId) {
    await tx.booking.update({ where: { id: booking.id }, data: canceled });
    return;
  }
  const occupied =
    booking.status === "CONFIRMED" &&
    (await overlaps(tx, booking.resourceId, period, {
      id: { not: booking.id },
    }));
  await tx.booking.update({
    where: { id: booking.id },
    data: { ...period, ...(occupied && reopened) },
  });
}

async function move(
  tx: Tx,
  eventId: string,
  { venueId, startsAt, endsAt }: Schedule,
  requestedById: string | null,
) {
  const period = { startsAt, endsAt };
  const existing = await related(tx, eventId);
  const room = await venueRoom(tx, venueId);
  for (const booking of existing)
    await moveBooking(tx, booking, period, room?.id);
  if (!room || existing.some(({ resourceId }) => resourceId === room.id))
    return;
  const occupied = await foreignOverlap(tx, room.id, eventId, period);
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    select: { appointmentId: true },
  });
  await tx.booking.create({
    data: {
      ...period,
      resourceId: room.id,
      eventId,
      appointmentId: event.appointmentId,
      requestedById,
      origin: "VENUE",
      status: bookingStatus(room.mode, occupied),
    },
  });
}

async function participants(tx: Tx, eventId: string) {
  const rows = await tx.booking.findMany({
    where: {
      eventId,
      status: activeBooking,
      requestedBy: { archivedAt: null, email: { not: null } },
    },
    select: { requestedBy: { select: { id: true, email: true } } },
  });
  return rows.flatMap(({ requestedBy }) =>
    requestedBy?.email
      ? [{ personId: requestedBy.id, email: requestedBy.email }]
      : [],
  );
}

async function create(
  tx: Tx,
  eventId: string,
  { venueId, startsAt, endsAt }: Schedule,
  {
    requestedById,
    templateResourceIds,
  }: {
    requestedById: string | null;
    templateResourceIds: string[];
  },
) {
  const period = { startsAt, endsAt };
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    select: {
      appointmentId: true,
      eventGroup: { select: { campusId: true } },
    },
  });
  const resources = await tx.resource.findMany({
    where: {
      archivedAt: null,
      campusId: event.eventGroup.campusId,
      OR: [{ venueId }, { id: { in: templateResourceIds } }],
    },
  });
  for (const resource of resources) {
    const fromTemplate = templateResourceIds.includes(resource.id);
    const overlap = await overlaps(tx, resource.id, period);
    await tx.booking.create({
      data: {
        resourceId: resource.id,
        eventId,
        appointmentId: event.appointmentId,
        ...period,
        requestedById,
        origin: fromTemplate ? "TEMPLATE" : "VENUE",
        status: fromTemplate
          ? "REQUESTED"
          : bookingStatus(resource.mode, overlap),
      },
    });
  }
}

export function createEventResourceBookings(
  db: BookingDatabase,
  enabled: boolean,
): EventResourceBookings {
  const read = <T>(work: (tx: Tx) => Promise<T>) =>
    db.readOwned("resources", work);
  const write = <T>(work: (tx: Tx) => Promise<T>) =>
    db.joinOwnedWrite("resources", work);
  const guard = (where: { eventId: string } | { appointmentId: string }) =>
    write(async (tx) => {
      assertMovable(
        !!(await tx.booking.findFirst({
          where: { ...where, status: activeBooking },
          select: { id: true },
        })),
      );
    });
  return {
    standalone: (appointmentId, schedule, requestedById) =>
      !enabled && schedule
        ? guard({ appointmentId })
        : write((tx) => standalone(tx, appointmentId, schedule, requestedById)),
    preview: (eventId, schedule) =>
      !enabled
        ? Promise.resolve([])
        : read((tx) => preview(tx, eventId, schedule)),
    move: (eventId, schedule, requestedById) =>
      !enabled
        ? guard({ eventId })
        : write((tx) => move(tx, eventId, schedule, requestedById)),
    participants: (eventId) =>
      !enabled ? Promise.resolve([]) : read((tx) => participants(tx, eventId)),
    create: (eventId, schedule, requestedById, templateResourceIds = []) =>
      !enabled
        ? Promise.resolve()
        : write((tx) =>
            create(tx, eventId, schedule, {
              requestedById,
              templateResourceIds,
            }),
          ),
    cancel: (eventId) =>
      write(async (tx) => {
        await tx.booking.updateMany({
          where: { eventId, status: activeBooking },
          data: canceled,
        });
      }),
  };
}
