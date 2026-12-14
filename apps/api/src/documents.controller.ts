import { documentPermissions } from "@gemeinde/contracts/access";
import { namedInput } from "@gemeinde/contracts/administration";
import {
  documentCoverLimit,
  documentDetailsInput,
  documentFileParam,
  documentInput,
  documentItem,
  documentPdfLimit,
  documentPublication,
  documentQuery,
  documentSeries,
  documentSeriesInput,
  latestDocumentFileParam,
} from "@gemeinde/contracts/documents";
import { idParam } from "@gemeinde/contracts/scalars";
import {
  QUERY_REGISTRY,
  type QueryRegistry,
  PUBLIC_QUERY_REGISTRY,
  type PublicQueryRegistry,
} from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  Body,
  Controller,
  Get,
  Inject,
  Req,
  Patch,
  Post,
  Res,
  StreamableFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { ApiTags } from "@nestjs/swagger";
import { Writable } from "node:stream";
import { UseCaseError } from "@gemeinde/foundation";
import { mebibytes, uploadedFile } from "./upload";
import type { Request, Response } from "express";
import type { z } from "zod";
import type { Actor } from "./access";
import {
  clientAddress,
  Contract,
  Current,
  Input,
  parseInput,
  Public,
  Require,
  ApiSession,
} from "./http";

const coverTooLarge = `Das Titelbild darf höchstens ${mebibytes(documentCoverLimit)} MiB groß sein.`;
const pdfTooLarge = `Das PDF darf höchstens ${mebibytes(documentPdfLimit)} MiB groß sein.`;

/** Both optional files; the use case decides whether a PDF is required. */
function documentFiles(request: Request) {
  return {
    pdf: uploadedFile(request, "pdf")?.buffer,
    cover: uploadedFile(request, "cover")?.buffer,
  };
}

const ReadDocument = Require(documentPermissions);
const UploadDocument = UseInterceptors(
  FileFieldsInterceptor(
    [
      { name: "pdf", maxCount: 1 },
      { name: "cover", maxCount: 1 },
    ],
    {
      storage: {
        _handleFile(
          _req: Request,
          file: { fieldname: string; stream: NodeJS.ReadableStream },
          done: (
            error?: unknown,
            info?: { buffer: Buffer; size: number },
          ) => void,
        ) {
          const cover = file.fieldname === "cover";
          const limit = cover ? documentCoverLimit : documentPdfLimit;
          const chunks: Buffer[] = [];
          let size = 0;
          const sink = new Writable({
            write(chunk: Buffer, _encoding, callback) {
              size += chunk.length;
              if (size > limit) {
                callback(
                  new UseCaseError(
                    "too_large",
                    cover ? coverTooLarge : pdfTooLarge,
                  ),
                );
                return;
              }
              chunks.push(chunk);
              callback();
            },
          });
          // Drain the part so Multer can finish processing the rejected upload.
          sink.once("error", (error) => {
            file.stream.unpipe(sink);
            file.stream.resume();
            done(error);
          });
          sink.once("finish", () =>
            done(null, { buffer: Buffer.concat(chunks, size), size }),
          );
          file.stream.pipe(sink);
        },
        _removeFile(
          _req: Request,
          file: { buffer?: Buffer },
          done: (error: null) => void,
        ) {
          delete file.buffer;
          done(null);
        },
      },
      limits: {
        files: 2,
        fields: 3,
        parts: 6,
        fieldSize: 1024,
        fileSize: documentPdfLimit + 1,
      },
    },
  ),
);

type IdParam = z.infer<typeof idParam>;
type FileParam = z.infer<typeof documentFileParam>;
type LatestFileParam = z.infer<typeof latestDocumentFileParam>;

const documentFile = "document-file";

@ApiTags("Dokumente")
@ApiSession()
@Controller("api")
export class DocumentsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get("document-series")
  @ReadDocument
  @Contract({
    response: documentSeries.array(),
    summary: "Dokumentserien auflisten",
  })
  series(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "document-series.list.v1" });
  }

  @Post("document-series")
  @ReadDocument
  @Contract({
    body: documentSeriesInput,
    response: documentSeries,
    code: 201,
    summary: "Dokumentserie anlegen",
  })
  createSeries(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof documentSeriesInput>,
  ) {
    return this.registry.execute(actor, {
      name: "document-series.create.v1",
      input,
    });
  }

  @Patch("document-series/:id")
  @ReadDocument
  @Contract({
    params: idParam,
    body: namedInput,
    response: documentSeries,
    summary: "Dokumentserie umbenennen",
  })
  renameSeries(
    @Current() actor: Actor,
    @Input("params") { id }: IdParam,
    @Input("body") { name }: z.infer<typeof namedInput>,
  ) {
    return this.registry.execute(actor, {
      name: "document-series.rename.v1",
      seriesId: id,
      title: name,
    });
  }

  @Get("documents")
  @ReadDocument
  @Contract({
    query: documentQuery,
    response: documentItem.array(),
    summary: "Einzeldokumente oder Ausgaben einer Serie auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("query") { seriesId }: z.infer<typeof documentQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "documents.list-editions.v1",
      seriesId,
    });
  }

  @Post("documents")
  @ReadDocument
  @UploadDocument
  @Contract({
    body: documentInput,
    formFiles: { pdf: true, cover: false },
    response: documentItem,
    code: 201,
    summary: "Dokument als Entwurf hochladen",
  })
  create(
    @Current() actor: Actor,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.registry.execute(actor, {
      name: "documents.upload-draft.v1",
      input: parseInput(documentInput, body),
      files: documentFiles(request),
    });
  }

  @Patch("documents/:id")
  @ReadDocument
  @UploadDocument
  @Contract({
    params: idParam,
    body: documentDetailsInput,
    formFiles: { pdf: false, cover: false },
    response: documentItem,
    summary: "Entwurf bearbeiten",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") { id }: IdParam,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.registry.execute(actor, {
      name: "documents.update-draft.v1",
      documentId: id,
      input: parseInput(documentDetailsInput, body),
      files: documentFiles(request),
    });
  }

  @Patch("documents/:id/publication")
  @ReadDocument
  @Contract({
    params: idParam,
    body: documentPublication,
    response: documentItem,
    summary: "Dokument veröffentlichen oder zurückziehen",
  })
  publication(
    @Current() actor: Actor,
    @Input("params") { id }: IdParam,
    @Input("body") { published }: z.infer<typeof documentPublication>,
  ) {
    return this.registry.execute(actor, {
      name: published ? "documents.publish.v1" : "documents.withdraw.v1",
      documentId: id,
    });
  }

  @Get("documents/:id/files/:file")
  @ReadDocument
  @Contract({
    params: documentFileParam,
    response: documentFile,
    summary: "Datei eines Dokuments für die Redaktion öffnen",
  })
  preview(
    @Current() actor: Actor,
    @Input("params") { id, file }: FileParam,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.serve(
      response,
      file,
      this.queries.execute(actor, {
        name: "documents.preview-file.v1",
        documentId: id,
        file,
      }),
    );
  }

  @Public()
  @Get("public/documents/:id/:file")
  @Contract({
    params: documentFileParam,
    response: documentFile,
    summary: "Veröffentlichte Datei einer einzelnen Ausgabe",
  })
  publicFile(
    @Input("params") { id, file }: FileParam,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    return this.servePublic(
      response,
      file,
      this.publicQueries.execute(
        {
          ip: clientAddress(request),
          ifNoneMatch: request.get("If-None-Match"),
        },
        { name: "documents.get-published-file.v1", documentId: id, file },
      ),
      "public, max-age=60, must-revalidate",
    );
  }

  @Public()
  @Get("public/document-series/:slug/latest/:file")
  @Contract({
    params: latestDocumentFileParam,
    response: documentFile,
    summary: "Datei der aktuellsten veröffentlichten Ausgabe einer Serie",
  })
  latest(
    @Input("params") { slug, file }: LatestFileParam,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    return this.servePublic(
      response,
      file,
      this.publicQueries.execute(
        {
          ip: clientAddress(request),
          ifNoneMatch: request.get("If-None-Match"),
        },
        { name: "document-series.get-latest-file.v1", slug: slug, file },
      ),
      "public, max-age=15, must-revalidate",
    );
  }

  private fileHeaders(response: Response, file: FileParam["file"]) {
    response.setHeader(
      "Content-Security-Policy",
      "sandbox; default-src 'none'; frame-ancestors 'none'",
    );
    response.setHeader(
      "Content-Disposition",
      file === "ausgabe.pdf" ? 'attachment; filename="ausgabe.pdf"' : "inline",
    );
  }

  private async servePublic(
    response: Response,
    file: FileParam["file"],
    download: Parameters<DocumentsController["serve"]>[2],
    cache: string,
  ) {
    const asset = await download;
    response.setHeader("Cache-Control", cache);
    response.setHeader("ETag", asset.etag);
    this.fileHeaders(response, file);
    if (!asset.content) {
      response.status(304).end();
      return;
    }
    response.setHeader("Content-Type", asset.mediaType);
    response.send(
      Buffer.from(
        asset.content.buffer,
        asset.content.byteOffset,
        asset.content.byteLength,
      ),
    );
  }

  private async serve(
    response: Response,
    file: FileParam["file"],
    download: Promise<{
      content: Uint8Array<ArrayBuffer> | null;
      mediaType: string;
      etag: string;
    }>,
  ) {
    const asset = await download;
    if (asset.content === null) throw new Error("Missing file body");
    this.fileHeaders(response, file);
    return new StreamableFile(asset.content, { type: asset.mediaType });
  }
}
