import { createHash } from "node:crypto";
import {
  arrangementSongBeamerFile,
  authorizeArrangementRead,
  authorizeArrangementWrite,
  songActor,
  validateArrangementVerseOrder,
} from "@gemeinde/backend/songs";
import {
  arrangementFileLimit,
  arrangementView,
  type arrangementCommands,
  type arrangementQueries,
  type ArrangementInput,
  type ArrangementView,
} from "@gemeinde/contracts/songs";
import { UseCaseError } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import { inspectPdf } from "../../pdf-inspection";
import type { WriteDeps } from "../write-transaction";
import type { z } from "zod";
import { songsWrite } from "./write";

type Command<Kind extends keyof typeof arrangementCommands> = z.output<
  (typeof arrangementCommands)[Kind]
>;
type Query<Kind extends keyof typeof arrangementQueries> = z.output<
  (typeof arrangementQueries)[Kind]
>;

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
const arrangementMissing =
  "Das Lied, das Arrangement oder die Noten wurden nicht gefunden.";
const read = (actor: Actor) => {
  authorizeArrangementRead(songActor(principal(actor)));
};
async function scoreData(content: Uint8Array) {
  if (content.byteLength > arrangementFileLimit)
    throw new UseCaseError(
      "too_large",
      "Die Notendatei darf höchstens 5 MiB groß sein.",
    );
  // Same structure check as for documents: rejects scripts, launch actions
  // and embedded files besides unreadable or empty files.
  await inspectPdf(content);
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

function write<T>(
  deps: WriteDeps,
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  authorizeArrangementWrite(songActor(principal(actor)));
  return songsWrite(deps, actor, work);
}

async function requireSong(
  tx: Pick<DatabaseReadClient, "song">,
  songId: string,
) {
  const song = await tx.song.findUnique({
    where: { id: songId },
    select: { id: true },
  });
  if (!song) throw UseCaseError.notFound(arrangementMissing);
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
  if (!row) throw UseCaseError.notFound(arrangementMissing);
  return row;
}

/** The arrangement unless it is archived. */
async function activeTarget(
  tx: Prisma.TransactionClient,
  songId: string,
  id: string,
) {
  const row = await target(tx, songId, id);
  if (row.archivedAt) throw UseCaseError.notFound(arrangementMissing);
  return row;
}

async function list(db: Database, actor: Actor, songId: string) {
  read(actor);
  await requireSong(db.readClient("songs"), songId);
  const rows = await db.readClient("songs").songArrangement.findMany({
    where: { songId },
    select: arrangementFields,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(arrangementMetadata);
}

/** A verse order must name sections of the song; otherwise the song must exist. */
async function checkSong(
  tx: Prisma.TransactionClient,
  songId: string,
  input: ArrangementInput,
) {
  if (!input.verseOrder?.length) return requireSong(tx, songId);
  const song = await tx.song.findUnique({
    where: { id: songId },
    select: { fileName: true, content: true, lyrics: true },
  });
  if (!song) throw UseCaseError.notFound(arrangementMissing);
  validateArrangementVerseOrder(input.verseOrder, song);
}

async function save(
  tx: Prisma.TransactionClient,
  songId: string,
  input: ArrangementInput,
  id?: string,
) {
  if (id) await activeTarget(tx, songId, id);
  await checkSong(tx, songId, input);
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
}

async function archive(
  tx: Prisma.TransactionClient,
  songId: string,
  id: string,
) {
  const row = await target(tx, songId, id);
  if (row.archivedAt) return arrangementMetadata(row);
  return arrangementMetadata(
    await tx.songArrangement.update({
      where: { id },
      data: { archivedAt: new Date() },
      select: arrangementFields,
    }),
  );
}

async function updateScore(
  tx: Prisma.TransactionClient,
  songId: string,
  id: string,
  content: Uint8Array,
) {
  await activeTarget(tx, songId, id);
  return arrangementMetadata(
    await tx.songArrangement.update({
      where: { id },
      data: await scoreData(content),
      select: arrangementFields,
    }),
  );
}

async function score(db: Database, songId: string, id: string) {
  const file = await db.readClient("songs").songArrangement.findFirst({
    where: { songId, id },
    select: { score: true },
  });
  if (!file?.score) throw UseCaseError.notFound(arrangementMissing);
  return file.score;
}

export function createArrangementUseCases(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: WriteDeps = { db, auth, access };
  return {
    list: (actor: Actor, { songId }: Query<"list">) => list(db, actor, songId),
    create: (actor: Actor, { songId, input }: Command<"create">) =>
      write(deps, actor, (tx) => save(tx, songId, input)),
    update: (
      actor: Actor,
      { songId, arrangementId, input }: Command<"update">,
    ) => write(deps, actor, (tx) => save(tx, songId, input, arrangementId)),
    archive: (actor: Actor, { songId, arrangementId }: Command<"archive">) =>
      write(deps, actor, (tx) => archive(tx, songId, arrangementId)),
    updateScore: (
      actor: Actor,
      { songId, arrangementId, content }: Command<"score">,
    ) =>
      write(deps, actor, (tx) =>
        updateScore(tx, songId, arrangementId, content),
      ),
    songBeamer: async (
      actor: Actor,
      { songId, arrangementId }: Query<"songBeamer">,
    ) => {
      read(actor);
      const file = await loadArrangementSongBeamer(db, songId, arrangementId);
      if (!file) throw UseCaseError.notFound(arrangementMissing);
      return file;
    },
    score: (actor: Actor, { songId, arrangementId }: Query<"score">) => {
      read(actor);
      return score(db, songId, arrangementId);
    },
  };
}
export type ArrangementUseCases = ReturnType<typeof createArrangementUseCases>;
