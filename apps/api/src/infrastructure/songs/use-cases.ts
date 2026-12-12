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
import { principal, type Access } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";
import type { AgendaSongLookup, SongUseCases } from "../../song-use-cases";
import { loadSongDetail, songSummaryFields, usedSongTags } from "./catalog";

export function createSongUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  lookup: AgendaSongLookup,
): SongUseCases {
  return {
    search: (actor, filter) =>
      searchSongCatalog(
        { name: "songs.search.v1", filter },
        songActor(principal(actor)),
        lookup.search.bind(lookup),
      ),
    detail: (actor, songId) =>
      getSongLyrics(
        { name: "songs.get-lyrics.v1", songId },
        songActor(principal(actor)),
        lookup.detail.bind(lookup),
      ),
    download: (actor, songId) =>
      downloadSongOriginal(
        { name: "songs.download-original.v1", songId },
        songActor(principal(actor)),
        (id) =>
          db.readClient("songs").song.findUnique({
            where: { id },
            select: { content: true, fileName: true },
          }),
      ),
    tags: (actor) =>
      listSongTags(
        { name: "songs.tags.list.v1" },
        songActor(principal(actor)),
        () => usedSongTags(db),
      ),
    updateDetails: (actor, songId, input) =>
      updateSongDetails(
        { name: "songs.update-details.v1", songId, input },
        songActor(principal(actor)),
        async (id, details) => {
          // Tags and assignment change together, so a failed save creates no tag.
          const saved = await db.writeOwned(
            "songs",
            actor.personId,
            async (tx) => {
              const song = await tx.song.findUnique({
                where: { id },
                select: { id: true },
              });
              if (!song) return false;
              const tagIds: string[] = [];
              for (const tag of details.tags) {
                const row = await tx.songTag.upsert({
                  where: { normalizedName: tag.key },
                  create: { name: tag.name, normalizedName: tag.key },
                  update: {},
                  select: { id: true },
                });
                tagIds.push(row.id);
              }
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
            },
            verifyWriteActor(auth, access, actor),
          );
          return saved ? loadSongDetail(db, id) : null;
        },
      ),
    importSong: (actor, command) =>
      importSongBeamer(command, songActor(principal(actor)), {
        checksum: (bytes) => createHash("sha256").update(bytes).digest("hex"),
        async save(song) {
          try {
            return await db.writeOwned(
              "songs",
              actor.personId,
              (tx) =>
                tx.song.upsert({
                  where: { digest: song.digest },
                  create: { ...song, content: new Uint8Array(song.content) },
                  update: {},
                  select: songSummaryFields,
                }),
              verifyWriteActor(auth, access, actor),
            );
          } catch (error) {
            if (
              !(error instanceof Prisma.PrismaClientKnownRequestError) ||
              error.code !== "P2002"
            )
              throw error;
            const existing = await db.readClient("songs").song.findUnique({
              where: { digest: song.digest },
              select: songSummaryFields,
            });
            if (!existing) throw error;
            return existing;
          }
        },
      }),
  };
}
