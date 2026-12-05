import type {
  DocumentCommand,
  DocumentItem,
  DocumentSeriesCommand,
} from "@gemeinde/contracts/documents";
import type { DocumentFileQuery } from "@gemeinde/backend/documents";
import type { DocumentSeries } from "@prisma/client";
import type { Actor } from "./access";

export const DOCUMENT_USE_CASES = Symbol("document use cases");
export type DocumentView = Omit<DocumentItem, "publishedAt"> & {
  publishedAt: Date | null;
};
export interface DocumentUseCases {
  changeSeries(
    actor: Actor,
    command: DocumentSeriesCommand,
  ): Promise<DocumentSeries>;
  change(actor: Actor, command: DocumentCommand): Promise<DocumentView>;
  listSeries(actor: Actor): Promise<DocumentSeries[]>;
  list(actor: Actor, seriesId?: string): Promise<DocumentView[]>;
  file(
    query: DocumentFileQuery,
    actor?: Actor,
    ifNoneMatch?: string,
  ): Promise<{
    content: Uint8Array<ArrayBuffer> | null;
    mediaType: string;
    etag: string;
  }>;
}
