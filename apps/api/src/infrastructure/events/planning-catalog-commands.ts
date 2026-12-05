import {
  changeEventGroup,
  changeVenue,
  type EventGroupTransaction,
  type VenueTransaction,
} from "@gemeinde/backend/events";
import type { EventGroup, Prisma, Venue } from "@prisma/client";
import { allows, type Access } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { serializeEventGroup } from "../../event-view";
import type { PlanningCatalogCommands } from "../../planning-catalog-command";
import { verifyWriteActor } from "../../security";

async function campusExists(tx: Prisma.TransactionClient, id: string) {
  return !!(await tx.campus.findFirst({
    where: { id, archivedAt: null },
    select: { id: true },
  }));
}

function eventGroups(
  tx: Prisma.TransactionClient,
): EventGroupTransaction<EventGroup> {
  return {
    campusExists: (id) => campusExists(tx, id),
    find: (id) => tx.eventGroup.findUnique({ where: { id } }),
    create: (data) => tx.eventGroup.create({ data }),
    update: (id, data) => tx.eventGroup.update({ where: { id }, data }),
    setArchivedAt: (id, archivedAt) =>
      tx.eventGroup.update({ where: { id }, data: { archivedAt } }),
    async usedColors(campusId) {
      const groups = await tx.eventGroup.findMany({
        where: { campusId, archivedAt: null },
        select: { color: true },
      });
      return groups.map(({ color }) => color);
    },
    async hasEvents(eventGroupId, activeOnly) {
      return !!(await tx.event.findFirst({
        where: { eventGroupId, archivedAt: activeOnly ? null : undefined },
        select: { id: true },
      }));
    },
  };
}

function venues(tx: Prisma.TransactionClient): VenueTransaction<Venue> {
  return {
    campusExists: (id) => campusExists(tx, id),
    find: (id) => tx.venue.findUnique({ where: { id } }),
    create: (data) => tx.venue.create({ data }),
    update: (id, data) => tx.venue.update({ where: { id }, data }),
    async hasAppointments(venueId) {
      return !!(await tx.appointment.findFirst({
        where: { venueId },
        select: { id: true },
      }));
    },
  };
}

export function createPlanningCatalogCommands(
  db: Database,
  auth: Auth,
  access: Access,
): PlanningCatalogCommands {
  return {
    async changeEventGroup(actor, command) {
      const group = await changeEventGroup<EventGroup>(
        command,
        {
          simulation: actor.simulation,
          canManage: (campus) =>
            allows(actor.rights, "eventGroup.manage", campus),
        },
        {
          inTransaction: (work) =>
            db.writeOwned(
              "events",
              actor.personId,
              (tx) => work(eventGroups(tx)),
              verifyWriteActor(auth, access, actor),
            ),
          now: () => new Date(),
        },
      );
      return serializeEventGroup(actor, group);
    },
    changeVenue(actor, command) {
      return changeVenue<Venue>(
        command,
        {
          simulation: actor.simulation,
          canManage: (campus) => allows(actor.rights, "venue.manage", campus),
        },
        {
          inTransaction: (work) =>
            db.writeOwned(
              "events",
              actor.personId,
              (tx) => work(venues(tx)),
              verifyWriteActor(auth, access, actor),
            ),
        },
      );
    },
  };
}
