import {
  archiveStandaloneAppointment,
  createStandaloneAppointment,
  updateStandaloneAppointment,
  type StandaloneAppointmentPort,
  type StandaloneAppointmentTransaction,
  calendarEditor,
} from "@gemeinde/backend/events";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { Prisma, Venue } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type {
  AppointmentCommands,
  StandaloneAppointmentView,
} from "../../appointment-command";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { WriteDeps } from "../write-transaction";
import { eventsWrite } from "./write";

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

interface AppointmentDeps extends WriteDeps {
  readonly bookings: EventResourceBookings;
}

function port(
  deps: AppointmentDeps,
  actor: Actor,
): StandaloneAppointmentPort<StandaloneAppointmentView, Venue> {
  return {
    now: () => new Date(),
    inTransaction: (work) =>
      eventsWrite(deps, actor, (tx) =>
        work(transaction(tx, deps.bookings, actor.personId)),
      ),
  };
}

export function createAppointmentCommands(
  db: Database,
  auth: Auth,
  access: Access,
  bookings: EventResourceBookings,
): AppointmentCommands {
  const deps: AppointmentDeps = { db, auth, access, bookings };
  const editor = (actor: Actor) => calendarEditor(principal(actor));
  return {
    create: (actor, command) =>
      createStandaloneAppointment(command, editor(actor), port(deps, actor)),
    update: (actor, command) =>
      updateStandaloneAppointment(command, editor(actor), port(deps, actor)),
    archive: (actor, command) =>
      archiveStandaloneAppointment(command, editor(actor), port(deps, actor)),
  };
}
