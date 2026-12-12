import {
  changeEventData,
  changeEventEntry,
  changeEventType,
  getEventData,
  getEventEntry,
  listEventEntries,
  listEventOverview,
  listEventTypes,
  listEventTypeAgendaTeams,
  type DataRepository,
  type DataTransaction,
  type EntryTransaction,
  type TypeTransaction,
} from "@gemeinde/backend/event-data";
import {
  customValues,
  eventField,
  eventType,
  eventTypeDetails,
} from "@gemeinde/contracts/event-data";
import type { EventCustomEntry, Prisma } from "@prisma/client";
import {
  allows,
  eventDataVisibility,
  eventVisibility,
  eventWhere,
  type Access,
  type Actor,
} from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { EventDataUseCases } from "../../event-data-use-cases";
import { activeEvents, eventPeriod } from "../../event-view";
import { verifyWriteActor } from "../../security";

function dataWhere(actor: Actor) {
  return eventWhere(
    actor,
    ...(allows(actor.rights, "settings.manage")
      ? eventVisibility
      : eventDataVisibility),
  );
}
function dataRepository(db: DatabaseReadClient, actor: Actor): DataRepository {
  return {
    async loadContext(id) {
      const event = await db.event.findFirst({
        where: { id, ...activeEvents, ...dataWhere(actor) },
        select: {
          eventGroupId: true,
          eventGroup: { select: { campusId: true } },
          customData: {
            include: { type: true, _count: { select: { entries: true } } },
          },
        },
      });
      if (!event) return null;
      const target = {
        eventGroupId: event.eventGroupId,
        campusId: event.eventGroup.campusId,
      };
      const canEdit =
        !actor.simulation &&
        (allows(actor.rights, "settings.manage") ||
          allows(actor.rights, "event.data.edit", target));
      const data = event.customData;
      return {
        canEdit,
        data: data && {
          id: data.id,
          typeId: data.typeId,
          type: data.type ? eventTypeDetails.parse(data.type) : null,
          values: customValues.parse(data.values),
          revision: data.revision,
          entryCount: data._count.entries,
        },
      };
    },
    listTypeOptions: () =>
      db.eventType.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
  };
}

const agendaTeamFilter = {
  state: "ACTIVE",
  type: { purpose: "TEAM" },
} as const;

function types(tx: Prisma.TransactionClient): TypeTransaction {
  return {
    countAgendaTeams: (ids) =>
      tx.group.count({ where: { ...agendaTeamFilter, id: { in: ids } } }),
    async loadType(id) {
      const row = await tx.eventType.findUnique({ where: { id } });
      return row && eventType.parse(row);
    },
    async createType(data) {
      return eventType.parse(await tx.eventType.create({ data }));
    },
    async updateType(id, data) {
      return eventType.parse(
        await tx.eventType.update({
          where: { id },
          data: { ...data, revision: { increment: 1 } },
        }),
      );
    },
  };
}

function dataTransaction(
  tx: Prisma.TransactionClient,
  actor: Actor,
): DataTransaction {
  return {
    ...dataRepository(tx, actor),
    async typeExists(id) {
      return !!(await tx.eventType.findUnique({
        where: { id },
        select: { id: true },
      }));
    },
    async assignType(eventId, typeId) {
      await tx.eventCustomData.upsert({
        where: { eventId },
        create: { eventId, typeId, revision: 1 },
        update: { typeId, revision: { increment: 1 } },
      });
    },
    async saveValues(id, values) {
      await tx.eventCustomData.update({
        where: { id },
        data: { values, revision: { increment: 1 } },
      });
    },
  };
}

function entry({
  id,
  title,
  values,
  revision,
  createdAt,
  archivedAt,
}: EventCustomEntry) {
  return {
    id,
    title,
    values: customValues.parse(values),
    revision,
    createdAt,
    archivedAt,
  };
}

function entryLookup(
  db: DatabaseReadClient,
  actor: Actor,
): Pick<EntryTransaction, "loadEntry" | "loadContext"> {
  const repository = dataRepository(db, actor);
  return {
    loadContext: repository.loadContext.bind(repository),
    async loadEntry(dataId, id, includeArchived) {
      const row = await db.eventCustomEntry.findFirst({
        where: { id, dataId, archivedAt: includeArchived ? undefined : null },
      });
      return row && entry(row);
    },
  };
}

function entries(tx: Prisma.TransactionClient, actor: Actor): EntryTransaction {
  return {
    ...entryLookup(tx, actor),
    async createEntry(dataId, data) {
      return entry(
        await tx.eventCustomEntry.create({ data: { dataId, ...data } }),
      );
    },
    async updateEntry(id, data) {
      return entry(
        await tx.eventCustomEntry.update({
          where: { id },
          data: { ...data, revision: { increment: 1 } },
        }),
      );
    },
    async setArchivedAt(id, archivedAt) {
      return entry(
        await tx.eventCustomEntry.update({
          where: { id },
          data: { archivedAt, revision: { increment: 1 } },
        }),
      );
    },
  };
}

export function createEventDataUseCases(
  db: Database,
  auth: Auth,
  access: Access,
): EventDataUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      now: () => new Date(),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "event-data",
          actor.personId,
          (tx) => work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  const canManage = (actor: Actor) => allows(actor.rights, "settings.manage");

  return {
    changeType: (actor, command) =>
      changeEventType(
        command,
        { simulation: actor.simulation, canManage: canManage(actor) },
        port(actor, types),
      ),
    changeData: (actor, command) =>
      changeEventData(
        command,
        actor,
        port(actor, (tx) => dataTransaction(tx, actor)),
      ),
    changeEntry: (actor, command) =>
      changeEventEntry(
        command,
        actor,
        port(actor, (tx) => entries(tx, actor)),
      ),
    listAgendaTeams: (actor, query) =>
      listEventTypeAgendaTeams(query, canManage(actor), () =>
        db.readClient("event-data").group.findMany({
          where: agendaTeamFilter,
          select: { id: true, name: true, campus: { select: { name: true } } },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ),
    listTypes: (actor) =>
      listEventTypes(
        { name: "event-types.list.v1" },
        canManage(actor),
        async () =>
          (
            await db
              .readClient("event-data")
              .eventType.findMany({ orderBy: { name: "asc" } })
          ).map((row) => eventType.parse(row)),
      ),
    listOverview: (actor, filter) =>
      listEventOverview(
        { name: "event-data.list-overview.v1", filter },
        async (selection) => {
          const records = await db.readClient("event-data").event.findMany({
            where: {
              ...activeEvents,
              ...dataWhere(actor),
              eventGroupId: selection.eventGroupId,
              appointment: eventPeriod(selection),
              customData: { typeId: { not: null } },
            },
            select: {
              id: true,
              customData: {
                select: {
                  values: true,
                  type: { select: { eventFields: true } },
                },
              },
            },
          });
          return records.flatMap(({ id, customData }) =>
            customData?.type
              ? [
                  {
                    eventId: id,
                    values: customValues.parse(customData.values),
                    fields: eventField
                      .array()
                      .parse(customData.type.eventFields),
                  },
                ]
              : [],
          );
        },
      ),
    getData: (actor, eventId) =>
      getEventData(
        { name: "event-data.get.v1", eventId },
        dataRepository(db.readClient("event-data"), actor),
      ),
    listEntries: (actor, eventId, filter) =>
      listEventEntries(
        { name: "event-entries.list.v1", eventId, filter },
        {
          loadContext: (id) =>
            dataRepository(db.readClient("event-data"), actor).loadContext(id),
          async listEntries(dataId, { archived, offset, limit }) {
            const rows = await db
              .readClient("event-data")
              .eventCustomEntry.findMany({
                where: { dataId, archivedAt: archived ? { not: null } : null },
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                skip: offset,
                take: limit,
              });
            return rows.map(entry);
          },
        },
      ),
    getEntry: (actor, eventId, entryId) =>
      getEventEntry(
        { name: "event-entries.get.v1", eventId, entryId },
        entryLookup(db.readClient("event-data"), actor),
      ),
  };
}
