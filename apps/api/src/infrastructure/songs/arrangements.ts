import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import {
  arrangementSongBeamerFile,
  authorizeArrangementWrite,
  validateArrangementVerseOrder,
} from "@gemeinde/backend/songs";
import {
  arrangementFileLimit,
  arrangementView,
  type ArrangementView,
} from "@gemeinde/contracts/songs";
import { UseCaseError } from "@gemeinde/foundation";
import { songReadPermissions } from "@gemeinde/shared";
import type { Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";
import type { ArrangementUseCases } from "../../song-use-cases";

export const arrangementFields = {
  id: true,
  songId: true,
  name: true,
  defaultKey: true,
  songBeamerVariant: true,
  verseOrder: true,
  archivedAt: true,
  scoreSize: true,
} as const;
export const arrangementMetadata = ({
  scoreSize,
  archivedAt,
  ...row
}: Prisma.SongArrangementGetPayload<{
  select: typeof arrangementFields;
}>): ArrangementView =>
  arrangementView.parse({
    ...row,
    hasScore: scoreSize !== null,
    archivedAt: archivedAt?.toISOString() ?? null,
  });
const missing = () =>
  new UseCaseError(
    "not_found",
    "Das Lied, das Arrangement oder die Noten wurden nicht gefunden.",
  );
function read(actor: Actor) {
  if (
    !songReadPermissions.some((permission) => allows(actor.rights, permission))
  )
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}
async function scoreData(content: Uint8Array) {
  if (content.byteLength > arrangementFileLimit)
    throw new UseCaseError(
      "too_large",
      "Die Notendatei darf höchstens 5 MiB groß sein.",
    );
  try {
    const pdf = await PDFDocument.load(content, { updateMetadata: false });
    if (!pdf.getPageCount()) throw new Error("PDF ohne Seiten");
  } catch {
    throw new UseCaseError(
      "invalid",
      "Wähle eine lesbare PDF-Datei mit mindestens einer Seite.",
    );
  }
  return {
    score: new Uint8Array(content),
    scoreSize: content.byteLength,
    scoreChecksum: createHash("sha256").update(content).digest("hex"),
  };
}
export async function loadArrangementSongBeamer(
  db: Database,
  songId: string,
  id: string,
) {
  const row = await db.readClient("songs").songArrangement.findFirst({
    where: { songId, id },
    select: { ...arrangementFields, song: { select: { content: true } } },
  });
  if (!row) return null;
  const { verseOrder } = arrangementMetadata(row);
  return arrangementSongBeamerFile(id, row.song.content, verseOrder);
}

export function createArrangementUseCases(
  db: Database,
  auth: Auth,
  access: Access,
): ArrangementUseCases {
  const write = <T>(
    actor: Actor,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) => {
    authorizeArrangementWrite({
      simulation: actor.simulation,
      edit: allows(actor.rights, "song.edit"),
    });
    return db.writeOwned(
      "songs",
      actor.personId,
      work,
      verifyWriteActor(auth, access, actor),
    );
  };
  async function requireSong(songId: string, tx = db.readClient("songs")) {
    if (
      !(await tx.song.findUnique({
        where: { id: songId },
        select: { id: true },
      }))
    )
      throw missing();
  }
  async function target(
    tx: Prisma.TransactionClient,
    songId: string,
    id: string,
  ) {
    const row = await tx.songArrangement.findFirst({
      where: { songId, id },
      select: arrangementFields,
    });
    if (!row) throw missing();
    return row;
  }
  return {
    async list(actor, songId) {
      read(actor);
      await requireSong(songId);
      const rows = await db.readClient("songs").songArrangement.findMany({
        where: { songId },
        select: arrangementFields,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return rows.map(arrangementMetadata);
    },
    save: (actor, songId, input, id) =>
      write(actor, async (tx) => {
        if (id && (await target(tx, songId, id)).archivedAt) throw missing();
        if (input.verseOrder?.length) {
          const song = await tx.song.findUnique({
            where: { id: songId },
            select: { fileName: true, content: true, lyrics: true },
          });
          if (!song) throw missing();
          validateArrangementVerseOrder(input.verseOrder, song);
        } else if (!id) await requireSong(songId, tx);
        return arrangementMetadata(
          id
            ? await tx.songArrangement.update({
                where: { id },
                data: input,
                select: arrangementFields,
              })
            : await tx.songArrangement.create({
                data: { ...input, songId },
                select: arrangementFields,
              }),
        );
      }),
    archive: (actor, songId, id) =>
      write(actor, async (tx) => {
        const row = await target(tx, songId, id);
        return arrangementMetadata(
          row.archivedAt
            ? row
            : await tx.songArrangement.update({
                where: { id },
                data: { archivedAt: new Date() },
                select: arrangementFields,
              }),
        );
      }),
    updateScore: (actor, songId, id, content) =>
      write(actor, async (tx) => {
        if ((await target(tx, songId, id)).archivedAt) throw missing();
        return arrangementMetadata(
          await tx.songArrangement.update({
            where: { id },
            data: await scoreData(content),
            select: arrangementFields,
          }),
        );
      }),
    async songBeamer(actor, songId, id) {
      read(actor);
      const file = await loadArrangementSongBeamer(db, songId, id);
      if (!file) throw missing();
      return file;
    },
    async score(actor, songId, id) {
      read(actor);
      const file = await db.readClient("songs").songArrangement.findFirst({
        where: { songId, id },
        select: { score: true },
      });
      if (!file?.score) throw missing();
      return file.score;
    },
  };
}
