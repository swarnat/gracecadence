import {
  eventDataPermissions,
  eventOpenPermissions,
} from "@gemeinde/contracts/access";
import {
  canEditEventData,
  changeEventData,
  changeEventEntry,
  changeEventType,
  getEventData,
  getEventEntry,
  listEventEntries,
  listEventOverview,
  listEventTypes,
  listEventTypeAgendaTeams,
  eventDataActor,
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
import { eventWhere, principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import { activeEvents, eventPeriod } from "../../event-view";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import { createFactUseCases, eventLabel, latestFirst } from "./facts";
import { eventDataWrite } from "./write";

import { UseCaseError } from "@gemeinde/foundation";
function visibleType(row: unknown, enabled: boolean) {
  const type = eventType.parse(row);
  return enabled ? type : { ...type, agendaTemplate: [], agendaBlocks: [] };
}
const capabilities = (actor: Actor) => eventDataActor(principal(actor));
const byName = { name: "asc" } as const;

/** Settings managers see every visible event, others only events with data rights. */
function dataWhere(actor: Actor) {
  return eventWhere(
    actor,
    ...(capabilities(actor).canManage
      ? eventOpenPermissions
      : eventDataPermissions),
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
      const data = event.customData;
      return {
        canEdit: canEditEventData(principal(actor), target),
        data: data && {
          id: data.id,
          typeId: data.typeId,
          type: data.type ? eventTypeDetails.parse(data.type) : null,
          values: customValues.parse(data.values),
          filled: data.filled,
          revision: data.revision,
          entryCount: data._count.entries,
        },
      };
    },
    listTypeOptions: () =>
      db.eventType.findMany({
        select: { id: true, name: true },
        orderBy: byName,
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
    async activeFactUnits(ids) {
      const kinds = await tx.factKind.findMany({
        where: { id: { in: ids }, archivedAt: null },
      });
      return new Map(kinds.map(({ id, unit }) => [id, unit]));
    },
    async listValues(typeId) {
      const rows = await tx.eventCustomData.findMany({
        // Nobody can correct archived events, and no report counts them.
        where: { typeId, event: activeEvents },
        select: { values: true, event: { select: eventLabel } },
        orderBy: { event: latestFirst },
      });
      return rows.map(({ values, event }) => ({
        title: event.appointment.title,
        startsAt: event.appointment.startsAt,
        values: customValues.parse(values),
      }));
    },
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
        update: { typeId, filled: false, revision: { increment: 1 } },
      });
    },
    async saveValues(id, values) {
      await tx.eventCustomData.update({
        where: { id },
        data: { values, filled: true, revision: { increment: 1 } },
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

type OverviewSelection = Parameters<Parameters<typeof listEventOverview>[1]>[0];
type EntryPage = Parameters<
  Parameters<typeof listEventEntries>[1]["listEntries"]
>[1];

/** The port of an event data write: its clock and transaction. */
function port<Tx>(
  deps: WriteDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
) {
  return {
    now: () => new Date(),
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      eventDataWrite(deps, actor, (tx) => work(transaction(tx))),
  };
}

const reads = (db: Database) => db.readClient("event-data");

async function listTypes(db: Database, enabled: boolean) {
  const rows = await reads(db).eventType.findMany({ orderBy: byName });
  return rows.map((row) => visibleType(row, enabled));
}

function listAgendaTeams(db: Database, enabled: boolean) {
  if (!enabled) throw UseCaseError.notFound();
  return reads(db).group.findMany({
    where: agendaTeamFilter,
    select: { id: true, name: true, campus: { select: { name: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

async function overview(
  db: Database,
  actor: Actor,
  selection: OverviewSelection,
) {
  const records = await reads(db).event.findMany({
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
        select: { values: true, type: { select: { eventFields: true } } },
      },
    },
  });
  return records.flatMap(({ id, customData }) =>
    customData?.type
      ? [
          {
            eventId: id,
            values: customValues.parse(customData.values),
            fields: eventField.array().parse(customData.type.eventFields),
          },
        ]
      : [],
  );
}

async function entryPage(
  db: Database,
  dataId: string,
  { archived, offset, limit }: EntryPage,
) {
  const rows = await reads(db).eventCustomEntry.findMany({
    where: { dataId, archivedAt: archived ? { not: null } : null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: limit,
  });
  return rows.map(entry);
}

export function createEventDataUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  enabled: boolean,
) {
  const deps: WriteDeps = { db, auth, access };
  return {
    facts: createFactUseCases(deps),
    changeType: (
      actor: Actor,
      command: UseCaseInput<typeof changeEventType>,
    ) => {
      if (
        !enabled &&
        (command.input.agendaTemplate || command.input.agendaBlocks)
      )
        throw UseCaseError.notFound();
      return changeEventType(
        command,
        capabilities(actor),
        port(deps, actor, types),
      ).then((row) => visibleType(row, enabled));
    },
    changeData: (actor: Actor, command: UseCaseInput<typeof changeEventData>) =>
      changeEventData(
        command,
        actor,
        port(deps, actor, (tx) => dataTransaction(tx, actor)),
      ),
    changeEntry: (
      actor: Actor,
      command: UseCaseInput<typeof changeEventEntry>,
    ) =>
      changeEventEntry(
        command,
        actor,
        port(deps, actor, (tx) => entries(tx, actor)),
      ),
    listAgendaTeams: (
      actor: Actor,
      query: UseCaseInput<typeof listEventTypeAgendaTeams>,
    ) =>
      listEventTypeAgendaTeams(query, capabilities(actor).canManage, () =>
        listAgendaTeams(db, enabled),
      ),
    listTypes: (actor: Actor, query: UseCaseInput<typeof listEventTypes>) =>
      listEventTypes(query, capabilities(actor).canManage, () =>
        listTypes(db, enabled),
      ),
    listOverview: (
      actor: Actor,
      query: UseCaseInput<typeof listEventOverview>,
    ) =>
      listEventOverview(query, (selection) => overview(db, actor, selection)),
    getData: (actor: Actor, query: UseCaseInput<typeof getEventData>) =>
      getEventData(query, dataRepository(reads(db), actor)),
    listEntries: (actor: Actor, query: UseCaseInput<typeof listEventEntries>) =>
      listEventEntries(query, {
        loadContext: (id) => dataRepository(reads(db), actor).loadContext(id),
        listEntries: (dataId, page) => entryPage(db, dataId, page),
      }),
    getEntry: (actor: Actor, query: UseCaseInput<typeof getEventEntry>) =>
      getEventEntry(query, entryLookup(reads(db), actor)),
  };
}
export type EventDataUseCases = ReturnType<typeof createEventDataUseCases>;
