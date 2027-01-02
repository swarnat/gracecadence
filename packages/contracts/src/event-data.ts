import { z } from "zod";
import { agendaTemplate } from "./agenda.js";
import { eventQuery } from "./events.js";
import { archiveDate, id, instant, name, revision } from "./scalars.js";
const archived = z.object({ archived: z.boolean() });
const idParam = z.object({ id });
const boolQuery = z.enum(["true", "false"]).optional();

export const eventFieldKind = z.enum([
  "TEXT",
  "NOTE",
  "NUMBER",
  "DATE",
  "YES_NO",
  "CHOICE",
]);
/** What a number of an event counts; fixed once the kind exists. */
export const factUnit = z.enum(["COUNT", "EURO"]);
/**
 * A number that the reports add up over all event types, such as visitors. An
 * archived kind still counts but takes no more fields.
 */
export const factKind = z.object({
  id,
  name,
  unit: factUnit,
  archivedAt: archiveDate,
});
/** The kinds that the seed creates. */
export const defaultFactKinds = [
  { name: "Besucher", unit: "COUNT" },
  { name: "Kollekte", unit: "EURO" },
] as const;
export const factKindInput = factKind.pick({ name: true, unit: true });
export const factKindUpdate = z.object({
  name: name.optional(),
  archived: z.boolean().optional(),
});
/** Past events of the last year without a number that the reports need. */
export const missingFacts = z.object({
  entries: z
    .object({
      id,
      title: name,
      startsAt: instant,
      /** The fields to fill in. */
      labels: z.string().array(),
    })
    .array(),
  hasMore: z.boolean(),
});
/** A field that people define themselves; its `id` and `kind` stay fixed. */
export const formField = z.object({
  id,
  label: name,
  kind: eventFieldKind,
  required: z.boolean(),
  archived: z.boolean(),
  options: z.string().trim().min(1).max(100).array().max(30),
  /** Fills in new forms; whoever answers can change or clear it. */
  defaultValue: z
    .union([z.string().trim().min(1).max(5000), z.number(), z.boolean()])
    .optional(),
});
export const eventField = formField.extend({
  inList: z.boolean(),
  /** The kind that the numbers of this field count for. */
  fact: z.object({ kindId: id, unit: factUnit }).optional(),
});
export const eventTypeInput = z.object({
  name,
  entriesEnabled: z.boolean().optional(),
  entryLabel: name.optional(),
  agendaTemplate: agendaTemplate.optional(),
  agendaBlocks: agendaTemplate.optional(),
  eventFields: eventField.array(),
  entryFields: eventField.array().optional(),
});
export const eventType = eventTypeInput.extend({
  id,
  revision,
  agendaTemplate,
  agendaBlocks: agendaTemplate,
  entriesEnabled: z.boolean(),
  entryLabel: name,
  entryFields: eventField.array(),
});
export const eventTypeUpdate = eventTypeInput.extend({ revision });
export const customValue = z.union([
  z.string().max(5000),
  z.number(),
  z.boolean(),
]);
export const customValues = z.record(id, customValue);
export const customValuesInput = z.record(id, customValue.nullable());
export const eventTypeDetails = eventType.omit({
  agendaTemplate: true,
  agendaBlocks: true,
});
export type EventTypeDetails = z.infer<typeof eventTypeDetails>;
export const eventData = z.object({
  type: eventTypeDetails.nullable(),
  values: customValues,
  /** Whether the values were saved before; until then default values apply. */
  filled: z.boolean(),
  revision,
  canEdit: z.boolean(),
  canChangeType: z.boolean(),
  types: z.array(z.object({ id, name })),
});
export const eventTypeAssignment = z.object({
  typeId: id.nullable(),
  revision,
});
export const eventValuesInput = z.object({
  typeId: id,
  typeRevision: revision,
  values: customValuesInput,
});
export const eventDataUpdate = eventValuesInput.extend({ revision });
export const eventEntryInput = eventValuesInput.extend({ title: name });
export const eventEntryUpdate = eventEntryInput.extend({ revision });
export const eventEntryArchive = archived.extend({ revision });
export const eventEntryParam = idParam.extend({ entryId: id });
export const eventEntry = z.object({
  id,
  title: name,
  values: customValues,
  revision,
  createdAt: instant,
  archivedAt: archiveDate,
});
export const eventEntryQuery = z.object({
  archived: boolQuery,
  page: z
    .string()
    .regex(/^[1-9]\d{0,4}$/)
    .optional(),
});
export const eventEntryPage = z.object({
  entries: eventEntry.array(),
  hasMore: z.boolean(),
});
export const eventDataOverview = z.object({
  eventId: id,
  fields: z.array(
    eventField
      .pick({ id: true, label: true, kind: true })
      .extend({ value: customValue }),
  ),
});

export const eventTypesCreateCommand = z.object({
  name: z.literal("event-types.create.v1"),
  input: eventTypeInput,
});
export const eventTypesUpdateCommand = z.object({
  name: z.literal("event-types.update.v1"),
  typeId: id,
  input: eventTypeUpdate,
});
export const eventTypeCommand = z.discriminatedUnion("name", [
  eventTypesCreateCommand,
  eventTypesUpdateCommand,
]);

export const eventDataAssignTypeCommand = z.object({
  name: z.literal("event-data.assign-type.v1"),
  eventId: id,
  input: eventTypeAssignment,
});
export const eventDataSaveValuesCommand = z.object({
  name: z.literal("event-data.save-values.v1"),
  eventId: id,
  input: eventDataUpdate,
});
export const eventDataCommand = z.discriminatedUnion("name", [
  eventDataAssignTypeCommand,
  eventDataSaveValuesCommand,
]);

export const eventEntriesCreateCommand = z.object({
  name: z.literal("event-entries.create.v1"),
  eventId: id,
  input: eventEntryInput,
});
export const eventEntriesUpdateCommand = z.object({
  name: z.literal("event-entries.update.v1"),
  eventId: id,
  entryId: id,
  input: eventEntryUpdate,
});
export const eventEntriesArchiveCommand = z.object({
  name: z.literal("event-entries.archive.v1"),
  eventId: id,
  entryId: id,
  revision,
});
export const eventEntriesRestoreCommand = z.object({
  name: z.literal("event-entries.restore.v1"),
  eventId: id,
  entryId: id,
  revision,
});
export const eventEntryCommand = z.discriminatedUnion("name", [
  eventEntriesCreateCommand,
  eventEntriesUpdateCommand,
  eventEntriesArchiveCommand,
  eventEntriesRestoreCommand,
]);

/**
 * Creates a kind of number for the reports. Right: `settings.manage`. Errors:
 * `conflict` for a name that exists. One write transaction.
 */
export const factKindsCreateCommand = z.object({
  name: z.literal("fact-kinds.create.v1"),
  input: factKindInput,
});
/**
 * Renames, archives or restores a kind; its unit stays. Right:
 * `settings.manage`. Errors: `not_found`, `conflict` for a name that exists.
 * One write transaction.
 */
export const factKindsUpdateCommand = z.object({
  name: z.literal("fact-kinds.update.v1"),
  factKindId: id,
  input: factKindUpdate,
});
export const factKindCommand = z.discriminatedUnion("name", [
  factKindsCreateCommand,
  factKindsUpdateCommand,
]);
/** All kinds by name. Right: `settings.manage`. Reads only. */
export const factKindsListQuery = z.object({
  name: z.literal("fact-kinds.list.v1"),
});
/**
 * Past events of the last year that lack a number, the latest first. Lists
 * only events whose data the actor may edit. Reads only.
 */
export const missingFactsListQuery = z.object({
  name: z.literal("event-data.list-missing-facts.v1"),
});

export const eventTypesListQuery = z.object({
  name: z.literal("event-types.list.v1"),
});
export const eventDataListOverviewQuery = z.object({
  name: z.literal("event-data.list-overview.v1"),
  filter: eventQuery,
});
export const eventDataGetQuery = z.object({
  name: z.literal("event-data.get.v1"),
  eventId: id,
});
export const eventEntriesListQuery = z.object({
  name: z.literal("event-entries.list.v1"),
  eventId: id,
  filter: eventEntryQuery,
});
export const eventEntriesGetQuery = z.object({
  name: z.literal("event-entries.get.v1"),
  eventId: id,
  entryId: id,
});
export const eventTypesListAgendaTeamsQuery = z.object({
  name: z.literal("event-types.list-agenda-teams.v1"),
});
export const eventDataQueries = z.discriminatedUnion("name", [
  eventTypesListQuery,
  eventDataListOverviewQuery,
  eventDataGetQuery,
  eventEntriesListQuery,
  eventEntriesGetQuery,
  eventTypesListAgendaTeamsQuery,
]);

export type EventTypeCommand = z.infer<typeof eventTypeCommand>;
export type FactUnit = z.infer<typeof factUnit>;
export type FactKind = z.infer<typeof factKind>;
export type FactKindCommand = z.infer<typeof factKindCommand>;
export type FactKindsListQuery = z.infer<typeof factKindsListQuery>;
export type MissingFacts = z.infer<typeof missingFacts>;
export type MissingFactsListQuery = z.infer<typeof missingFactsListQuery>;
export type EventDataCommand = z.infer<typeof eventDataCommand>;
export type EventEntryCommand = z.infer<typeof eventEntryCommand>;
export type EventDataQuery = z.infer<typeof eventDataQueries>;
export type EventField = z.infer<typeof eventField>;
export type EventType = z.infer<typeof eventType>;
export type EventValuesInput = z.infer<typeof eventValuesInput>;
export type EventDataView = z.infer<typeof eventData>;
export type EventOverview = z.infer<typeof eventDataOverview>;
