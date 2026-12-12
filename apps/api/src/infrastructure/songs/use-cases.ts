import { createHash } from "node:crypto";
import {
  downloadSongOriginal,
  getSongLyrics,
  importSongBeamer,
  listSongTags,
  searchSongCatalog,
  songActor,
  updateSongDetails,
} from "@gemeinde/backend/songs";
import type { SongDetailsInput, SongQuery } from "@gemeinde/contracts/songs";
import { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { AgendaSongLookup, SongUseCases } from "../../song-use-cases";
import type { WriteDeps } from "../write-transaction";
import { songsWrite } from "./write";
import { loadSongDetail, songSummaryFields, usedSongTags } from "./catalog";
import { replaceSongTags } from "./song-tags";

interface SongDeps extends WriteDeps {
  readonly lookup: AgendaSongLookup;
}
type Details = Parameters<typeof updateSongDetails>[2] extends (
  id: string,
  details: infer D,
) => unknown
  ? D
  : never;
type SongToImport = Parameters<
  Parameters<typeof importSongBeamer>[2]["save"]
>[0];

const songsOf = (actor: Actor) => songActor(principal(actor));

function search(deps: SongDeps, actor: Actor, filter: SongQuery) {
  return searchSongCatalog(
    { name: "songs.search.v1", filter },
    songsOf(actor),
    deps.lookup.search.bind(deps.lookup),
  );
}

function detail(deps: SongDeps, actor: Actor, songId: string) {
  return getSongLyrics(
    { name: "songs.get-lyrics.v1", songId },
    songsOf(actor),
    deps.lookup.detail.bind(deps.lookup),
  );
}

function download(deps: SongDeps, actor: Actor, songId: string) {
  return downloadSongOriginal(
    { name: "songs.download-original.v1", songId },
    songsOf(actor),
    (id) =>
      deps.db.readClient("songs").song.findUnique({
        where: { id },
        select: { content: true, fileName: true },
      }),
  );
}

/** Saves links and tags together, so a failed save creates no tag. */
async function saveDetails(
  deps: SongDeps,
  actor: Actor,
  id: string,
  details: Details,
) {
  const saved = await songsWrite(deps, actor, async (tx) => {
    const song = await tx.song.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!song) return false;
    const tagIds = await replaceSongTags(tx, id, details.tags);
    await tx.song.update({
      where: { id },
      data: {
        youtubeUrl: details.youtubeUrl,
        spotifyUrl: details.spotifyUrl,
        songSelectUrl: details.songSelectUrl,
        tagIds,
      },
      select: { id: true },
    });
    return true;
  });
  return saved ? loadSongDetail(deps.db, id) : null;
}

function updateDetails(
  deps: SongDeps,
  actor: Actor,
  songId: string,
  input: SongDetailsInput,
) {
  return updateSongDetails(
    { name: "songs.update-details.v1", songId, input },
    songsOf(actor),
    (id, details) => saveDetails(deps, actor, id, details),
  );
}

function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/** Stores a new song once; a parallel import of the same file wins the race. */
async function saveImport(deps: SongDeps, actor: Actor, song: SongToImport) {
  try {
    return await songsWrite(deps, actor, (tx) =>
      tx.song.upsert({
        where: { digest: song.digest },
        create: { ...song, content: new Uint8Array(song.content) },
        update: {},
        select: songSummaryFields,
      }),
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await deps.db.readClient("songs").song.findUnique({
      where: { digest: song.digest },
      select: songSummaryFields,
    });
    if (!existing) throw error;
    return existing;
  }
}

export function createSongUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  lookup: AgendaSongLookup,
): SongUseCases {
  const deps: SongDeps = { db, auth, access, lookup };
  return {
    search: (actor, filter) => search(deps, actor, filter),
    detail: (actor, songId) => detail(deps, actor, songId),
    download: (actor, songId) => download(deps, actor, songId),
    tags: (actor) =>
      listSongTags({ name: "songs.tags.list.v1" }, songsOf(actor), () =>
        usedSongTags(db),
      ),
    updateDetails: (actor, songId, input) =>
      updateDetails(deps, actor, songId, input),
    importSong: (actor, command) =>
      importSongBeamer(command, songsOf(actor), {
        checksum: (bytes) => createHash("sha256").update(bytes).digest("hex"),
        save: (song) => saveImport(deps, actor, song),
      }),
  };
}
