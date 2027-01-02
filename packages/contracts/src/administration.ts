import { z } from "zod";
import { archiveDate, id, instant, name } from "./scalars.js";

export const namedInput = z.object({ name });

export const named = namedInput.extend({ id, archivedAt: archiveDate });

/** Days that answers stay after the end of an offer. */
export const answerRetentionRange = { min: 1, max: 365 } as const;
/** What applies until the parish saves its settings. */
export const defaultSettings = {
  name: "Gemeinde",
  reminderHours: 48,
  answerRetentionDays: 30,
  imprintUrl: null,
  privacyUrl: null,
} as const;

/** Page of the parish website; the public pages link to it. */
const webPage = z
  .url({
    protocol: /^https$/u,
    hostname: z.regexes.domain,
    error: "Gib eine vollständige Adresse an, die mit https:// beginnt.",
  })
  .max(500)
  .nullable();

export const settings = z.object({
  name,
  reminderHours: z.number().int().min(1).max(720),
  /** A shorter period deletes the answers it covers in the next night. */
  answerRetentionDays: z
    .number()
    .int()
    .min(answerRetentionRange.min)
    .max(answerRetentionRange.max),
  imprintUrl: webPage,
  privacyUrl: webPage,
});

export const settingsResult = settings.extend({ id: z.string() });

/**
 * Operations in the audit log that change nothing but tell who saw personal
 * data: a disclosure, an export or the simulation of somebody.
 */
export const accessOperation = z.enum(["DISCLOSE", "EXPORT", "SIMULATE"]);
export type AccessOperation = z.infer<typeof accessOperation>;

export const audit = z.object({
  id,
  actorId: id.nullable(),
  actor: z.string().optional(),
  actorHidden: z.boolean().optional(),
  at: instant,
  model: z.string(),
  recordId: z.string(),
  operation: z.string(),
  before: z.unknown(),
  after: z.unknown(),
});

export const directory = z.object({
  campuses: named.array(),
  statuses: named.array(),
  settings: settingsResult,
});

export const directoryResource = z.enum(["campuses", "person-statuses"]);
const directoryShapes = {
  create: { input: namedInput },
  rename: { entryId: id, input: namedInput },
  archive: { entryId: id },
  restore: { entryId: id },
};
export const campusesCreateCommand = z.object({
  name: z.literal("campuses.create.v1"),
  ...directoryShapes.create,
});
export const campusesRenameCommand = z.object({
  name: z.literal("campuses.rename.v1"),
  ...directoryShapes.rename,
});
export const campusesArchiveCommand = z.object({
  name: z.literal("campuses.archive.v1"),
  ...directoryShapes.archive,
});
export const campusesRestoreCommand = z.object({
  name: z.literal("campuses.restore.v1"),
  ...directoryShapes.restore,
});
export const personStatusesCreateCommand = z.object({
  name: z.literal("person-statuses.create.v1"),
  ...directoryShapes.create,
});
export const personStatusesRenameCommand = z.object({
  name: z.literal("person-statuses.rename.v1"),
  ...directoryShapes.rename,
});
export const personStatusesArchiveCommand = z.object({
  name: z.literal("person-statuses.archive.v1"),
  ...directoryShapes.archive,
});
export const personStatusesRestoreCommand = z.object({
  name: z.literal("person-statuses.restore.v1"),
  ...directoryShapes.restore,
});
export const directoryCommand = z.discriminatedUnion("name", [
  campusesCreateCommand,
  campusesRenameCommand,
  campusesArchiveCommand,
  campusesRestoreCommand,
  personStatusesCreateCommand,
  personStatusesRenameCommand,
  personStatusesArchiveCommand,
  personStatusesRestoreCommand,
]);
export const updateParishSettingsCommand = z.object({
  name: z.literal("parish.update-settings.v1"),
  input: settings,
});
export const directoryListVisibleQuery = z.object({
  name: z.literal("directory.list-visible.v1"),
});
export const directoryListForManagementQuery = z.object({
  name: z.literal("directory.list-for-management.v1"),
  resource: directoryResource,
});
export const auditListRecentQuery = z.object({
  name: z.literal("audit.list-recent.v1"),
});
export const administrationQueries = z.discriminatedUnion("name", [
  directoryListVisibleQuery,
  directoryListForManagementQuery,
  auditListRecentQuery,
]);
export type Settings = z.infer<typeof settings>;
export type DirectoryResource = z.infer<typeof directoryResource>;
export type DirectoryCommand = z.infer<typeof directoryCommand>;
export type UpdateParishSettingsCommand = z.infer<
  typeof updateParishSettingsCommand
>;
export type AdministrationQuery = z.infer<typeof administrationQueries>;

export const pluginIdentifier = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const pluginTarget = z.strictObject({
  plugin: pluginIdentifier,
  action: pluginIdentifier,
});
export const pluginInput = z.record(
  pluginIdentifier,
  z.union([z.int(), z.string().max(4096), z.boolean()]),
);
export const pluginResult = z.object({ saved: z.boolean() });
/** Lokale Plugin-Aktion mit flachen Feldern. Globales Manifestrecht, keine
 * Simulation. 400 bei Eingabefehlern, 403 ohne Recht, 404 bei unbekannter
 * Aktion. Zustand und Audit werden gemeinsam serialisierbar geschrieben. */
export const pluginCommand = pluginTarget.extend({
  name: z.literal("plugins.execute.v1"),
  input: pluginInput,
});
export type PluginCommand = z.infer<typeof pluginCommand>;

/** What waits for a decision of the signed-in person, for the menu. */
export const openTasks = z.object({
  /** Service requests and swap offers without an answer. */
  services: z.number().int(),
  /** Booking requests; those of a series count once. */
  bookings: z.number().int(),
  /** Unread notifications. */
  /** Own follow-ups that are due and visible ones without anybody. */
  followUps: z.number().int(),
  notifications: z.number().int(),
});
