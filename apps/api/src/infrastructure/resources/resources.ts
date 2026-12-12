import { Prisma } from "@prisma/client";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import {
  archiveResource,
  bookResource,
  bookingStatus,
  checkAvailability,
  decideBooking,
  listResourceBookings,
  listResources,
  saveResource,
  type ResourceActor,
  type ResourceStore,
  type ResourceUseCases,
} from "@gemeinde/backend/resources";

type Tx = Prisma.TransactionClient;
type Database = {
  readOwned<T>(owner: "resources", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "resources",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
};
type Ports = {
  verify(actor: AccountActor): () => Promise<void>;
  can(actor: AccountActor, ...args: Parameters<ResourceActor["can"]>): boolean;
  canEditEvent(
    actor: AccountActor,
    target: { campusId: string; eventGroupId: string },
  ): boolean;
  notify(
    key: string,
    message: { to: string; recipientId: string; subject: string; text: string },
  ): Promise<void>;
};

const activeBooking: Prisma.EnumBookingStateFilter = {
  in: ["REQUESTED", "CONFIRMED"],
};
const interval = (period: { startsAt: Date; endsAt: Date }) => ({
  startsAt: { lt: period.endsAt },
  endsAt: { gt: period.startsAt },
});

function store(tx: Tx, actor: AccountActor, ports: Ports): ResourceStore {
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
    async validate({ campusId, approvalGroupId, venueId }) {
      const campus = await tx.campus.findFirst({
        where: { id: campusId, archivedAt: null },
        select: { id: true },
      });
      if (!campus) return false;
      if (
        approvalGroupId &&
        !(await tx.group.findFirst({
          where: {
            id: approvalGroupId,
            state: "ACTIVE",
            OR: [{ campusId }, { campusId: null }],
          },
          select: { id: true },
        }))
      )
        return false;
      return (
        !venueId ||
        !!(await tx.venue.findFirst({
          where: { id: venueId, campusId, archivedAt: null },
          select: { id: true },
        }))
      );
    },
    async hasActiveBookings(resourceId, at) {
      return !!(await tx.booking.findFirst({
        where: { resourceId, status: activeBooking, endsAt: { gt: at } },
        select: { id: true },
      }));
    },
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
    async validateEvent(eventId, campusId) {
      const event = await tx.event.findFirst({
        where: {
          id: eventId,
          archivedAt: null,
          eventGroup: { campusId, archivedAt: null },
          appointment: { archivedAt: null },
        },
        select: { eventGroupId: true },
      });
      return !!event && ports.canEditEvent(actor, { campusId, ...event });
    },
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
    async notify(booking, resource) {
      if (!booking.requestedById) return;
      const person = await tx.person.findFirst({
        where: { id: booking.requestedById, archivedAt: null },
        select: { id: true, email: true },
      });
      if (!person?.email) return;
      const status = booking.status === "CONFIRMED" ? "bestätigt" : "abgelehnt";
      await ports.notify("booking:" + booking.id + ":" + booking.status, {
        to: person.email,
        recipientId: person.id,
        subject: "Buchung " + status + ": " + resource.name,
        text:
          "Deine Buchungsanfrage für „" +
          resource.name +
          "“ wurde " +
          status +
          "." +
          (booking.reason ? "\n\n" + booking.reason : ""),
      });
    },
  };
}

function translateBookingConflict(error: unknown): never {
  if (
    error instanceof Error &&
    (error.message.includes("Booking_confirmed_resource_period_excl") ||
      error.message.includes("23P01"))
  )
    throw new UseCaseError(
      "conflict",
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
  throw error;
}

function isRetryableApprovalAbort(error: unknown): boolean {
  // Prisma keeps the SQLSTATE in metadata for the transactional pg-boss query.
  if (error instanceof Prisma.PrismaClientKnownRequestError)
    return error.code === "P2010" && error.meta?.code === "40001";
  // Prisma 6 exposes the GiST deadlock code in the connector message.
  return (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    error.message.includes('QueryError(PostgresError { code: "40P01",')
  );
}

export function createResources(db: Database, ports: Ports): ResourceUseCases {
  const context = (actor: AccountActor): ResourceActor => ({
    ...actor,
    can: (...args) => ports.can(actor, ...args),
  });
  const read = <T>(
    actor: AccountActor,
    work: (repo: ResourceStore, who: ResourceActor) => Promise<T>,
  ) =>
    db.readOwned("resources", (tx) =>
      work(store(tx, actor, ports), context(actor)),
    );
  const write = <T>(
    actor: AccountActor,
    work: (repo: ResourceStore, who: ResourceActor) => Promise<T>,
  ) =>
    db
      .writeOwned(
        "resources",
        actor.personId,
        (tx) => work(store(tx, actor, ports), context(actor)),
        ports.verify(actor),
      )
      .catch(translateBookingConflict);
  return {
    options: (actor) =>
      db.readOwned("resources", async (tx) => {
        const campuses = (
          await tx.campus.findMany({
            where: { archivedAt: null },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          })
        ).filter(({ id }) =>
          ports.can(actor, "resource.manage", { campusId: id }),
        );
        if (!campuses.length) return { campuses: [], venues: [], groups: [] };
        const ids = campuses.map(({ id }) => id);
        const [venues, groups] = await Promise.all([
          tx.venue.findMany({
            where: { campusId: { in: ids }, archivedAt: null },
            select: { id: true, name: true, campusId: true },
            orderBy: { name: "asc" },
          }),
          tx.group.findMany({
            where: {
              state: "ACTIVE",
              OR: [{ campusId: { in: ids } }, { campusId: null }],
            },
            select: { id: true, name: true, campusId: true },
            orderBy: { name: "asc" },
          }),
        ]);
        return { campuses, venues, groups };
      }),
    save: (actor, input, id) =>
      write(actor, (repo, who) =>
        saveResource(repo, who, input, { id, now: new Date() }),
      ),
    archive: (actor, id) =>
      write(actor, (repo, who) => archiveResource(repo, who, id, new Date())),
    list: (actor, filter) =>
      read(actor, (repo, who) => listResources(repo, who, filter)),
    bookings: (actor, filter) =>
      read(actor, (repo, who) => listResourceBookings(repo, who, filter)),
    check: (actor, input) =>
      read(actor, (repo, who) => checkAvailability(repo, who, input)),
    book: (actor, input) =>
      write(actor, (repo, who) => bookResource(repo, who, input)),
    async decide(actor, id, input) {
      const writeDecision = () =>
        write(actor, (repo, who) => decideBooking(repo, who, id, input));
      try {
        return await writeDecision();
      } catch (error) {
        if (input.status !== "CONFIRMED" || !isRetryableApprovalAbort(error))
          throw error;
        // Re-run authorization and the overlap check in a fresh transaction.
        return writeDecision();
      }
    },
  };
}

export function createEventResourceBookings(
  db: Pick<Database, "readOwned"> & {
    joinOwnedWrite<T>(
      owner: "resources",
      work: (tx: Tx) => Promise<T>,
    ): Promise<T>;
  },
): import("@gemeinde/contracts/resources").EventResourceBookings {
  const venueRoom = (tx: Tx, venueId: string) =>
    tx.resource.findFirst({ where: { venueId, archivedAt: null } });
  const related = (tx: Tx, eventId: string) =>
    tx.booking.findMany({
      where: { eventId, status: activeBooking },
      include: { resource: true },
    });
  const conflict = async (
    tx: Tx,
    resourceId: string,
    eventId: string,
    period: { startsAt: Date; endsAt: Date },
  ) =>
    !!(await tx.booking.findFirst({
      where: {
        resourceId,
        status: "CONFIRMED",
        OR: [{ eventId: null }, { eventId: { not: eventId } }],
        ...interval(period),
      },
      select: { id: true },
    }));
  return {
    standalone: (appointmentId, schedule, requestedById) =>
      db.joinOwnedWrite("resources", async (tx) => {
        const existing = await tx.booking.findFirst({
          where: { appointmentId, eventId: null, status: activeBooking },
        });
        const room = schedule && (await venueRoom(tx, schedule.venueId));
        if (existing && existing.resourceId !== room?.id)
          await tx.booking.update({
            where: { id: existing.id },
            data: { status: "CANCELED" },
          });
        if (!room) return;
        const period = { startsAt: schedule.startsAt, endsAt: schedule.endsAt };
        const overlap = await tx.booking.findFirst({
          where: {
            resourceId: room.id,
            status: "CONFIRMED",
            id: existing ? { not: existing.id } : undefined,
            ...interval(period),
          },
          select: { id: true },
        });
        if (existing?.resourceId === room.id) {
          await tx.booking.update({
            where: { id: existing.id },
            data: {
              ...period,
              ...(overlap && {
                status: "REQUESTED",
                decidedById: null,
                decidedAt: null,
                reason: null,
              }),
            },
          });
        } else {
          await tx.booking.create({
            data: {
              ...period,
              appointmentId,
              resourceId: room.id,
              requestedById,
              origin: "VENUE",
              status: bookingStatus(room.mode, !!overlap),
            },
          });
        }
      }),
    preview: (eventId, schedule) =>
      db.readOwned("resources", async (tx) => {
        const existing = await related(tx, eventId);
        const room = await venueRoom(tx, schedule.venueId);
        const rows = await Promise.all(
          existing.map(async (booking) => ({
            resourceId: booking.resourceId,
            name: booking.resource.name,
            status: booking.status,
            conflict:
              (booking.origin !== "VENUE" || booking.resourceId === room?.id) &&
              (await conflict(tx, booking.resourceId, eventId, schedule)),
          })),
        );
        if (
          room &&
          !existing.some(({ resourceId }) => resourceId === room.id)
        ) {
          const occupied = await conflict(tx, room.id, eventId, schedule);
          rows.push({
            resourceId: room.id,
            name: room.name,
            status: bookingStatus(room.mode, occupied),
            conflict: occupied,
          });
        }
        return rows;
      }),
    move: (eventId, { venueId, startsAt, endsAt }, requestedById) =>
      db.joinOwnedWrite("resources", async (tx) => {
        const period = { startsAt, endsAt };
        const existing = await related(tx, eventId);
        const room = await venueRoom(tx, venueId);
        for (const booking of existing) {
          if (booking.origin === "VENUE" && booking.resourceId !== room?.id) {
            await tx.booking.update({
              where: { id: booking.id },
              data: { status: "CANCELED" },
            });
            continue;
          }
          const available = !(await tx.booking.findFirst({
            where: {
              resourceId: booking.resourceId,
              status: "CONFIRMED",
              id: { not: booking.id },
              ...interval(period),
            },
            select: { id: true },
          }));
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              ...period,
              ...(booking.status === "CONFIRMED" && !available
                ? {
                    status: "REQUESTED",
                    decidedById: null,
                    decidedAt: null,
                    reason: null,
                  }
                : {}),
            },
          });
        }
        if (
          room &&
          !existing.some(({ resourceId }) => resourceId === room.id)
        ) {
          const occupied = await conflict(tx, room.id, eventId, period);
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
      }),
    participants: (eventId) =>
      db.readOwned("resources", async (tx) => {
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
      }),
    create: (
      eventId,
      { venueId, startsAt, endsAt },
      requestedById,
      templateResourceIds = [],
    ) =>
      db.joinOwnedWrite("resources", async (tx) => {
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
          const period = { startsAt, endsAt };
          const overlap = await tx.booking.findFirst({
            where: {
              resourceId: resource.id,
              status: "CONFIRMED",
              ...interval(period),
            },
            select: { id: true },
          });
          await tx.booking.create({
            data: {
              resourceId: resource.id,
              eventId,
              appointmentId: event.appointmentId,
              ...period,
              requestedById,
              origin: templateResourceIds.includes(resource.id)
                ? "TEMPLATE"
                : "VENUE",
              status: templateResourceIds.includes(resource.id)
                ? "REQUESTED"
                : bookingStatus(resource.mode, overlap !== null),
            },
          });
        }
      }),
    cancel: (eventId) =>
      db.joinOwnedWrite("resources", async (tx) => {
        await tx.booking.updateMany({
          where: { eventId, status: activeBooking },
          data: { status: "CANCELED" },
        });
      }),
  };
}
