import { describeStoredSong } from "@gemeinde/backend/songs";
import type { SongQuery } from "@gemeinde/contracts/songs";
import type { Database } from "../../database";
import type { AgendaSongLookup } from "../../song-use-cases";
import {
  arrangementFields,
  arrangementMetadata,
  loadArrangementSongBeamer,
} from "./arrangements";

export const songSummaryFields = {
  id: true,
  fileName: true,
  title: true,
  author: true,
  melody: true,
} as const;
async function searchSongs(db: Database, { q, page }: SongQuery) {
  const offset = (page - 1) * 30;
  const rows = q
    ? await db.searchSongIndex(q, offset, 31)
    : await db.readClient("songs").song.findMany({
        orderBy: [{ title: "asc" }, { id: "asc" }],
        select: songSummaryFields,
        skip: offset,
        take: 31,
      });
  return { items: rows.slice(0, 30), hasMore: rows.length > 30 };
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
    async detail(id) {
      const song = await db.readClient("songs").song.findUnique({
        where: { id },
        select: { ...songSummaryFields, lyrics: true, content: true },
      });
      return song ? describeStoredSong(song) : null;
    },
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
