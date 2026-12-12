import {
  normalizeSongTags,
  updateSongDetailsCommand,
  type SongCatalogQuery,
  type SongDetail,
  type SongDetailsInput,
  type SongTag,
  type UpdateSongDetailsCommand,
} from "@gemeinde/contracts/songs";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";
import type { SongActor } from "./song-actor.js";

/** Tags as the user typed them, plus the key that makes each one unique. */
export type SongDetailsToStore = Omit<SongDetailsInput, "tags"> & {
  tags: ReturnType<typeof normalizeSongTags>;
};

/**
 * Saves the links and tags of a song. Unknown tags are created by the port
 * in the same transaction that assigns them.
 */
export async function updateSongDetails(
  command: UpdateSongDetailsCommand,
  actor: SongActor,
  save: (
    songId: string,
    details: SongDetailsToStore,
  ) => Promise<SongDetail | null>,
) {
  assertWritable(actor);
  requireAllowed(actor.canEdit);
  const { songId, input } = parseInput(updateSongDetailsCommand, command);
  const song = await save(songId, {
    youtubeUrl: input.youtubeUrl,
    spotifyUrl: input.spotifyUrl,
    songSelectUrl: input.songSelectUrl,
    tags: normalizeSongTags(input.tags),
  });
  if (!song) throw UseCaseError.notFound();
  return song;
}

export function listSongTags(
  _query: Extract<SongCatalogQuery, { name: "songs.tags.list.v1" }>,
  actor: SongActor,
  load: () => Promise<SongTag[]>,
) {
  requireAllowed(actor.canRead);
  return load();
}
