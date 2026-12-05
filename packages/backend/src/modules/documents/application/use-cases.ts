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
import { UseCaseError } from "@gemeinde/foundation";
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

function assertManage(actor: Actor) {
  if (!actor.canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}
function assertWrite(actor: Actor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  assertManage(actor);
}
function required<T>(record: T | null): T {
  if (record === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return record;
}

export async function changeDocumentSeries<Series>(
  command: DocumentSeriesCommand,
  actor: Actor,
  port: Transaction<SeriesTransaction<Series>>,
) {
  assertWrite(actor);
  const parsed = documentSeriesCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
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
  const parsed = documentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  if (
    request.name === "documents.publish.v1" ||
    request.name === "documents.withdraw.v1"
  ) {
    return port.inTransaction(async (tx) => {
      const document = required(await tx.load(request.documentId));
      const published = request.name === "documents.publish.v1";
      if (!!document.publishedAt === published) return document;
      if (published) {
        const content = required(
          await tx.pdfForPublication(request.documentId),
        );
        await port.inspectPdf(content);
      }
      return tx.publishAt(request.documentId, published ? port.now() : null);
    });
  }

  const { pdf, cover } = request.files;
  if (request.name === "documents.upload-draft.v1") {
    if (!pdf)
      throw new UseCaseError("invalid", "Eine PDF-Datei ist erforderlich.");
    if (request.input.seriesId && !cover)
      throw new UseCaseError(
        "invalid",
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
      if (required(await tx.load(id)).publishedAt)
        throw new UseCaseError(
          "conflict",
          "Ziehe die Veröffentlichung vor der Bearbeitung zurück.",
        );
      await tx.update(id, request.input);
    } else {
      if (
        request.input.seriesId &&
        !(await tx.seriesExists(request.input.seriesId))
      )
        throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
      id = await tx.create(request.input);
    }
    for (const file of files) await tx.saveFile(id, file);
    return required(await tx.load(id));
  });
}

export function listDocumentSeries<Series>(
  _query: Query<"document-series.list.v1">,
  actor: Actor,
  list: () => Promise<Series[]>,
) {
  assertManage(actor);
  return list();
}
export function listDocumentEditions<View>(
  query: Query<"documents.list-editions.v1">,
  actor: Actor,
  list: (id?: string) => Promise<View[]>,
) {
  assertManage(actor);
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
    if (!actor) throw new UseCaseError("forbidden", "Forbidden");
    assertManage(actor);
  }
  return required(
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
