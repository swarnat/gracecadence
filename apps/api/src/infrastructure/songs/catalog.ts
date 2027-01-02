import { describeSongText, describeStoredSong } from "@gemeinde/backend/songs";
import {
  songSelectLink,
  type SongQuery,
  type SongTag,
} from "@gemeinde/contracts/songs";
import { pageWindow, slicePage } from "@gemeinde/foundation";
import type { Database } from "../../database";
import type { AgendaSongLookup } from "../../song-use-cases";
import {
  arrangementFields,
  arrangementMetadata,
  loadArrangementSongBeamer,
} from "./arrangements";
import { searchSongIndex } from "./song-search";

export const songSummaryFields = {
  id: true,
  fileName: true,
  title: true,
  author: true,
  melody: true,
} as const;
const songPageSize = 30;
const activeAssignment = { archivedAt: null };

/** Tags in display order. */
function sortSongTags(tags: SongTag[]) {
  return tags.sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** The active tags of each given song, sorted by name. */
async function songTags(db: Database, songIds: string[]) {
  const byId = new Map(songIds.map((id) => [id, [] as SongTag[]]));
  if (!songIds.length) return byId;
  const rows = await db.readClient("songs").songTagAssignment.findMany({
    where: { songId: { in: songIds }, ...activeAssignment },
    select: { songId: true, tag: { select: { id: true, name: true } } },
  });
  for (const { songId, tag } of rows) byId.get(songId)?.push(tag);
  for (const tags of byId.values()) sortSongTags(tags);
  return byId;
}

function findSongPage(db: Database, { q, tag }: SongQuery, offset: number) {
  const { limit } = pageWindow(offset, songPageSize);
  if (q)
    return searchSongIndex(
      db,
      { term: q, tag: tag ?? null },
      { offset, limit },
    );
  return db.readClient("songs").song.findMany({
    where: tag
      ? { tagAssignments: { some: { tagId: tag, ...activeAssignment } } }
      : {},
    orderBy: [{ title: "asc" }, { id: "asc" }],
    select: songSummaryFields,
    skip: offset,
    take: limit,
  });
}

async function searchSongs(db: Database, filter: SongQuery) {
  const rows = await findSongPage(db, filter, (filter.page - 1) * songPageSize);
  const { items, hasMore } = slicePage(rows, songPageSize);
  const tags = await songTags(
    db,
    items.map(({ id }) => id),
  );
  return {
    items: items.map((song) => ({
      id: song.id,
      fileName: song.fileName,
      title: song.title,
      author: song.author,
      melody: song.melody,
      tags: tags.get(song.id) ?? [],
    })),
    hasMore,
  };
}

/** Tags that at least one song uses, sorted by name. */
export async function usedSongTags(db: Database) {
  return sortSongTags(
    await db.readClient("songs").songTag.findMany({
      where: { assignments: { some: activeAssignment } },
      select: { id: true, name: true },
    }),
  );
}

export async function loadSongDetail(db: Database, id: string) {
  const song = await db.readClient("songs").song.findUnique({
    where: { id },
    select: {
      ...songSummaryFields,
      lyrics: true,
      content: true,
      youtubeUrl: true,
      spotifyUrl: true,
      songSelectUrl: true,
    },
  });
  if (!song) return null;
  const tags = await songTags(db, [id]);
  return describeStoredSong({ ...song, tags: tags.get(id) ?? [] });
}

async function songCredits(db: Database, ids: string[]) {
  const songs = await db.readClient("songs").song.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      title: true,
      author: true,
      songSelectUrl: true,
      fileName: true,
      content: true,
      lyrics: true,
    },
  });
  return songs.map((song) => ({
    id: song.id,
    title: song.title,
    author: song.author,
    songSelectLink: songSelectLink(
      song.songSelectUrl,
      describeSongText(song).ccli,
    ),
  }));
}

function songRows(db: Database, ids: string[]) {
  return db.readClient("songs").song.findMany({
    where: { id: { in: ids } },
    select: { id: true, title: true, fileName: true },
  });
}

async function arrangementsOf(
  db: Database,
  songIds: string[],
  linkedIds: string[] = [],
) {
  const rows = await db.readClient("songs").songArrangement.findMany({
    where: {
      OR: [
        { songId: { in: songIds }, archivedAt: null },
        { id: { in: linkedIds } },
      ],
    },
    select: arrangementFields,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(arrangementMetadata);
}

export function createSongLookup(db: Database): AgendaSongLookup {
  const arrangements = () => db.readClient("songs").songArrangement;
  return {
    arrangements: (songIds, linkedIds) =>
      arrangementsOf(db, songIds, linkedIds),
    async validArrangement(songId, id) {
      return !!(await arrangements().findFirst({
        where: { songId, id, archivedAt: null },
        select: { id: true },
      }));
    },
    arrangementSongBeamer: (songId, id) =>
      loadArrangementSongBeamer(db, songId, id),
    async arrangementScore(id) {
      const row = await arrangements().findUnique({
        where: { id },
        select: { score: true },
      });
      return row?.score ?? null;
    },
    search: (filter) => searchSongs(db, filter),
    detail: (id) => loadSongDetail(db, id),
    titles: async (ids) =>
      (await songRows(db, ids)).map(({ id, title }) => ({ id, title })),
    credits: (ids) => songCredits(db, ids),
    files: (ids) => songRows(db, ids),
    count: (ids) =>
      db.readClient("songs").song.count({ where: { id: { in: ids } } }),
  };
}
