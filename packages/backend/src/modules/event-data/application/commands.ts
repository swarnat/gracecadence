import type { AgendaTemplate } from "@gemeinde/contracts/agenda";
import {
  eventDataCommand,
  eventEntryCommand,
  eventTypeCommand,
  type EventDataCommand,
  type EventEntryCommand,
  type EventTypeCommand,
  type EventTypeDetails,
  type EventValuesInput,
} from "@gemeinde/contracts/event-data";
import { UseCaseError } from "@gemeinde/foundation";
import { updateFields, validateValues } from "../domain/fields.js";
import type {
  DataContext,
  DataTransaction,
  EntryTransaction,
  TransactionPort,
  TypeTransaction,
} from "./ports.js";
import { canChangeType, presentData, requireEntry } from "./queries.js";

function verifyRevision(previous: number, revision: number) {
  if (previous !== revision)
    throw new UseCaseError(
      "conflict",
      "Die Daten wurden inzwischen geändert. Bitte lade sie neu.",
    );
}
function assertWritable(actor: { simulation: boolean }) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}
async function editableContext(
  tx: Pick<DataTransaction, "loadContext">,
  eventId: string,
) {
  const context = requireEntry(await tx.loadContext(eventId));
  if (!context.canEdit) throw new UseCaseError("forbidden", "Forbidden");
  return context;
}
function verifyType(type: EventTypeDetails | null, input: EventValuesInput) {
  if (!type || type.id !== input.typeId)
    throw new UseCaseError(
      "conflict",
      "Der Veranstaltungstyp wurde inzwischen geändert. Bitte lade die Veranstaltung neu.",
    );
  verifyRevision(type.revision, input.typeRevision);
  return type;
}
function assertEntriesEnabled(type: EventTypeDetails | null) {
  if (!type?.entriesEnabled)
    throw new UseCaseError(
      "conflict",
      "Dieser Veranstaltungstyp führt keine Einträge.",
    );
}

function newAgendaTeamIds(
  points: AgendaTemplate,
  previous: AgendaTemplate = [],
) {
  const previousTeams = new Set(previous.map(({ teamId }) => teamId));
  return points.flatMap(({ teamId }) =>
    teamId && !previousTeams.has(teamId) ? [teamId] : [],
  );
}

export async function changeEventType(
  command: EventTypeCommand,
  actor: { simulation: boolean; canManage: boolean },
  port: TransactionPort<TypeTransaction>,
) {
  assertWritable(actor);
  if (!actor.canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  const parsed = eventTypeCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    const previous =
      request.name === "event-types.update.v1"
        ? requireEntry(await tx.loadType(request.typeId))
        : null;
    if (previous && request.name === "event-types.update.v1")
      verifyRevision(previous.revision, request.input.revision);
    const { input } = request;
    const incomingEntryFields =
      input.entryFields ?? previous?.entryFields ?? [];
    const eventFields = updateFields(
      input.eventFields,
      previous?.eventFields ?? [],
      [...incomingEntryFields, ...(previous?.entryFields ?? [])],
    );
    const entryFields = updateFields(
      incomingEntryFields,
      previous?.entryFields ?? [],
      eventFields,
    );
    const agendaTemplate =
      input.agendaTemplate ?? previous?.agendaTemplate ?? [];
    const agendaBlocks = input.agendaBlocks ?? previous?.agendaBlocks ?? [];
    const newTeams = [
      ...new Set([
        ...newAgendaTeamIds(agendaTemplate, previous?.agendaTemplate),
        ...newAgendaTeamIds(agendaBlocks, previous?.agendaBlocks),
      ]),
    ];
    if (
      newTeams.length &&
      (await tx.countAgendaTeams(newTeams)) !== newTeams.length
    )
      throw new UseCaseError(
        "invalid",
        "Wähle ein aktives Team für den Ablaufpunkt.",
      );
    const data = {
      name: input.name,
      agendaTemplate,
      agendaBlocks,
      entriesEnabled: input.entriesEnabled ?? previous?.entriesEnabled ?? true,
      entryLabel: input.entryLabel ?? previous?.entryLabel ?? "Einträge",
      eventFields,
      entryFields,
    };
    return request.name === "event-types.update.v1"
      ? tx.updateType(request.typeId, data)
      : tx.createType(data);
  });
}

export async function changeEventData(
  command: EventDataCommand,
  actor: { simulation: boolean },
  port: TransactionPort<DataTransaction>,
) {
  assertWritable(actor);
  const parsed = eventDataCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    const context = await editableContext(tx, request.eventId);
    const { data } = context;
    if (request.name === "event-data.assign-type.v1") {
      const { typeId, revision } = request.input;
      verifyRevision(data?.revision ?? 0, revision);
      if ((data?.typeId ?? null) === typeId) return presentData(tx, context);
      if (!canChangeType(context))
        throw new UseCaseError(
          "conflict",
          "Für diese Veranstaltung sind bereits Daten erfasst. Der Typ bleibt zugeordnet.",
        );
      if (typeId && !(await tx.typeExists(typeId)))
        throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
      await tx.assignType(request.eventId, typeId);
    } else {
      const current = requireEntry(data);
      const type = verifyType(current.type, request.input);
      verifyRevision(current.revision, request.input.revision);
      await tx.saveValues(
        current.id,
        validateValues(type.eventFields, request.input.values, current.values),
      );
    }
    const updated: DataContext = requireEntry(
      await tx.loadContext(request.eventId),
    );
    return presentData(tx, updated);
  });
}

export async function changeEventEntry(
  command: EventEntryCommand,
  actor: { simulation: boolean },
  port: TransactionPort<EntryTransaction> & { now(): Date },
) {
  assertWritable(actor);
  const parsed = eventEntryCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    const data = requireEntry(
      (await editableContext(tx, request.eventId)).data,
    );
    if (
      request.name === "event-entries.archive.v1" ||
      request.name === "event-entries.restore.v1"
    ) {
      assertEntriesEnabled(data.type);
      const entry = requireEntry(
        await tx.loadEntry(data.id, request.entryId, true),
      );
      verifyRevision(entry.revision, request.revision);
      const archive = request.name === "event-entries.archive.v1";
      return !!entry.archivedAt === archive
        ? entry
        : tx.setArchivedAt(entry.id, archive ? port.now() : null);
    }
    const type = verifyType(data.type, request.input);
    assertEntriesEnabled(type);
    const previous =
      request.name === "event-entries.update.v1"
        ? requireEntry(await tx.loadEntry(data.id, request.entryId, false))
        : null;
    if (previous && request.name === "event-entries.update.v1")
      verifyRevision(previous.revision, request.input.revision);
    const entry = {
      title: request.input.title,
      values: validateValues(
        type.entryFields,
        request.input.values,
        previous?.values ?? {},
      ),
    };
    return previous
      ? tx.updateEntry(previous.id, entry)
      : tx.createEntry(data.id, entry);
  });
}
