import { z } from "zod";
import { id, instant, name } from "./scalars.js";

const archiveDate = instant.nullable();

export const namedInput = z.object({ name });

export const named = namedInput.extend({ id, archivedAt: archiveDate });

export const settings = z.object({
  name,
  reminderHours: z.number().int().min(1).max(720),
});

export const settingsResult = settings.extend({ id: z.string() });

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
export const directoryCommand = z.discriminatedUnion("name", [
  z.object({
    name: z.enum(["campuses.create.v1", "person-statuses.create.v1"]),
    input: namedInput,
  }),
  z.object({
    name: z.enum(["campuses.rename.v1", "person-statuses.rename.v1"]),
    entryId: id,
    input: namedInput,
  }),
  z.object({
    name: z.enum(["campuses.archive.v1", "person-statuses.archive.v1"]),
    entryId: id,
  }),
  z.object({
    name: z.enum(["campuses.restore.v1", "person-statuses.restore.v1"]),
    entryId: id,
  }),
]);
export const updateParishSettingsCommand = z.object({
  name: z.literal("parish.update-settings.v1"),
  input: settings,
});
export const administrationQueries = z.discriminatedUnion("name", [
  z.object({ name: z.literal("directory.list-visible.v1") }),
  z.object({
    name: z.literal("directory.list-for-management.v1"),
    resource: directoryResource,
  }),
  z.object({ name: z.literal("audit.list-recent.v1") }),
]);
export type DirectoryResource = z.infer<typeof directoryResource>;
export type DirectoryCommand = z.infer<typeof directoryCommand>;
export type UpdateParishSettingsCommand = z.infer<
  typeof updateParishSettingsCommand
>;
export type AdministrationQuery = z.infer<typeof administrationQueries>;
