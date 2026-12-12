import { createHash } from "node:crypto";
import {
  changeDocument,
  changeDocumentSeries,
  documentActor,
  getDocumentFile,
  listDocumentEditions,
  listDocumentSeries,
  type DocumentFileQuery,
  type DocumentTransaction,
} from "@gemeinde/backend/documents";
import type { DocumentSeries, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { DocumentUseCases, DocumentView } from "../../document-use-cases";
import { dateObject } from "../../primitives";
import { inspectPdf } from "../../pdf-inspection";
import type { WriteDeps } from "../write-transaction";
import { documentsWrite } from "./write";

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

type FileSelector = Parameters<Parameters<typeof getDocumentFile>[2]>[0];
type FileWhere = Prisma.DocumentFileWhereInput;

const capabilities = (actor: Actor) => documentActor(principal(actor));
const etagOf = (checksum: string) => '"' + checksum + '"';

/** The port of a document write: clock, file checks and transaction. */
function port<Tx>(
  deps: WriteDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
) {
  return {
    now: () => new Date(),
    inspectPdf,
    checksum: (content: Uint8Array) =>
      createHash("sha256").update(content).digest("hex"),
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      documentsWrite(deps, actor, (tx) => work(transaction(tx))),
  };
}

function series(tx: Prisma.TransactionClient) {
  return {
    create: (input: Prisma.DocumentSeriesCreateInput) =>
      tx.documentSeries.create({ data: input }),
    rename: (id: string, name: string) =>
      tx.documentSeries.update({ where: { id }, data: { name } }),
  };
}

async function listEditions(db: Database, seriesId: string | undefined) {
  const rows = await db.readClient("documents").document.findMany({
    where: { seriesId: seriesId ?? null },
    select: documentSelect,
    orderBy: editionOrder,
  });
  return rows.map(metadata);
}

/** The document of the selection: the given one or the latest published of a series. */
async function selectedDocumentId(db: Database, selection: FileSelector) {
  if (!("slug" in selection)) return selection.documentId;
  const latest = await db.readClient("documents").document.findFirst({
    where: { publishedAt: { not: null }, series: { slug: selection.slug } },
    orderBy: editionOrder,
    select: { id: true },
  });
  return latest?.id;
}

function matchesEtag(ifNoneMatch: string, etag: string) {
  return (
    ifNoneMatch === "*" ||
    ifNoneMatch
      .split(",")
      .some((tag) => tag.trim().replace(/^W\//, "") === etag)
  );
}

/** Answers a conditional request without loading the content, if it matches. */
async function unchangedFile(
  db: Database,
  where: FileWhere,
  ifNoneMatch: string,
) {
  const file = await db.readClient("documents").documentFile.findFirst({
    where,
    select: { checksum: true, mediaType: true },
  });
  if (!file) return null;
  const etag = etagOf(file.checksum);
  return matchesEtag(ifNoneMatch, etag)
    ? { content: null, mediaType: file.mediaType, etag }
    : undefined;
}

async function loadFile(
  db: Database,
  selection: FileSelector,
  ifNoneMatch?: string,
) {
  const documentId = await selectedDocumentId(db, selection);
  if (!documentId) return null;
  const where: FileWhere = {
    kind: selection.kind,
    documentId,
    document: selection.publishedOnly
      ? { publishedAt: { not: null } }
      : undefined,
  };
  if (ifNoneMatch) {
    const unchanged = await unchangedFile(db, where, ifNoneMatch);
    if (unchanged !== undefined) return unchanged;
  }
  const file = await db.readClient("documents").documentFile.findFirst({
    where,
    select: { content: true, mediaType: true, checksum: true },
  });
  return (
    file && {
      content: file.content,
      mediaType: file.mediaType,
      etag: etagOf(file.checksum),
    }
  );
}

export function createDocumentUseCases(
  db: Database,
  auth: Auth,
  access: Access,
): DocumentUseCases {
  const deps: WriteDeps = { db, auth, access };
  return {
    changeSeries: (actor, command) =>
      changeDocumentSeries<DocumentSeries>(
        command,
        capabilities(actor),
        port(deps, actor, series),
      ),
    change: (actor, command) =>
      changeDocument<DocumentView>(
        command,
        capabilities(actor),
        port(deps, actor, documents),
      ),
    listSeries: (actor) =>
      listDocumentSeries(
        { name: "document-series.list.v1" },
        capabilities(actor),
        () =>
          db.readClient("documents").documentSeries.findMany({
            orderBy: [{ name: "asc" }, { slug: "asc" }],
          }),
      ),
    list: (actor, seriesId) =>
      listDocumentEditions(
        { name: "documents.list-editions.v1", seriesId },
        capabilities(actor),
        (selected) => listEditions(db, selected),
      ),
    file: (query: DocumentFileQuery, actor, ifNoneMatch) =>
      getDocumentFile(query, actor && capabilities(actor), (selection) =>
        loadFile(db, selection, ifNoneMatch),
      ),
  };
}
