import type {
  EventDataQuery,
  EventDataView,
  EventField,
  EventOverview,
  EventType,
} from "@gemeinde/contracts/event-data";
import {
  pageWindow,
  requireAllowed,
  requireFound,
  slicePage,
  UseCaseError,
  type FormValues,
} from "@gemeinde/foundation";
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

export function canChangeType({ data, canEdit }: DataContext) {
  return (
    canEdit && !data?.entryCount && !Object.keys(data?.values ?? {}).length
  );
}

function visibleValues(
  fields: EventField[],
  values: FormValues,
  canEdit: boolean,
) {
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
    filled: data?.filled ?? false,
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
  requireAllowed(canManage);
  return list();
}

export function listEventTypeAgendaTeams<Team>(
  _query: Query<"event-types.list-agenda-teams.v1">,
  canManage: boolean,
  list: () => Promise<Team[]>,
) {
  requireAllowed(canManage);
  return list();
}

export async function listEventOverview(
  query: Query<"event-data.list-overview.v1">,
  list: (
    filter: typeof query.filter,
  ) => Promise<{ eventId: string; fields: EventField[]; values: FormValues }[]>,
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
  return presentData(port, requireFound(await port.loadContext(query.eventId)));
}

export async function listEventEntries(
  query: Query<"event-entries.list.v1">,
  port: Pick<DataRepository, "loadContext"> & {
    listEntries(
      dataId: string,
      selection: { archived: boolean; offset: number; limit: number },
    ): Promise<Entry[]>;
  },
) {
  const { data, canEdit } = requireFound(await port.loadContext(query.eventId));
  const archived = query.filter.archived === "true";
  if (archived && !canEdit) throw UseCaseError.forbidden();
  if (!data?.type?.entriesEnabled) return { entries: [], hasMore: false };
  const columns = new Set(
    data.type.entryFields
      .filter((field) => !field.archived && field.inList)
      .map((field) => field.id),
  );
  const page = Number(query.filter.page ?? 1);
  const records = await port.listEntries(data.id, {
    archived,
    ...pageWindow((page - 1) * entryPageSize, entryPageSize),
  });
  const { items, hasMore } = slicePage(records, entryPageSize);
  return {
    entries: items.map((entry) => ({
      ...entry,
      values: Object.fromEntries(
        Object.entries(entry.values).filter(([id]) => columns.has(id)),
      ),
    })),
    hasMore,
  };
}

export async function getEventEntry(
  query: Query<"event-entries.get.v1">,
  port: EntryLookup,
) {
  const { data, canEdit } = requireFound(await port.loadContext(query.eventId));
  const enabled = requireFound(data?.type?.entriesEnabled ? data : null);
  const entry = requireFound(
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
