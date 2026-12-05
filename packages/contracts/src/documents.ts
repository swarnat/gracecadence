import { z } from "zod";
import { date, id, instant, name } from "./scalars.js";

const archiveDate = instant.nullable();
const idParam = z.object({ id });

export const documentSlug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const documentSeriesInput = z.object({ name, slug: documentSlug });
export const documentSeries = documentSeriesInput.extend({ id });
export const documentDetailsInput = z.object({ title: name, issueDate: date });
export const documentInput = documentDetailsInput.extend({
  seriesId: id.optional(),
});
export const documentItem = documentDetailsInput.extend({
  id,
  seriesId: id.nullable(),
  publishedAt: archiveDate,
  hasCover: z.boolean(),
});
export const documentQuery = z.object({ seriesId: id.optional() });
export const documentFile = z.enum(["ausgabe.pdf", "titelbild"]);
export const documentFileParam = idParam.extend({ file: documentFile });
export const latestDocumentFileParam = z.object({
  slug: documentSlug,
  file: documentFile,
});
export const documentPublication = z.object({ published: z.boolean() });
export const documentPdfLimit = 15 * 1024 * 1024;
export const documentCoverLimit = 3 * 1024 * 1024;

const files = z.object({
  pdf: z.instanceof(Uint8Array).optional(),
  cover: z.instanceof(Uint8Array).optional(),
});
export const documentSeriesCommand = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("document-series.create.v1"),
    input: documentSeriesInput,
  }),
  z.object({
    name: z.literal("document-series.rename.v1"),
    seriesId: id,
    title: name,
  }),
]);
export const documentCommand = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("documents.upload-draft.v1"),
    input: documentInput,
    files,
  }),
  z.object({
    name: z.literal("documents.update-draft.v1"),
    documentId: id,
    input: documentDetailsInput,
    files,
  }),
  z.object({ name: z.literal("documents.publish.v1"), documentId: id }),
  z.object({ name: z.literal("documents.withdraw.v1"), documentId: id }),
]);
export const documentQueries = z.discriminatedUnion("name", [
  z.object({ name: z.literal("document-series.list.v1") }),
  z.object({
    name: z.literal("documents.list-editions.v1"),
    ...documentQuery.shape,
  }),
  z.object({
    name: z.literal("documents.preview-file.v1"),
    documentId: id,
    file: documentFile,
  }),
  z.object({
    name: z.literal("documents.get-published-file.v1"),
    documentId: id,
    file: documentFile,
  }),
  z.object({
    name: z.literal("document-series.get-latest-file.v1"),
    ...latestDocumentFileParam.shape,
  }),
]);

export type DocumentSeriesCommand = z.infer<typeof documentSeriesCommand>;
export type DocumentCommand = z.infer<typeof documentCommand>;
export type DocumentQuery = z.infer<typeof documentQueries>;
export type DocumentSeriesInput = z.infer<typeof documentSeriesInput>;
export type DocumentItem = z.infer<typeof documentItem>;
