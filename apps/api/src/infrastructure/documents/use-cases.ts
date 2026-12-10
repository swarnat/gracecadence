import { createHash } from "node:crypto";
import {
  changeDocument,
  changeDocumentSeries,
  getDocumentFile,
  listDocumentEditions,
  listDocumentSeries,
  type DocumentTransaction,
} from "@gemeinde/backend/documents";
import { documentPermissions } from "@gemeinde/shared";
import type { DocumentSeries, Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { DocumentUseCases, DocumentView } from "../../document-use-cases";
import { dateObject } from "../../primitives";
import { verifyWriteActor } from "../../security";
import { inspectPdf } from "../../pdf-inspection";

const documentSelect = {
  id: true,
  title: true,
  issueDate: true,
  seriesId: true,
  publishedAt: true,
  files: { where: { kind: "COVER" }, select: { id: true } },
} satisfies Prisma.DocumentSelect;
const editionOrder = [
  { issueDate: "desc" },
  { createdAt: "desc" },
  { id: "desc" },
] satisfies Prisma.DocumentOrderByWithRelationInput[];

function metadata({
  files,
  issueDate,
  ...document
}: Prisma.DocumentGetPayload<{ select: typeof documentSelect }>) {
  return {
    ...document,
    issueDate: issueDate.toISOString().slice(0, 10),
    hasCover: files.length > 0,
  };
}

function documents(
  tx: Prisma.TransactionClient,
): DocumentTransaction<DocumentView> {
  return {
    async load(id) {
      const row = await tx.document.findUnique({
        where: { id },
        select: documentSelect,
      });
      return row && metadata(row);
    },
    async seriesExists(id) {
      return !!(await tx.documentSeries.findUnique({
        where: { id },
        select: { id: true },
      }));
    },
    async create({ issueDate, ...data }) {
      const { id } = await tx.document.create({
        data: { ...data, issueDate: dateObject(issueDate) },
        select: { id: true },
      });
      return id;
    },
    async update(id, { issueDate, ...data }) {
      await tx.document.update({
        where: { id },
        data: { ...data, issueDate: dateObject(issueDate) },
      });
    },
    async saveFile(documentId, { content, ...file }) {
      const data = { ...file, content: Buffer.from(content) };
      await tx.documentFile.upsert({
        where: { documentId_kind: { documentId, kind: file.kind } },
        create: { documentId, ...data },
        update: data,
        select: { id: true },
      });
    },
    async pdfForPublication(documentId) {
      const file = await tx.documentFile.findUnique({
        where: { documentId_kind: { documentId, kind: "PDF" } },
        select: { content: true },
      });
      return file?.content ?? null;
    },
    async publishAt(id, publishedAt) {
      return metadata(
        await tx.document.update({
          where: { id },
          data: { publishedAt },
          select: documentSelect,
        }),
      );
    },
  };
}

export function createDocumentUseCases(
  db: Database,
  auth: Auth,
  access: Access,
): DocumentUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      now: () => new Date(),
      inspectPdf,
      checksum: (content: Uint8Array) =>
        createHash("sha256").update(content).digest("hex"),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "documents",
          actor.personId,
          (tx) => work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  const documentActor = (actor: Actor) => ({
    simulation: actor.simulation,
    canManage: documentPermissions.some((permission) =>
      allows(actor.rights, permission),
    ),
  });

  return {
    changeSeries: (actor, command) =>
      changeDocumentSeries<DocumentSeries>(
        command,
        documentActor(actor),
        port(actor, (tx) => ({
          create: (input) => tx.documentSeries.create({ data: input }),
          rename: (id, name) =>
            tx.documentSeries.update({ where: { id }, data: { name } }),
        })),
      ),
    change: (actor, command) =>
      changeDocument<DocumentView>(
        command,
        documentActor(actor),
        port(actor, documents),
      ),
    listSeries: (actor) =>
      listDocumentSeries(
        { name: "document-series.list.v1" },
        documentActor(actor),
        () =>
          db.readClient("documents").documentSeries.findMany({
            orderBy: [{ name: "asc" }, { slug: "asc" }],
          }),
      ),
    list: (actor, seriesId) =>
      listDocumentEditions(
        { name: "documents.list-editions.v1", seriesId },
        documentActor(actor),
        async (selected) =>
          (
            await db.readClient("documents").document.findMany({
              where: { seriesId: selected ?? null },
              select: documentSelect,
              orderBy: editionOrder,
            })
          ).map(metadata),
      ),
    file: (query, actor, ifNoneMatch) =>
      getDocumentFile(
        query,
        actor && documentActor(actor),
        async (selection) => {
          const latest = "slug" in selection;
          const client = db.readClient("documents");
          const documentId = latest
            ? (
                await client.document.findFirst({
                  where: {
                    publishedAt: { not: null },
                    series: { slug: selection.slug },
                  },
                  orderBy: editionOrder,
                  select: { id: true },
                })
              )?.id
            : selection.documentId;
          if (!documentId) return null;
          const where = {
            kind: selection.kind,
            documentId,
            document: selection.publishedOnly
              ? { publishedAt: { not: null } }
              : undefined,
          };
          if (ifNoneMatch) {
            const metadata = await client.documentFile.findFirst({
              where,
              select: { checksum: true, mediaType: true },
            });
            if (!metadata) return null;
            const etag = '"' + metadata.checksum + '"';
            if (
              ifNoneMatch === "*" ||
              ifNoneMatch
                .split(",")
                .some((tag) => tag.trim().replace(/^W\//, "") === etag)
            )
              return { content: null, mediaType: metadata.mediaType, etag };
          }
          const file = await client.documentFile.findFirst({
            where,
            select: { content: true, mediaType: true, checksum: true },
          });
          return (
            file && {
              content: file.content,
              mediaType: file.mediaType,
              etag: '"' + file.checksum + '"',
            }
          );
        },
      ),
  };
}
