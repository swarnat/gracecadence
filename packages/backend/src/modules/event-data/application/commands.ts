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
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import { updateFields, validateValues } from "../domain/fields.js";
import type {
  DataContext,
  DataTransaction,
  EntryTransaction,
  TransactionPort,
  TypeTransaction,
} from "./ports.js";
import { canChangeType, presentData } from "./queries.js";
const updateTypeCommand = "event-types.update.v1";

function verifyRevision(previous: number, revision: number) {
  if (previous !== revision)
    throw UseCaseError.conflict(
      "Die Daten wurden inzwischen geändert. Bitte lade sie neu.",
    );
}
async function editableContext(
  tx: Pick<DataTransaction, "loadContext">,
  eventId: string,
) {
  const context = requireFound(await tx.loadContext(eventId));
  requireAllowed(context.canEdit);
  return context;
}
function verifyType(type: EventTypeDetails | null, input: EventValuesInput) {
  if (!type || type.id !== input.typeId)
    throw UseCaseError.conflict(
      "Der Veranstaltungstyp wurde inzwischen geändert. Bitte lade die Veranstaltung neu.",
    );
  verifyRevision(type.revision, input.typeRevision);
  return type;
}
function assertEntriesEnabled(type: EventTypeDetails | null) {
  if (!type?.entriesEnabled)
    throw UseCaseError.conflict(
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
  requireAllowed(actor.canManage);
  const request = parseInput(eventTypeCommand, command);
  return port.inTransaction(async (tx) => {
    const previous =
      request.name === updateTypeCommand
        ? requireFound(await tx.loadType(request.typeId))
        : null;
    if (previous && request.name === updateTypeCommand)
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
      throw UseCaseError.invalid("Wähle ein aktives Team für den Ablaufpunkt.");
    const data = {
      name: input.name,
      agendaTemplate,
      agendaBlocks,
      entriesEnabled: input.entriesEnabled ?? previous?.entriesEnabled ?? true,
      entryLabel: input.entryLabel ?? previous?.entryLabel ?? "Einträge",
      eventFields,
      entryFields,
    };
    return request.name === updateTypeCommand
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
  const request = parseInput(eventDataCommand, command);
  return port.inTransaction(async (tx) => {
    const context = await editableContext(tx, request.eventId);
    const { data } = context;
    if (request.name === "event-data.assign-type.v1") {
      const { typeId, revision } = request.input;
      verifyRevision(data?.revision ?? 0, revision);
      if ((data?.typeId ?? null) === typeId) return presentData(tx, context);
      if (!canChangeType(context))
        throw UseCaseError.conflict(
          "Für diese Veranstaltung sind bereits Daten erfasst. Der Typ bleibt zugeordnet.",
        );
      if (typeId && !(await tx.typeExists(typeId)))
        throw UseCaseError.notFound();
      await tx.assignType(request.eventId, typeId);
    } else {
      const current = requireFound(data);
      const type = verifyType(current.type, request.input);
      verifyRevision(current.revision, request.input.revision);
      await tx.saveValues(
        current.id,
        validateValues(type.eventFields, request.input.values, current.values),
      );
    }
    const updated: DataContext = requireFound(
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
  const request = parseInput(eventEntryCommand, command);
  return port.inTransaction(async (tx) => {
    const data = requireFound(
      (await editableContext(tx, request.eventId)).data,
    );
    if (
      request.name === "event-entries.archive.v1" ||
      request.name === "event-entries.restore.v1"
    ) {
      assertEntriesEnabled(data.type);
      const entry = requireFound(
        await tx.loadEntry(data.id, request.entryId, true),
      );
      verifyRevision(entry.revision, request.revision);
      const archive = request.name === "event-entries.archive.v1";
      if (!!entry.archivedAt === archive) return entry;
      return tx.setArchivedAt(entry.id, archive ? port.now() : null);
    }
    const type = verifyType(data.type, request.input);
    assertEntriesEnabled(type);
    const previous =
      request.name === "event-entries.update.v1"
        ? requireFound(await tx.loadEntry(data.id, request.entryId, false))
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
