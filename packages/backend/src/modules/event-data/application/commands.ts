import type { AgendaTemplate } from "@gemeinde/contracts/agenda";
import {
  eventDataCommand,
  eventEntryCommand,
  eventTypeCommand,
  type EventDataCommand,
  type EventEntryCommand,
  type EventField,
  type EventTypeCommand,
  type EventTypeDetails,
  type EventValuesInput,
} from "@gemeinde/contracts/event-data";
import {
  assertRevision,
  assertWritable,
  parishDay,
  parseInput,
  requireAllowed,
  requireFound,
  updateFields,
  UseCaseError,
  validateValues,
} from "@gemeinde/foundation";
import {
  assertFactFields,
  assertFactValues,
  newFactFields,
  suitsUnit,
} from "../domain/facts.js";
import type {
  DataContext,
  DataTransaction,
  EntryTransaction,
  TransactionPort,
  TypeTransaction,
} from "./ports.js";
import { canChangeType, presentData } from "./queries.js";
const updateTypeCommand = "event-types.update.v1";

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
  assertRevision(type.revision, input.typeRevision);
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

const germanDay = (at: Date) => parishDay(at).split("-").reverse().join(".");
/** How many events an error names; the rest is only counted. */
const namedEvents = 5;

/**
 * Checks fields that start to feed the reports: the kind must take fields, and
 * the numbers entered so far must suit it, because they count from now on.
 */
async function assertNewFacts(
  tx: TypeTransaction,
  fields: EventField[],
  typeId?: string,
) {
  if (!fields.length) return;
  const units = await tx.activeFactUnits(
    fields.flatMap(({ fact }) => (fact ? [fact.kindId] : [])),
  );
  if (fields.some(({ fact }) => fact && units.get(fact.kindId) !== fact.unit))
    throw UseCaseError.invalid("Wähle eine aktive Kennzahl.");
  const stored = typeId ? await tx.listValues(typeId) : [];
  for (const { id, label, fact } of fields) {
    const unsuitable = stored.filter(
      ({ values }) =>
        fact && values[id] !== undefined && !suitsUnit(fact.unit, values[id]),
    );
    if (!unsuitable.length) continue;
    const named = unsuitable
      .slice(0, namedEvents)
      .map(({ title, startsAt }) => `${title} (${germanDay(startsAt)})`);
    const more = unsuitable.length - named.length;
    throw UseCaseError.conflict(
      `Die bisherigen Werte von „${label}“ passen nicht zur Kennzahl. Berichtige zuerst: ${named.join(", ")}${more ? ` und ${String(more)} weitere` : ""}.`,
    );
  }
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
      assertRevision(previous.revision, request.input.revision);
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
    assertFactFields(eventFields, entryFields);
    await assertNewFacts(
      tx,
      newFactFields(eventFields, previous?.eventFields),
      previous?.id,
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
      assertRevision(data?.revision ?? 0, revision);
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
      assertRevision(current.revision, request.input.revision);
      const values = validateValues(
        type.eventFields,
        request.input.values,
        current.values,
      );
      assertFactValues(type.eventFields, values);
      await tx.saveValues(current.id, values);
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
      assertRevision(entry.revision, request.revision);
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
      assertRevision(previous.revision, request.input.revision);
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
