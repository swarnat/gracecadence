import {
  updateSongDetailsCommand,
  type SongCatalogQuery,
  type SongDetail,
  type SongDetailsInput,
  type SongTag,
  type UpdateSongDetailsCommand,
} from "@gemeinde/contracts/songs";
import { UseCaseError } from "@gemeinde/foundation";

type Actor = { simulation: boolean; canRead: boolean; canImport: boolean };

/** Tags as the user typed them, plus the key that makes each one unique. */
export type SongDetailsToStore = Omit<SongDetailsInput, "tags"> & {
  tags: { name: string; key: string }[];
};

const songSelectBase = "https://songselect.ccli.com/songs/";

/** Keeps the stored SongSelect link, otherwise builds one from the CCLI number. */
export function songSelectLink(stored: string | null, ccli: string | null) {
  if (stored) return stored;
  return ccli ? `${songSelectBase}${ccli}/` : null;
}

/** Compares tags without case, accents in composed form and repeated spaces. */
function songTagKey(name: string) {
  return name
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("de");
}

/** Trims tag names and keeps the first spelling of tags that only differ in case. */
export function normalizeSongTags(names: string[]): SongDetailsToStore["tags"] {
  const tags = new Map<string, SongDetailsToStore["tags"][number]>();
  for (const raw of names) {
    const name = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
    const key = songTagKey(name);
    if (key && !tags.has(key)) tags.set(key, { name, key });
  }
  return [...tags.values()];
}

/**
 * Saves the links and tags of a song. Unknown tags are created by the port
 * in the same transaction that assigns them.
 */
export async function updateSongDetails(
  command: UpdateSongDetailsCommand,
  actor: Actor,
  save: (
    songId: string,
    details: SongDetailsToStore,
  ) => Promise<SongDetail | null>,
) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  if (!actor.canImport)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  const parsed = updateSongDetailsCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { songId, input } = parsed.data;
  const song = await save(songId, {
    youtubeUrl: input.youtubeUrl,
    spotifyUrl: input.spotifyUrl,
    songSelectUrl: input.songSelectUrl,
    tags: normalizeSongTags(input.tags),
  });
  if (!song) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return song;
}

export function listSongTags(
  _query: Extract<SongCatalogQuery, { name: "songs.tags.list.v1" }>,
  actor: Actor,
  load: () => Promise<SongTag[]>,
) {
  if (!actor.canRead)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return load();
}
