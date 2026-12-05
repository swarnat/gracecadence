import type {
  EventDataQuery,
  EventDataView,
  EventOverview,
  EventType,
} from "@gemeinde/contracts/event-data";
import { UseCaseError } from "@gemeinde/foundation";
import type { Field, Values } from "../domain/fields.js";
import type {
  DataContext,
  DataRepository,
  Entry,
  EntryTransaction,
} from "./ports.js";

type Query<Name extends EventDataQuery["name"]> = Extract<
  EventDataQuery,
  { name: Name }
>;
type EntryLookup = Pick<EntryTransaction, "loadContext" | "loadEntry">;
const entryPageSize = 25;

export function requireEntry<T>(entry: T | null): T {
  if (entry === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return entry;
}

export function canChangeType({ data, canEdit }: DataContext) {
  return (
    canEdit && !data?.entryCount && !Object.keys(data?.values ?? {}).length
  );
}

function visibleValues(fields: Field[], values: Values, canEdit: boolean) {
  if (canEdit) return values;
  return Object.fromEntries(
    fields.flatMap(({ id, archived }) => {
      const value = values[id];
      return !archived && Object.hasOwn(values, id) && value !== undefined
        ? [[id, value] as const]
        : [];
    }),
  );
}

export async function presentData(
  port: DataRepository,
  context: DataContext,
): Promise<EventDataView> {
  const { data, canEdit } = context;
  const changeable = canChangeType(context);
  return {
    type: data?.type ?? null,
    values: visibleValues(
      data?.type?.eventFields ?? [],
      data?.values ?? {},
      canEdit,
    ),
    revision: data?.revision ?? 0,
    canEdit,
    canChangeType: changeable,
    types: changeable ? await port.listTypeOptions() : [],
  };
}

export function listEventTypes(
  _query: Query<"event-types.list.v1">,
  canManage: boolean,
  list: () => Promise<EventType[]>,
) {
  if (!canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return list();
}

export function listEventTypeAgendaTeams<Team>(
  _query: Query<"event-types.list-agenda-teams.v1">,
  canManage: boolean,
  list: () => Promise<Team[]>,
) {
  if (!canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return list();
}

export async function listEventOverview(
  query: Query<"event-data.list-overview.v1">,
  list: (
    filter: typeof query.filter,
  ) => Promise<{ eventId: string; fields: Field[]; values: Values }[]>,
): Promise<EventOverview[]> {
  return (await list(query.filter)).flatMap(({ eventId, fields, values }) => {
    const visible = fields.flatMap(({ id, label, kind, inList, archived }) => {
      const value = values[id];
      return !archived &&
        inList &&
        Object.hasOwn(values, id) &&
        value !== undefined
        ? [{ id, label, kind, value }]
        : [];
    });
    return visible.length ? [{ eventId, fields: visible }] : [];
  });
}

export async function getEventData(
  query: Query<"event-data.get.v1">,
  port: DataRepository,
) {
  return presentData(port, requireEntry(await port.loadContext(query.eventId)));
}

export async function listEventEntries(
  query: Query<"event-entries.list.v1">,
  port: Pick<DataRepository, "loadContext"> & {
    listEntries(
      dataId: string,
      selection: { archived: boolean; skip: number; take: number },
    ): Promise<Entry[]>;
  },
) {
  const { data, canEdit } = requireEntry(await port.loadContext(query.eventId));
  const archived = query.filter.archived === "true";
  if (archived && !canEdit) throw new UseCaseError("forbidden", "Forbidden");
  if (!data?.type?.entriesEnabled) return { entries: [], hasMore: false };
  const columns = new Set(
    data.type.entryFields
      .filter((field) => !field.archived && field.inList)
      .map((field) => field.id),
  );
  const records = await port.listEntries(data.id, {
    archived,
    skip: (Number(query.filter.page ?? 1) - 1) * entryPageSize,
    take: entryPageSize + 1,
  });
  return {
    entries: records.slice(0, entryPageSize).map((entry) => ({
      ...entry,
      values: Object.fromEntries(
        Object.entries(entry.values).filter(([id]) => columns.has(id)),
      ),
    })),
    hasMore: records.length > entryPageSize,
  };
}

export async function getEventEntry(
  query: Query<"event-entries.get.v1">,
  port: EntryLookup,
) {
  const { data, canEdit } = requireEntry(await port.loadContext(query.eventId));
  const enabled = requireEntry(data?.type?.entriesEnabled ? data : null);
  const entry = requireEntry(
    await port.loadEntry(enabled.id, query.entryId, canEdit),
  );
  return {
    ...entry,
    values: visibleValues(
      enabled.type?.entryFields ?? [],
      entry.values,
      canEdit,
    ),
  };
}
