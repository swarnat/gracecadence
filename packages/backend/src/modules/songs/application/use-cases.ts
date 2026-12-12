import {
  importSongBeamerCommand,
  songFileLimit,
  type ImportSongBeamerCommand,
  type SongCatalogQuery,
  type SongDetail,
  type SongList,
  type SongQuery,
  type SongSummary,
  songReadPermissions,
  songWritePermissions,
} from "@gemeinde/contracts/songs";
import {
  assertWritable,
  parseInput,
  type Principal,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import { readSongBeamer } from "../domain/songbeamer.js";
import { songSections } from "../domain/songbeamer-sections.js";
import { songSelectLink } from "./song-details.js";

type Query<Name extends SongCatalogQuery["name"]> = Extract<
  SongCatalogQuery,
  { name: Name }
>;
type Actor = { simulation: boolean; canRead: boolean; canImport: boolean };
type SongPermission = (typeof songReadPermissions)[number];

/** Song capabilities: reading is enough for search and lyrics, writing imports. */
export function songActor(principal: Principal<SongPermission>): Actor {
  return {
    simulation: principal.simulation,
    canRead: songReadPermissions.some((p) => principal.allows(p)),
    canImport: songWritePermissions.some((p) => principal.allows(p)),
  };
}
export type SongToStore = Omit<
  ReturnType<typeof readSongBeamer>,
  "sections" | "originalVerseOrder" | "ccli"
> & {
  digest: string;
};

export async function importSongBeamer(
  command: ImportSongBeamerCommand,
  actor: Actor,
  port: {
    checksum(data: Uint8Array): string;
    save(song: SongToStore): Promise<SongSummary>;
  },
) {
  assertWritable(actor);
  requireAllowed(actor.canImport);
  const { fileName, content } = parseInput(importSongBeamerCommand, command);
  const song = readSongBeamer(fileName, content, songFileLimit);
  return port.save({
    fileName: song.fileName,
    title: song.title,
    author: song.author,
    melody: song.melody,
    lyrics: song.lyrics,
    content,
    digest: port.checksum(content),
  });
}

export function searchSongCatalog(
  query: Query<"songs.search.v1">,
  actor: Actor,
  search: (filter: SongQuery) => Promise<SongList>,
) {
  requireAllowed(actor.canRead);
  return search(query.filter);
}
export function describeStoredSong({
  content,
  ...summary
}: Omit<
  SongDetail,
  "ccli" | "songSelectLink" | "sections" | "originalVerseOrder"
> & {
  content: Uint8Array;
}): SongDetail {
  const { sections, originalVerseOrder, ccli } = describeSongText({
    fileName: summary.fileName,
    content,
    lyrics: summary.lyrics,
  });
  return {
    ...summary,
    ccli,
    songSelectLink: songSelectLink(summary.songSelectUrl, ccli),
    sections,
    originalVerseOrder,
  };
}

export function describeSongText(song: {
  fileName: string;
  content: Uint8Array;
  lyrics: string;
}) {
  try {
    return readSongBeamer(song.fileName, song.content, songFileLimit);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return {
      sections: songSections(song.lyrics),
      originalVerseOrder: [],
      ccli: null,
    };
  }
}

export async function getSongLyrics(
  query: Query<"songs.get-lyrics.v1">,
  actor: Actor,
  load: (id: string) => Promise<SongDetail | null>,
) {
  requireAllowed(actor.canRead);
  return requireFound(await load(query.songId));
}
export async function downloadSongOriginal<File>(
  query: Query<"songs.download-original.v1">,
  actor: Actor,
  load: (id: string) => Promise<File | null>,
) {
  requireAllowed(actor.canRead);
  return requireFound(await load(query.songId));
}
