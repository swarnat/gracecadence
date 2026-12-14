import {
  documentSeriesCreateCommand,
  documentSeriesGetLatestFileQuery,
  documentSeriesListQuery,
  documentSeriesRenameCommand,
  documentsGetPublishedFileQuery,
  documentsListEditionsQuery,
  documentsPreviewFileQuery,
  documentsPublishCommand,
  documentsUpdateDraftCommand,
  documentsUploadDraftCommand,
  documentsWithdrawCommand,
} from "@gemeinde/contracts/documents";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createDocumentUseCases,
  type DocumentUseCases,
} from "../infrastructure/documents/use-cases";
import { limited, rateLimits } from "../rate-limits";
import { recordProvider } from "./record-provider";

const DOCUMENT_USE_CASES = Symbol("document use cases");
export const DOCUMENT_OPERATIONS = Symbol("document operations");

type FileContext = { ip?: string; ifNoneMatch?: string };

function documentOperations({
  documents,
  auth,
}: {
  documents: DocumentUseCases;
  auth: Auth;
}) {
  const publishedFile = limited(
    auth.rateLimit,
    rateLimits.publicFile,
    (
      context: FileContext,
      query: Parameters<typeof documents.publishedFile>[1],
    ) => documents.publishedFile(context, query),
  );
  return {
    commands: [
      operation(documentSeriesCreateCommand, documents.changeSeries),
      operation(documentSeriesRenameCommand, documents.changeSeries),
      operation(documentsUploadDraftCommand, documents.change),
      operation(documentsUpdateDraftCommand, documents.change),
      operation(documentsPublishCommand, documents.change),
      operation(documentsWithdrawCommand, documents.change),
    ],
    queries: [
      operation(documentSeriesListQuery, documents.listSeries),
      operation(documentsListEditionsQuery, documents.list),
      operation(documentsPreviewFileQuery, documents.previewFile),
    ],
    publicQueries: [
      operation(documentsGetPublishedFileQuery, publishedFile),
      operation(documentSeriesGetLatestFileQuery, publishedFile),
    ],
  };
}
export type DocumentOperations = ReturnType<typeof documentOperations>;

export const documentProviders: Provider[] = [
  {
    provide: DOCUMENT_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createDocumentUseCases,
  },
  recordProvider(
    DOCUMENT_OPERATIONS,
    { documents: DOCUMENT_USE_CASES, auth: Auth },
    documentOperations,
  ),
];
