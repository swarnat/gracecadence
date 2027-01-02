import {
  changeFactKind,
  eventDataActor,
  listFactKinds,
  listMissingFacts,
  type FactKindTransaction,
} from "@gemeinde/backend/event-data";
import { eventOpenPermissions } from "@gemeinde/contracts/access";
import {
  customValues,
  eventField,
  type FactKindCommand,
  type FactKindsListQuery,
  type MissingFactsListQuery,
} from "@gemeinde/contracts/event-data";
import { days } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { eventWhere, principal, type Actor } from "../../access";
import type { Database } from "../../database";
import { activeEvents } from "../../event-view";
import type { WriteDeps } from "../write-transaction";
import { eventDataWrite } from "./write";

/** What names an event in a list, and the order of such lists. */
export const eventLabel = {
  appointment: { select: { title: true, startsAt: true } },
} as const;
export const latestFirst = { appointment: { startsAt: "desc" } } as const;
/** How far back missing numbers are asked for. */
const missingFactDays = 365;

function factKinds(tx: Prisma.TransactionClient): FactKindTransaction {
  return {
    exists: async (id) => (await tx.factKind.count({ where: { id } })) > 0,
    create: (data) => tx.factKind.create({ data }),
    update: (id, { name, archived }) =>
      tx.factKind.update({
        where: { id },
        data: {
          name,
          ...(archived !== undefined && {
            archivedAt: archived ? new Date() : null,
          }),
        },
      }),
  };
}

/** Past events with a type that the actor may fill in. */
async function editableEvents(db: Database, actor: Actor) {
  const now = new Date();
  const { canManage } = eventDataActor(principal(actor));
  const rows = await db.readClient("event-data").event.findMany({
    where: {
      AND: [
        eventWhere(
          actor,
          ...(canManage
            ? eventOpenPermissions
            : (["event.data.edit"] as const)),
        ),
        // The form opens for these only.
        activeEvents,
      ],
      appointment: {
        startsAt: { gte: new Date(+now - days(missingFactDays)), lte: now },
      },
      customData: { typeId: { not: null } },
    },
    select: {
      id: true,
      ...eventLabel,
      customData: {
        select: { values: true, type: { select: { eventFields: true } } },
      },
    },
    orderBy: latestFirst,
  });
  return rows.map(({ id, appointment, customData }) => ({
    id,
    ...appointment,
    values: customValues.parse(customData?.values ?? {}),
    fields: eventField.array().parse(customData?.type?.eventFields ?? []),
  }));
}

export const createFactUseCases = (deps: WriteDeps) => ({
  changeKind: (actor: Actor, command: FactKindCommand) =>
    changeFactKind(principal(actor), command, {
      inTransaction: (work) =>
        eventDataWrite(deps, actor, (tx) => work(factKinds(tx))),
    }),
  listKinds: (actor: Actor, query: FactKindsListQuery) =>
    listFactKinds(principal(actor), query, () =>
      deps.db
        .readClient("event-data")
        .factKind.findMany({ orderBy: { name: "asc" } }),
    ),
  listMissing: (actor: Actor, query: MissingFactsListQuery) =>
    listMissingFacts(query, {
      listEditableEvents: () => editableEvents(deps.db, actor),
    }),
});
