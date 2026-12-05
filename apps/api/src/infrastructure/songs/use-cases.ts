import { createHash } from "node:crypto";
import {
  downloadSongOriginal,
  getSongLyrics,
  importSongBeamer,
  searchSongCatalog,
} from "@gemeinde/backend/songs";
import { songReadPermissions, songWritePermissions } from "@gemeinde/shared";
import { Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";
import type { AgendaSongLookup, SongUseCases } from "../../song-use-cases";
import { songSummaryFields } from "./catalog";

export function createSongUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  lookup: AgendaSongLookup,
): SongUseCases {
  const songActor = (actor: Actor) => ({
    simulation: actor.simulation,
    canRead: songReadPermissions.some((permission) =>
      allows(actor.rights, permission),
    ),
    canImport: songWritePermissions.some((permission) =>
      allows(actor.rights, permission),
    ),
  });
  return {
    search: (actor, filter) =>
      searchSongCatalog(
        { name: "songs.search.v1", filter },
        songActor(actor),
        lookup.search.bind(lookup),
      ),
    detail: (actor, songId) =>
      getSongLyrics(
        { name: "songs.get-lyrics.v1", songId },
        songActor(actor),
        lookup.detail.bind(lookup),
      ),
    download: (actor, songId) =>
      downloadSongOriginal(
        { name: "songs.download-original.v1", songId },
        songActor(actor),
        (id) =>
          db.readClient("songs").song.findUnique({
            where: { id },
            select: { content: true, fileName: true },
          }),
      ),
    importSong: (actor, command) =>
      importSongBeamer(command, songActor(actor), {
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
