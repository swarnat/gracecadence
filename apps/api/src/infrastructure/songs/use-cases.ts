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
import { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { AgendaSongLookup } from "../../song-use-cases";
import type { UseCaseInput } from "../use-case-input";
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

function download(
  deps: SongDeps,
  actor: Actor,
  query: UseCaseInput<typeof downloadSongOriginal>,
) {
  return downloadSongOriginal(query, songsOf(actor), (id) =>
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
    await replaceSongTags(tx, id, details.tags);
    await tx.song.update({
      where: { id },
      data: {
        youtubeUrl: details.youtubeUrl,
        spotifyUrl: details.spotifyUrl,
        songSelectUrl: details.songSelectUrl,
      },
      select: { id: true },
    });
    return true;
  });
  return saved ? loadSongDetail(deps.db, id) : null;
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
) {
  const deps: SongDeps = { db, auth, access, lookup };
  return {
    search: (actor: Actor, query: UseCaseInput<typeof searchSongCatalog>) =>
      searchSongCatalog(query, songsOf(actor), (filter) =>
        lookup.search(filter),
      ),
    detail: (actor: Actor, query: UseCaseInput<typeof getSongLyrics>) =>
      getSongLyrics(query, songsOf(actor), (id) => lookup.detail(id)),
    download: (
      actor: Actor,
      query: UseCaseInput<typeof downloadSongOriginal>,
    ) => download(deps, actor, query),
    tags: (actor: Actor, query: UseCaseInput<typeof listSongTags>) =>
      listSongTags(query, songsOf(actor), () => usedSongTags(db)),
    updateDetails: (
      actor: Actor,
      command: UseCaseInput<typeof updateSongDetails>,
    ) =>
      updateSongDetails(command, songsOf(actor), (id, details) =>
        saveDetails(deps, actor, id, details),
      ),
    importSong: (
      actor: Actor,
      command: UseCaseInput<typeof importSongBeamer>,
    ) =>
      importSongBeamer(command, songsOf(actor), {
        checksum: (bytes) => createHash("sha256").update(bytes).digest("hex"),
        save: (song) => saveImport(deps, actor, song),
      }),
  };
}
export type SongUseCases = ReturnType<typeof createSongUseCases>;
