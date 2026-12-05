import { z } from "zod";
import { id, instant, name } from "./scalars.js";

export const songWritePermissions = ["song.edit", "settings.manage"] as const;
export const songReadPermissions = [
  "song.read",
  ...songWritePermissions,
] as const;

export const songQuery = z.object({
  q: z.string().trim().max(150).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export const songSummary = z.object({
  id,
  fileName: z.string(),
  title: z.string(),
  author: z.string(),
  melody: z.string(),
});
const songSection = z.object({
  position: z.number().int().positive(),
  kind: z.enum(["marker", "custom", "unmarked"]),
  label: z.string().nullable(),
  marker: z.string().nullable(),
  text: z.string(),
});
const originalOrderEntry = z.object({
  label: z.string(),
  position: z.number().int().positive().nullable(),
});
export const songDetail = songSummary.extend({
  lyrics: z.string(),
  sections: songSection.array(),
  originalVerseOrder: originalOrderEntry.array(),
});
export const songList = z.object({
  items: songSummary.array(),
  hasMore: z.boolean(),
});

export type SongQuery = z.infer<typeof songQuery>;
export type SongList = z.infer<typeof songList>;
export type SongDetail = z.infer<typeof songDetail>;

export const songFileLimit = 1024 * 1024;
export const songUpload = z.object({});
export const importSongBeamerCommand = z.object({
  name: z.literal("songs.import-songbeamer.v1"),
  fileName: z.string(),
  content: z.instanceof(Uint8Array),
});
export const songQueries = z.discriminatedUnion("name", [
  z.object({ name: z.literal("songs.search.v1"), filter: songQuery }),
  z.object({ name: z.literal("songs.get-lyrics.v1"), songId: id }),
  z.object({ name: z.literal("songs.download-original.v1"), songId: id }),
]);
export type ImportSongBeamerCommand = z.infer<typeof importSongBeamerCommand>;
export type SongCatalogQuery = z.infer<typeof songQueries>;
export type SongSummary = z.infer<typeof songSummary>;

export const musicKeys = [
  "C",
  "C#",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
  "H",
  "Cm",
  "C#m",
  "Dm",
  "Ebm",
  "Em",
  "Fm",
  "F#m",
  "Gm",
  "G#m",
  "Am",
  "Bbm",
  "Bm",
  "Hm",
] as const;
const arrangementVerseOrder = z
  .string()
  .min(1, "Wähle einen Versmarker.")
  .max(512, "Ein Versmarker darf höchstens 512 Zeichen lang sein.")
  .regex(/^[^,\p{Cc}\p{Zl}\p{Zp}]+$/u, "Ungültiges Zeichen im Versmarker.")
  .array()
  .max(500, "Die Versfolge darf höchstens 500 Einträge enthalten.");

export const arrangementInput = z.object({
  name,
  defaultKey: z.enum(musicKeys),
  verseOrder: arrangementVerseOrder.optional(),
  songBeamerVariant: z
    .string()
    .trim()
    .max(180)
    .regex(/^[^/\\:]+\.sng$/i)
    .refine(
      (value) =>
        Array.from(value).every((letter) => letter.charCodeAt(0) >= 32),
      "Der Dateiname enthält ein Steuerzeichen.",
    )
    .nullable(),
});
export const arrangementView = arrangementInput.extend({
  verseOrder: arrangementVerseOrder.nullable(),
  id,
  songId: id,
  archivedAt: instant.nullable(),
  hasScore: z.boolean(),
});
export const arrangementFileLimit = 5 * 1024 * 1024;
export const arrangementUpload = z.object({ file: z.string() });
export const arrangementCommands = {
  create: z.object({
    name: z.literal("songs.arrangements.create.v1"),
    songId: id,
    input: arrangementInput,
  }),
  update: z.object({
    name: z.literal("songs.arrangements.update.v1"),
    songId: id,
    arrangementId: id,
    input: arrangementInput,
  }),
  archive: z.object({
    name: z.literal("songs.arrangements.archive.v1"),
    songId: id,
    arrangementId: id,
  }),
  score: z.object({
    name: z.literal("songs.arrangements.save-score.v1"),
    songId: id,
    arrangementId: id,
    content: z.instanceof(Uint8Array),
  }),
};
export interface SongBeamerFile {
  fileName: string;
  content: Uint8Array<ArrayBuffer>;
}

export function arrangementSongBeamerFileName(id: string) {
  return `arrangement-${id}.sng`;
}

export const arrangementQueries = {
  list: z.object({ name: z.literal("songs.arrangements.list.v1"), songId: id }),
  songBeamer: z.object({
    name: z.literal("songs.arrangements.download-songbeamer.v1"),
    songId: id,
    arrangementId: id,
  }),
  score: z.object({
    name: z.literal("songs.arrangements.download-score.v1"),
    songId: id,
    arrangementId: id,
  }),
};
export type ArrangementInput = z.infer<typeof arrangementInput>;
export type ArrangementView = z.infer<typeof arrangementView>;
