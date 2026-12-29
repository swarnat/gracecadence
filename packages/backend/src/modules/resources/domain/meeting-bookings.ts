import {
  bookingStatus,
  type BookingMode,
  type BookingStatus,
} from "./booking.js";

type Period = { startsAt: Date; endsAt: Date };
type ResourceConflict = Period & { resourceId: string };
/** A meeting; without a list it keeps the resources that it has booked. */
type MeetingSlot = Period & { meetingId: string; resourceIds?: string[] };
/** A booking of a meeting that was not canceled. */
export type HeldBooking = Period & {
  id: string;
  meetingId: string;
  resourceId: string;
  status: BookingStatus;
};
type NewBooking = Period &
  Pick<HeldBooking, "meetingId" | "resourceId" | "status">;
type BookableResource = {
  id: string;
  mode: BookingMode;
  archivedAt: Date | null;
};

const overlap = (a: Period, b: Period) =>
  a.startsAt < b.endsAt && a.endsAt > b.startsAt;
const samePeriod = (a: Period, b: Period) =>
  +a.startsAt === +b.startsAt && +a.endsAt === +b.endsAt;

/** The resources and periods that collide with confirmed bookings. */
export function bookingConflicts(
  resourceIds: readonly string[],
  periods: readonly Period[],
  occupied: readonly ResourceConflict[],
): ResourceConflict[] {
  return resourceIds.flatMap((resourceId) => {
    const taken = occupied.filter((entry) => entry.resourceId === resourceId);
    return periods
      .filter((period) => taken.some((entry) => overlap(entry, period)))
      .map(({ startsAt, endsAt }) => ({ resourceId, startsAt, endsAt }));
  });
}

/** A time and resource that needs a decision; `old` is its present booking. */
type OpenBooking = { slot: MeetingSlot; resourceId: string; old?: HeldBooking };

/** Sorts what a meeting has booked into given back, unchanged and open. */
function compareSlot(slot: MeetingSlot, own: readonly HeldBooking[]) {
  const wanted = new Set(
    slot.resourceIds ?? own.map(({ resourceId }) => resourceId),
  );
  const kept = own.filter(({ resourceId }) => wanted.has(resourceId));
  const open: OpenBooking[] = kept
    .filter((booking) => !samePeriod(booking, slot))
    .map((old) => ({ slot, resourceId: old.resourceId, old }));
  for (const { resourceId } of kept) wanted.delete(resourceId);
  for (const resourceId of wanted) open.push({ slot, resourceId });
  return {
    dropped: own.filter((booking) => !kept.includes(booking)),
    unchanged: kept.filter((booking) => samePeriod(booking, slot)),
    open,
  };
}

/**
 * Compares the bookings of meetings with the resources they need. A booking at
 * another time needs a new decision: a free resource without approval is
 * confirmed, everything else becomes a new request. A declined booking stays
 * declined until its meeting moves. Archived resources are never booked again.
 */
export function planMeetingBookings(
  slots: readonly MeetingSlot[],
  held: readonly HeldBooking[],
  resources: ReadonlyMap<string, BookableResource>,
  /** Confirmed bookings of anything else. */
  foreign: readonly ResourceConflict[],
) {
  const compared = slots.map((slot) =>
    compareSlot(
      slot,
      held.filter(({ meetingId }) => meetingId === slot.meetingId),
    ),
  );
  const occupied: ResourceConflict[] = [
    ...foreign,
    ...compared
      .flatMap(({ unchanged }) => unchanged)
      .filter(({ status }) => status === "CONFIRMED"),
  ];
  const cancel = compared.flatMap(({ dropped }) => dropped.map(({ id }) => id));
  const move: (Period & Pick<HeldBooking, "id" | "status">)[] = [];
  const create: NewBooking[] = [];
  for (const { slot, resourceId, old } of compared.flatMap(
    ({ open }) => open,
  )) {
    const resource = resources.get(resourceId);
    if (!resource || resource.archivedAt) {
      if (old) cancel.push(old.id);
      continue;
    }
    const period = { startsAt: slot.startsAt, endsAt: slot.endsAt };
    const taken = bookingConflicts([resourceId], [period], occupied).length > 0;
    const status = bookingStatus(resource.mode, taken);
    if (status === "CONFIRMED") occupied.push({ resourceId, ...period });
    if (old && (old.status === "REQUESTED" || old.status === status)) {
      move.push({ id: old.id, status, ...period });
      continue;
    }
    if (old) cancel.push(old.id);
    create.push({ meetingId: slot.meetingId, resourceId, status, ...period });
  }
  return { cancel, move, create };
}
