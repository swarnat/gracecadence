import {
  catalogManager,
  changeEventGroup,
  changeVenue,
  type EventGroupTransaction,
  type VenueTransaction,
} from "@gemeinde/backend/events";
import type { EventGroup, Prisma, Venue } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { serializeEventGroup } from "../../event-view";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import { eventsWrite } from "./write";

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

async function changeGroup(
  deps: WriteDeps,
  actor: Actor,
  command: UseCaseInput<typeof changeEventGroup>,
) {
  const group = await changeEventGroup<EventGroup>(
    command,
    catalogManager(principal(actor), "eventGroup.manage"),
    {
      inTransaction: (work) =>
        eventsWrite(deps, actor, (tx) => work(eventGroups(tx))),
      now: () => new Date(),
    },
  );
  return serializeEventGroup(actor, group);
}

export function createPlanningCatalogCommands(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: WriteDeps = { db, auth, access };
  return {
    changeEventGroup: (
      actor: Actor,
      command: UseCaseInput<typeof changeEventGroup>,
    ) => changeGroup(deps, actor, command),
    changeVenue: (actor: Actor, command: UseCaseInput<typeof changeVenue>) =>
      changeVenue<Venue>(
        command,
        catalogManager(principal(actor), "venue.manage"),
        {
          inTransaction: (work) =>
            eventsWrite(deps, actor, (tx) => work(venues(tx))),
        },
      ),
  };
}
export type PlanningCatalogCommands = ReturnType<
  typeof createPlanningCatalogCommands
>;
