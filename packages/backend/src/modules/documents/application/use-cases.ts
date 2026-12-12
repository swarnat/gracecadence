import {
  documentCommand,
  documentSeriesCommand,
  documentPdfLimit,
  documentCoverLimit,
  type DocumentCommand,
  type DocumentSeriesCommand,
  type DocumentSeriesInput,
  type DocumentQuery,
} from "@gemeinde/contracts/documents";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  validateDocumentUpload,
  type DocumentFileKind,
} from "../domain/upload.js";

type Query<Name extends DocumentQuery["name"]> = Extract<
  DocumentQuery,
  { name: Name }
>;
type Actor = { simulation: boolean; canManage: boolean };
type DocumentDetails = { title: string; issueDate: string };
type Transaction<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
export interface SeriesTransaction<Series> {
  create(input: DocumentSeriesInput): Promise<Series>;
  rename(id: string, name: string): Promise<Series>;
}
type FileUpload = {
  kind: DocumentFileKind;
  content: Uint8Array;
  mediaType: string;
  size: number;
  checksum: string;
};
export interface DocumentTransaction<
  View extends { publishedAt: Date | null },
> {
  load(id: string): Promise<View | null>;
  seriesExists(id: string): Promise<boolean>;
  create(input: DocumentDetails & { seriesId?: string }): Promise<string>;
  update(id: string, input: DocumentDetails): Promise<void>;
  saveFile(id: string, file: FileUpload): Promise<void>;
  pdfForPublication(id: string): Promise<Uint8Array | null>;
  publishAt(id: string, at: Date | null): Promise<View>;
}

function assertWrite(actor: Actor) {
  assertWritable(actor);
  requireAllowed(actor.canManage);
}
export async function changeDocumentSeries<Series>(
  command: DocumentSeriesCommand,
  actor: Actor,
  port: Transaction<SeriesTransaction<Series>>,
) {
  assertWrite(actor);
  const request = parseInput(documentSeriesCommand, command);
  return port.inTransaction((tx) =>
    request.name === "document-series.create.v1"
      ? tx.create(request.input)
      : tx.rename(request.seriesId, request.title),
  );
}

export async function changeDocument<View extends { publishedAt: Date | null }>(
  command: DocumentCommand,
  actor: Actor,
  port: Transaction<DocumentTransaction<View>> & {
    now(): Date;
    checksum(content: Uint8Array): string;
    inspectPdf(content: Uint8Array): Promise<void>;
  },
) {
  assertWrite(actor);
  const request = parseInput(documentCommand, command);
  if (
    request.name === "documents.publish.v1" ||
    request.name === "documents.withdraw.v1"
  ) {
    return port.inTransaction(async (tx) => {
      const document = requireFound(await tx.load(request.documentId));
      const published = request.name === "documents.publish.v1";
      if (!!document.publishedAt === published) return document;
      if (published) {
        const content = requireFound(
          await tx.pdfForPublication(request.documentId),
        );
        await port.inspectPdf(content);
      }
      return tx.publishAt(request.documentId, published ? port.now() : null);
    });
  }

  const { pdf, cover } = request.files;
  if (request.name === "documents.upload-draft.v1") {
    if (!pdf) throw UseCaseError.invalid("Eine PDF-Datei ist erforderlich.");
    if (request.input.seriesId && !cover)
      throw UseCaseError.invalid(
        "Für Ausgaben einer Serie ist ein Titelbild erforderlich.",
      );
  }
  const files: FileUpload[] = [];
  function addFile(content: Uint8Array, kind: DocumentFileKind, limit: number) {
    const mediaType = validateDocumentUpload(content, kind, limit);
    files.push({
      content,
      kind,
      mediaType,
      size: content.length,
      checksum: port.checksum(content),
    });
  }
  if (pdf) {
    addFile(pdf, "PDF", documentPdfLimit);
    await port.inspectPdf(pdf);
  }
  if (cover) addFile(cover, "COVER", documentCoverLimit);

  return port.inTransaction(async (tx) => {
    let id: string;
    if (request.name === "documents.update-draft.v1") {
      id = request.documentId;
      if (requireFound(await tx.load(id)).publishedAt)
        throw UseCaseError.conflict(
          "Ziehe die Veröffentlichung vor der Bearbeitung zurück.",
        );
      await tx.update(id, request.input);
    } else {
      if (
        request.input.seriesId &&
        !(await tx.seriesExists(request.input.seriesId))
      )
        throw UseCaseError.notFound();
      id = await tx.create(request.input);
    }
    for (const file of files) await tx.saveFile(id, file);
    return requireFound(await tx.load(id));
  });
}

export function listDocumentSeries<Series>(
  _query: Query<"document-series.list.v1">,
  actor: Actor,
  list: () => Promise<Series[]>,
) {
  requireAllowed(actor.canManage);
  return list();
}
export function listDocumentEditions<View>(
  query: Query<"documents.list-editions.v1">,
  actor: Actor,
  list: (id?: string) => Promise<View[]>,
) {
  requireAllowed(actor.canManage);
  return list(query.seriesId);
}
export type DocumentFileQuery =
  | Query<"documents.preview-file.v1">
  | Query<"documents.get-published-file.v1">
  | Query<"document-series.get-latest-file.v1">;
export type DocumentFileSelector =
  | { kind: DocumentFileKind; documentId: string; publishedOnly: boolean }
  | { kind: DocumentFileKind; slug: string; publishedOnly: true };

export async function getDocumentFile<File>(
  query: DocumentFileQuery,
  actor: Actor | undefined,
  load: (selector: DocumentFileSelector) => Promise<File | null>,
) {
  const kind: DocumentFileKind = query.file === "ausgabe.pdf" ? "PDF" : "COVER";
  if (query.name === "documents.preview-file.v1") {
    if (!actor) throw UseCaseError.forbidden();
    requireAllowed(actor.canManage);
  }
  return requireFound(
    await load(
      query.name === "document-series.get-latest-file.v1"
        ? { kind, slug: query.slug, publishedOnly: true }
        : {
            kind,
            documentId: query.documentId,
            publishedOnly: query.name === "documents.get-published-file.v1",
          },
    ),
  );
}
