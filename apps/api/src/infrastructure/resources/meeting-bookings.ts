import {
  bookingConflicts,
  planMeetingBookings,
} from "@gemeinde/backend/resources";
import type {
  MeetingResourceBookings,
  MeetingSlot,
} from "@gemeinde/contracts/resources";
import type { Prisma } from "@prisma/client";
import {
  assertMovable,
  canceled,
  type BookingDatabase,
} from "./event-bookings";
import { activeBooking, interval, type Tx } from "./store";

type MeetingBookingDatabase = BookingDatabase & {
  lockUntilCommit(key: string): Promise<void>;
};
type Period = Pick<MeetingSlot, "startsAt" | "endsAt">;

const current = { status: { not: "CANCELED" } } as const;

const span = (periods: readonly Period[]): Period => ({
  startsAt: new Date(Math.min(...periods.map(({ startsAt }) => +startsAt))),
  endsAt: new Date(Math.max(...periods.map(({ endsAt }) => +endsAt))),
});

/** Confirmed bookings around the periods, without those of the meetings. */
function occupied(
  tx: Tx,
  resourceIds: string[],
  periods: readonly Period[],
  exceptMeetingIds: string[],
) {
  return tx.booking.findMany({
    where: {
      resourceId: { in: resourceIds },
      status: "CONFIRMED",
      ...interval(span(periods)),
      OR: [{ meetingId: null }, { meetingId: { notIn: exceptMeetingIds } }],
    },
    select: { resourceId: true, startsAt: true, endsAt: true },
  });
}

/** Who requested earlier bookings of the resource for the same series. */
async function seriesRequester(tx: Tx, meetingId: string, resourceId: string) {
  const meeting = await tx.meeting.findUniqueOrThrow({
    where: { id: meetingId },
    select: { seriesId: true },
  });
  if (!meeting.seriesId) return null;
  const earlier = await tx.booking.findFirst({
    where: {
      resourceId,
      requestedById: { not: null },
      meeting: { seriesId: meeting.seriesId },
    },
    select: { requestedById: true },
    orderBy: { startsAt: "desc" },
  });
  return earlier?.requestedById ?? null;
}

type BookingPlan = ReturnType<typeof planMeetingBookings>;

async function apply(
  tx: Tx,
  { cancel, move, create }: BookingPlan,
  requestedById: string | null,
) {
  const setStatus = (
    ids: string[],
    data: Prisma.BookingUpdateManyArgs["data"],
  ) =>
    ids.length
      ? tx.booking.updateMany({ where: { id: { in: ids } }, data })
      : undefined;
  await setStatus(cancel, canceled);
  // Confirmed bookings may take over each other's time, so all let go first.
  if (move.length > 1)
    await setStatus(
      move.map(({ id }) => id),
      { status: "REQUESTED" },
    );
  for (const { id, ...data } of move)
    await tx.booking.update({ where: { id }, data });
  for (const booking of create)
    await tx.booking.create({
      data: {
        ...booking,
        requestedById:
          requestedById ??
          (await seriesRequester(tx, booking.meetingId, booking.resourceId)),
      },
    });
}

async function sync(
  db: MeetingBookingDatabase,
  tx: Tx,
  slots: MeetingSlot[],
  requestedById: string | null,
) {
  const meetingIds = slots.map(({ meetingId }) => meetingId);
  const held = () =>
    tx.booking.findMany({
      where: { meetingId: { in: meetingIds }, ...current },
    });
  const resourceIds = [
    ...new Set([
      ...slots.flatMap((slot) => slot.resourceIds ?? []),
      ...(await held()).map(({ resourceId }) => resourceId),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  if (!resourceIds.length) return;
  // Always in the same order, so that two transactions never wait in a circle.
  for (const id of resourceIds) await db.lockUntilCommit("bookings:" + id);
  const resources = await tx.resource.findMany({
    where: { id: { in: resourceIds } },
  });
  // Read again: somebody may have decided while this waited for the lock.
  const bookings = (await held()).flatMap(({ meetingId, ...booking }) =>
    meetingId ? [{ ...booking, meetingId }] : [],
  );
  const plan = planMeetingBookings(
    slots,
    bookings,
    new Map(resources.map((resource) => [resource.id, resource])),
    await occupied(tx, resourceIds, slots, meetingIds),
  );
  await apply(tx, plan, requestedById);
}

/** Without the module, meetings only give bookings back or keep their time. */
async function guard(tx: Tx, slots: MeetingSlot[]) {
  const booked = await tx.booking.findMany({
    where: {
      meetingId: { in: slots.map(({ meetingId }) => meetingId) },
      status: activeBooking,
    },
  });
  const slotOf = new Map(slots.map((slot) => [slot.meetingId, slot]));
  const dropped: string[] = [];
  let moved = false;
  for (const { id, meetingId, resourceId, ...booking } of booked) {
    const slot = slotOf.get(meetingId ?? "");
    if (slot?.resourceIds && !slot.resourceIds.includes(resourceId))
      dropped.push(id);
    else if (
      +booking.startsAt !== Number(slot?.startsAt) ||
      +booking.endsAt !== Number(slot?.endsAt)
    )
      moved = true;
  }
  assertMovable(moved);
  if (dropped.length)
    await tx.booking.updateMany({
      where: { id: { in: dropped } },
      data: canceled,
    });
}

export function createMeetingResourceBookings(
  db: MeetingBookingDatabase,
  enabled: boolean,
): MeetingResourceBookings {
  const read = <T>(work: (tx: Tx) => Promise<T>) =>
    db.readOwned("resources", work);
  const cancelWhere = (where: Prisma.BookingWhereInput) =>
    db.joinOwnedWrite("resources", async (tx) => {
      await tx.booking.updateMany({
        where: { ...where, status: activeBooking },
        data: canceled,
      });
    });
  return {
    enabled,
    load: (ids) =>
      !enabled
        ? Promise.resolve([])
        : read((tx) =>
            tx.resource.findMany({
              where: { id: { in: ids }, archivedAt: null },
              select: { id: true, campusId: true, approvalGroupId: true },
            }),
          ),
    sync: (slots, requestedById) =>
      db.joinOwnedWrite("resources", (tx) =>
        enabled ? sync(db, tx, slots, requestedById) : guard(tx, slots),
      ),
    cancel: (meetingIds) => cancelWhere({ meetingId: { in: meetingIds } }),
    cancelGroup: (groupId, now) =>
      cancelWhere({ startsAt: { gt: now }, meeting: { groupId } }),
    conflicts: async (resourceIds, periods, exceptMeetingIds) =>
      !enabled || !periods.length
        ? []
        : read(async (tx) =>
            bookingConflicts(
              resourceIds,
              periods,
              await occupied(tx, resourceIds, periods, exceptMeetingIds),
            ),
          ),
  };
}
