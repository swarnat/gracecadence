import {
  archiveStandaloneAppointment,
  createStandaloneAppointment,
  updateStandaloneAppointment,
  type StandaloneAppointmentPort,
  type StandaloneAppointmentTransaction,
} from "@gemeinde/backend/events";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { Prisma, Venue } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type {
  AppointmentCommands,
  StandaloneAppointmentView,
} from "../../appointment-command";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";

function transaction(
  tx: Prisma.TransactionClient,
  bookings: EventResourceBookings,
  actorId: string,
): StandaloneAppointmentTransaction<StandaloneAppointmentView, Venue> {
  return {
    async loadAppointment(id) {
      const appointment = await tx.appointment.findFirst({
        where: { id, archivedAt: null, event: null },
        select: { venue: true },
      });
      return appointment?.venue ?? null;
    },
    loadVenue: (id) => tx.venue.findFirst({ where: { id, archivedAt: null } }),
    async create(data, venue) {
      const appointment = await tx.appointment.create({ data });
      await bookings.standalone(appointment.id, data, actorId);
      return {
        ...appointment,
        venue,
        canEdit: true,
      };
    },
    async update(id, data, venue) {
      const previous = await tx.appointment.findUniqueOrThrow({
        where: { id },
      });
      const moved =
        previous.venueId !== data.venueId ||
        +previous.startsAt !== +data.startsAt ||
        +previous.endsAt !== +data.endsAt;
      if (moved) await bookings.standalone(id, data, actorId);
      return {
        ...(await tx.appointment.update({
          where: { id },
          data: {
            ...data,
            revision:
              moved || previous.title !== data.title
                ? { increment: 1 }
                : undefined,
          },
        })),
        venue,
        canEdit: true,
      };
    },
    async archive(id, archivedAt) {
      await bookings.standalone(id, null, actorId);
      await tx.appointment.update({ where: { id }, data: { archivedAt } });
    },
  };
}

export function createAppointmentCommands(
  db: Database,
  auth: Auth,
  access: Access,
  bookings: EventResourceBookings,
): AppointmentCommands {
  const port = (
    actor: Actor,
  ): StandaloneAppointmentPort<StandaloneAppointmentView, Venue> => ({
    now: () => new Date(),
    inTransaction: (work) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) => work(transaction(tx, bookings, actor.personId)),
        verifyWriteActor(auth, access, actor),
      ),
  });
  const commandActor = (actor: Actor) => ({
    simulation: actor.simulation,
    canEdit: ({ campusId }: { campusId: string }) =>
      allows(actor.rights, "calendar.edit", { campusId }),
  });
  return {
    create: (actor, command) =>
      createStandaloneAppointment(command, commandActor(actor), port(actor)),
    update: (actor, command) =>
      updateStandaloneAppointment(command, commandActor(actor), port(actor)),
    archive: (actor, command) =>
      archiveStandaloneAppointment(command, commandActor(actor), port(actor)),
  };
}
