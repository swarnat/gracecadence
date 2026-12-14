import { z } from "zod";
import { id, instant, name } from "./scalars.js";

export const songWritePermissions = ["song.edit", "settings.manage"] as const;
export const songReadPermissions = [
  "song.read",
  ...songWritePermissions,
] as const;

export const songQuery = z.object({
  q: z.string().trim().max(150).optional(),
  tag: id.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export const songSummary = z.object({
  id,
  fileName: z.string(),
  title: z.string(),
  author: z.string(),
  melody: z.string(),
});
export const songTag = z.object({ id, name: z.string() });
export const songTagLimit = 30;
export const songTagName = z
  .string()
  .trim()
  .min(1, "Ein Schlagwort darf nicht leer sein.")
  .max(50, "Ein Schlagwort darf höchstens 50 Zeichen lang sein.")
  .regex(
    /^[^\p{Cc}\p{Zl}\p{Zp}]+$/u,
    "Das Schlagwort enthält ein Steuerzeichen.",
  );

/** A tag name as stored: composed Unicode, trimmed, single spaces. */
function songTagDisplayName(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/gu, " ");
}

/** Compares tags without case, accents in composed form and repeated spaces. */
export function songTagKey(name: string) {
  return songTagDisplayName(name).toLocaleLowerCase("de");
}

/** Keeps the first spelling of tags that only differ in case or spacing. */
export function normalizeSongTags(names: readonly string[]) {
  const tags = new Map<string, { name: string; key: string }>();
  for (const raw of names) {
    const name = songTagDisplayName(raw);
    const key = songTagKey(name);
    if (key && !tags.has(key)) tags.set(key, { name, key });
  }
  return [...tags.values()];
}

/** Allowed hosts per link kind. Only https links to these services are stored. */
export const songLinkHosts = {
  youtubeUrl: [
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
  ],
  spotifyUrl: ["open.spotify.com"],
  songSelectUrl: ["songselect.ccli.com"],
} as const;
const songSelectBase = `https://${songLinkHosts.songSelectUrl[0]}/songs/`;

/** Keeps the stored SongSelect link, otherwise builds one from the CCLI number. */
export function songSelectLink(stored: string | null, ccli: string | null) {
  if (stored) return stored;
  return ccli ? `${songSelectBase}${ccli}/` : null;
}
const songLinkLabels = {
  youtubeUrl: "YouTube",
  spotifyUrl: "Spotify",
  songSelectUrl: "SongSelect",
} as const;

function songLink(kind: keyof typeof songLinkHosts) {
  const hosts: readonly string[] = songLinkHosts[kind];
  return z
    .string()
    .trim()
    .max(500, "Ein Link darf höchstens 500 Zeichen lang sein.")
    .refine(
      (value) => {
        try {
          const url = new URL(value);
          return (
            url.protocol === "https:" &&
            !url.username &&
            !url.password &&
            hosts.includes(url.hostname.toLowerCase())
          );
        } catch {
          return false;
        }
      },
      `Gib einen https-Link zu ${songLinkLabels[kind]} an (${hosts.join(", ")}).`,
    )
    .nullable();
}

export const songDetailsInput = z.object({
  youtubeUrl: songLink("youtubeUrl"),
  spotifyUrl: songLink("spotifyUrl"),
  songSelectUrl: songLink("songSelectUrl"),
  tags: songTagName
    .array()
    .max(
      songTagLimit,
      `Ein Lied kann höchstens ${songTagLimit} Schlagworte haben.`,
    ),
});
export const songListItem = songSummary.extend({ tags: songTag.array() });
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
  ccli: z.string().nullable(),
  youtubeUrl: z.string().nullable(),
  spotifyUrl: z.string().nullable(),
  songSelectUrl: z.string().nullable(),
  /** Stored SongSelect link, otherwise derived from the CCLI song number. */
  songSelectLink: z.string().nullable(),
  tags: songTag.array(),
  lyrics: z.string(),
  sections: songSection.array(),
  originalVerseOrder: originalOrderEntry.array(),
});
export const songList = z.object({
  items: songListItem.array(),
  hasMore: z.boolean(),
});

export type SongQuery = z.infer<typeof songQuery>;
export type SongList = z.infer<typeof songList>;
export type SongDetail = z.infer<typeof songDetail>;
export type SongTag = z.infer<typeof songTag>;
export type SongDetailsInput = z.infer<typeof songDetailsInput>;

export const songFileLimit = 1024 * 1024;
export const songUpload = z.object({});
export const importSongBeamerCommand = z.object({
  name: z.literal("songs.import-songbeamer.v1"),
  fileName: z.string(),
  content: z.instanceof(Uint8Array),
});
export const updateSongDetailsCommand = z.object({
  name: z.literal("songs.update-details.v1"),
  songId: id,
  input: songDetailsInput,
});
export const songsSearchQuery = z.object({
  name: z.literal("songs.search.v1"),
  filter: songQuery,
});
export const songsGetLyricsQuery = z.object({
  name: z.literal("songs.get-lyrics.v1"),
  songId: id,
});
export const songsDownloadOriginalQuery = z.object({
  name: z.literal("songs.download-original.v1"),
  songId: id,
});
export const songsTagsListQuery = z.object({
  name: z.literal("songs.tags.list.v1"),
});
export const songQueries = z.discriminatedUnion("name", [
  songsSearchQuery,
  songsGetLyricsQuery,
  songsDownloadOriginalQuery,
  songsTagsListQuery,
]);
export type ImportSongBeamerCommand = z.infer<typeof importSongBeamerCommand>;
export type UpdateSongDetailsCommand = z.infer<typeof updateSongDetailsCommand>;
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
