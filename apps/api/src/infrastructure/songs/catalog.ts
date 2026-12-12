import { describeStoredSong } from "@gemeinde/backend/songs";
import type { SongQuery, SongTag } from "@gemeinde/contracts/songs";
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
/** Loads tag names for the given ids, sorted by name. Unknown ids are skipped. */
async function songTagsById(db: Database, ids: string[]) {
  if (!ids.length) return new Map<string, SongTag>();
  const tags = await db.readClient("songs").songTag.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(tags.map((tag) => [tag.id, tag]));
}

function songTagList(tagIds: string[], tags: Map<string, SongTag>) {
  return tagIds
    .flatMap((id) => tags.get(id) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

async function searchSongs(db: Database, { q, tag, page }: SongQuery) {
  const offset = (page - 1) * 30;
  const rows = q
    ? await searchSongIndex(
        db,
        { term: q, tag: tag ?? null },
        { offset, limit: 31 },
      )
    : await db.readClient("songs").song.findMany({
        where: tag ? { tagIds: { has: tag } } : {},
        orderBy: [{ title: "asc" }, { id: "asc" }],
        select: { ...songSummaryFields, tagIds: true },
        skip: offset,
        take: 31,
      });
  const visible = rows.slice(0, 30);
  const tags = await songTagsById(
    db,
    visible.flatMap(({ tagIds }) => tagIds),
  );
  return {
    items: visible.map(({ tagIds, ...song }) => ({
      ...song,
      tags: songTagList(tagIds, tags),
    })),
    hasMore: rows.length > 30,
  };
}

/** Tags that at least one song uses, sorted by name. */
export async function usedSongTags(db: Database) {
  const songs = await db.readClient("songs").song.findMany({
    where: { tagIds: { isEmpty: false } },
    select: { tagIds: true },
  });
  const tags = await songTagsById(
    db,
    songs.flatMap(({ tagIds }) => tagIds),
  );
  return [...tags.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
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
      tagIds: true,
    },
  });
  if (!song) return null;
  const { tagIds, ...stored } = song;
  return describeStoredSong({
    ...stored,
    tags: songTagList(tagIds, await songTagsById(db, tagIds)),
  });
}

export function createSongLookup(db: Database): AgendaSongLookup {
  return {
    async arrangements(songIds, linkedIds = []) {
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
    },
    async validArrangement(songId, id) {
      return !!(await db.readClient("songs").songArrangement.findFirst({
        where: { songId, id, archivedAt: null },
        select: { id: true },
      }));
    },
    arrangementSongBeamer: (songId, id) =>
      loadArrangementSongBeamer(db, songId, id),
    async arrangementScore(id) {
      const row = await db
        .readClient("songs")
        .songArrangement.findUnique({ where: { id }, select: { score: true } });
      return row?.score ?? null;
    },
    search: (filter) => searchSongs(db, filter),
    detail: (id) => loadSongDetail(db, id),
    titles: (ids) =>
      db.readClient("songs").song.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true },
      }),
    files: (ids) =>
      db.readClient("songs").song.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true, fileName: true },
      }),
    count: (ids) =>
      db.readClient("songs").song.count({ where: { id: { in: ids } } }),
  };
}
