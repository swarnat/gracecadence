import { parishTimeZone } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  BookingOccasion,
  ResourceActor,
  ResourceStore,
} from "@gemeinde/backend/resources";
import { bookingDetails, bookingRow } from "./booking-row";

export type Tx = Prisma.TransactionClient;
type Period = { startsAt: Date; endsAt: Date };

/** Adapter ports that app.ts wires in for the resource use cases. */
export type Ports = {
  verify(actor: AccountActor): () => Promise<void>;
  can(actor: AccountActor, ...args: Parameters<ResourceActor["can"]>): boolean;
  /** Whether the calendar or the group shows the occasion to the actor. */
  seesOccasion(actor: AccountActor, occasion: BookingOccasion): boolean;
  /** Finds the people that the actor may see. */
  visiblePeople(actor: AccountActor): Prisma.PersonWhereInput;
  /** Finds the memberships that the actor holds today. */
  ownMemberships(actor: AccountActor): Prisma.MembershipWhereInput;
  /** Whether the actor may know about the groups that grant rights. */
  seesUserGroups(actor: AccountActor): boolean;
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
type Details = ReturnType<typeof bookingDetails>;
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
  details: Details,
): Pick<
  ResourceStore,
  | "conflicts"
  | "createBooking"
  | "loadBooking"
  | "saveNote"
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
      return bookingRow(
        await tx.booking.create({
          data: { ...data, appointmentId: event?.appointmentId },
          include: details,
        }),
      );
    },
    async loadBooking(id) {
      const booking = await tx.booking.findUnique({
        where: { id },
        include: { ...details, resource: true },
      });
      return booking && bookingRow(booking);
    },
    async saveNote(id, data) {
      await tx.booking.update({ where: { id }, data });
    },
    async listBookings(ids, period, filter) {
      const rows = await tx.booking.findMany({
        where: {
          resourceId: { in: ids },
          ...interval(period),
          eventId: filter.eventId,
          status: filter.approvals === "true" ? "REQUESTED" : activeBooking,
        },
        include: details,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      });
      return rows.map(bookingRow);
    },
    recordDecision: async (id, { status, reason }, decidedById) =>
      bookingRow(
        await tx.booking.update({
          where: { id },
          data: {
            status,
            reason: reason ?? null,
            decidedById,
            decidedAt: new Date(),
          },
          include: details,
        }),
      ),
  };
}

function seriesRequests(
  tx: Tx,
  details: Details,
): Pick<ResourceStore, "openSeriesRequests"> {
  return {
    async openSeriesRequests(resourceIds, seriesIds, after) {
      const inSeries = { seriesId: { in: seriesIds } };
      const rows = await tx.booking.findMany({
        where: {
          resourceId: { in: resourceIds },
          status: "REQUESTED",
          endsAt: { gt: after },
          OR: [{ meeting: inSeries }, { appointment: inSeries }],
        },
        include: details,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      });
      return rows.map(bookingRow);
    },
  };
}

type Notified = Parameters<ResourceStore["notify"]>;

const bookingTime = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: parishTimeZone,
});
const decisionText = ({ status }: Notified[0]) =>
  status === "CONFIRMED" ? "bestätigt" : "abgelehnt";
/** A request can open again after a move; its next decision is a new mail. */
const decisionKey = ({ status, decidedAt }: Notified[0]) =>
  status + ":" + (decidedAt?.toISOString() ?? "");
const reasonText = ({ reason }: Notified[0]) => (reason ? "\n\n" + reason : "");

/** Sends a decision to the requester, if there is an address. */
async function notifyRequester(
  tx: Tx,
  ports: Ports,
  personId: string | null,
  mail: { key: string; subject: string; text: string },
) {
  if (!personId) return;
  const person = await tx.person.findFirst({
    where: { id: personId, archivedAt: null },
    select: { id: true, email: true },
  });
  if (!person?.email) return;
  await ports.notify(mail.key, {
    to: person.email,
    recipientId: person.id,
    subject: mail.subject,
    text: mail.text,
  });
}

function notices(
  tx: Tx,
  ports: Ports,
): Pick<ResourceStore, "notify" | "notifySeries"> {
  return {
    notify: (booking, { name }) =>
      notifyRequester(tx, ports, booking.requestedById, {
        key: `booking:${booking.id}:${decisionKey(booking)}`,
        subject: `Buchung ${decisionText(booking)}: ${name}`,
        text: `Deine Buchungsanfrage für „${name}“ wurde ${decisionText(booking)}.${reasonText(booking)}`,
      }),
    async notifySeries(bookings, { name }) {
      const requesters = new Set(
        bookings.map(({ requestedById }) => requestedById),
      );
      for (const personId of requesters) {
        const own = bookings.filter(
          ({ requestedById }) => requestedById === personId,
        );
        const [first] = own;
        if (!first) continue;
        const times = own.map(({ startsAt }) => bookingTime.format(startsAt));
        await notifyRequester(tx, ports, personId, {
          key: `booking:series:${first.id}:${decisionKey(first)}`,
          subject: `Buchungen ${decisionText(first)}: ${name}`,
          text: `Deine Buchungsanfragen für „${name}“ wurden ${decisionText(first)}.${reasonText(first)}\n\nTermine:\n${times.join("\n")}`,
        });
      }
    },
  };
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
  const details = bookingDetails(ports.ownMemberships(actor));
  return {
    ...resourceRecords(tx),
    ...bookingRecords(tx, details),
    ...seriesRequests(tx, details),
    lockBookings: (resourceId) => ports.lock("bookings:" + resourceId),
    validate: (resource) => validateResource(tx, resource),
    validateEvent: (eventId, campusId) =>
      validateEvent(tx, { actor, ports }, eventId, campusId),
    mayChoose: async (id) =>
      id === actor.personId ||
      !!(await tx.person.findFirst({
        where: { ...ports.visiblePeople(actor), id, archivedAt: null },
        select: idOnly,
      })),
    ...notices(tx, ports),
  };
}
