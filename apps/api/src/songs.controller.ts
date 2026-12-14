import { id, idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  Controller,
  Get,
  Inject,
  Post,
  Patch,
  Put,
  StreamableFile,
} from "@nestjs/common";
import {
  arrangementFileLimit,
  arrangementInput,
  arrangementUpload,
  arrangementView,
  songDetailsInput,
  songTag,
  type ArrangementInput,
  type SongDetailsInput,
  songDetail,
  songFileLimit,
  songList,
  songQuery,
  songReadPermissions,
  songSummary,
  songUpload,
  songWritePermissions,
} from "@gemeinde/contracts/songs";
import { ApiTags } from "@nestjs/swagger";
import type { z } from "zod";
import type { Actor } from "./access";
import { RequiredFile, singleFileUpload, type UploadedFile } from "./upload";
import {
  attachment,
  Contract,
  Current,
  Input,
  Require,
  ApiSession,
} from "./http";

type IdParam = z.infer<typeof idParam>;
const arrangementParams = idParam.extend({ arrangementId: id });
type ArrangementParams = z.infer<typeof arrangementParams>;

@ApiTags("Lieddatenbank")
@ApiSession()
@Controller("api/songs")
export class SongsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  // Declared before ":id" so that "tags" is not read as a song id.
  @Get("tags")
  @Require(songReadPermissions)
  @Contract({
    response: songTag.array(),
    summary: "Verwendete Schlagworte der Lieddatenbank auflisten",
  })
  tags(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "songs.tags.list.v1" });
  }

  @Put(":id/details")
  @Require(songWritePermissions)
  @Contract({
    params: idParam,
    body: songDetailsInput,
    response: songDetail,
    summary: "Links und Schlagworte eines Lieds speichern",
  })
  updateDetails(
    @Current() actor: Actor,
    @Input("params") { id }: IdParam,
    @Input("body") input: SongDetailsInput,
  ) {
    return this.registry.execute(actor, {
      name: "songs.update-details.v1",
      songId: id,
      input,
    });
  }

  @Get(":id/arrangements")
  @Contract({
    params: idParam,
    response: arrangementView.array(),
    summary: "Arrangements eines Lieds auflisten",
  })
  arrangements(@Current() actor: Actor, @Input("params") { id }: IdParam) {
    return this.queries.execute(actor, {
      name: "songs.arrangements.list.v1",
      songId: id,
    });
  }
  @Post(":id/arrangements")
  @Contract({
    params: idParam,
    body: arrangementInput,
    response: arrangementView,
    code: 201,
    summary: "Arrangement anlegen",
  })
  addArrangement(
    @Current() actor: Actor,
    @Input("params") { id }: IdParam,
    @Input("body") input: ArrangementInput,
  ) {
    return this.registry.execute(actor, {
      name: "songs.arrangements.create.v1",
      songId: id,
      input,
    });
  }
  @Patch(":id/arrangements/:arrangementId")
  @Contract({
    params: arrangementParams,
    body: arrangementInput,
    response: arrangementView,
    summary: "Arrangement bearbeiten",
  })
  updateArrangement(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: ArrangementParams,
    @Input("body") input: ArrangementInput,
  ) {
    return this.registry.execute(actor, {
      name: "songs.arrangements.update.v1",
      songId: id,
      arrangementId,
      input,
    });
  }
  @Patch(":id/arrangements/:arrangementId/archive")
  @Contract({
    params: arrangementParams,
    response: arrangementView,
    summary: "Arrangement archivieren",
  })
  archiveArrangement(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: ArrangementParams,
  ) {
    return this.registry.execute(actor, {
      name: "songs.arrangements.archive.v1",
      songId: id,
      arrangementId,
    });
  }
  @Put(":id/arrangements/:arrangementId/score")
  @Require("song.edit")
  @singleFileUpload({ field: "file", limit: arrangementFileLimit })
  @Contract({
    params: arrangementParams,
    body: arrangementUpload,
    formFiles: { file: true },
    response: arrangementView,
    summary: "Noten-PDF hochladen",
  })
  uploadScore(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: ArrangementParams,
    @RequiredFile({ field: "file", message: "Wähle eine PDF-Datei aus." })
    file: UploadedFile,
  ) {
    return this.registry.execute(actor, {
      name: "songs.arrangements.save-score.v1",
      songId: id,
      arrangementId,
      content: file.buffer,
    });
  }
  @Get(":id/arrangements/:arrangementId/songbeamer.sng")
  @Contract({
    params: arrangementParams,
    response: "binary-file",
    summary: "Arrangement als SongBeamer-Datei herunterladen",
  })
  async songBeamer(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: ArrangementParams,
  ) {
    const file = await this.queries.execute(actor, {
      name: "songs.arrangements.download-songbeamer.v1",
      songId: id,
      arrangementId,
    });
    return new StreamableFile(file.content, {
      type: "application/octet-stream",
      disposition: attachment(file.fileName, "lied.sng"),
    });
  }

  @Get(":id/arrangements/:arrangementId/score")
  @Contract({
    params: arrangementParams,
    response: "pdf-file",
    summary: "Noten-PDF herunterladen",
  })
  async score(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: ArrangementParams,
  ) {
    const bytes = await this.queries.execute(actor, {
      name: "songs.arrangements.download-score.v1",
      songId: id,
      arrangementId,
    });
    return new StreamableFile(bytes, {
      type: "application/pdf",
      disposition: 'attachment; filename="noten.pdf"',
    });
  }

  @Get()
  @Require(songReadPermissions)
  @Contract({
    query: songQuery,
    response: songList,
    summary: "Lieddatenbank durchsuchen",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: z.infer<typeof songQuery>,
  ) {
    return this.queries.execute(actor, { name: "songs.search.v1", filter });
  }

  @Get(":id")
  @Require(songReadPermissions)
  @Contract({
    params: idParam,
    response: songDetail,
    summary: "Liedtext ansehen",
  })
  detail(@Current() actor: Actor, @Input("params") { id }: IdParam) {
    return this.queries.execute(actor, {
      name: "songs.get-lyrics.v1",
      songId: id,
    });
  }

  @Post()
  @Require(songWritePermissions)
  @singleFileUpload({ field: "file", limit: songFileLimit })
  @Contract({
    body: songUpload,
    formFiles: { file: true },
    response: songSummary,
    code: 201,
    summary: "SongBeamer-Datei importieren",
  })
  async importSong(
    @Current() actor: Actor,
    @RequiredFile({ field: "file", message: "Wähle eine .sng-Datei aus." })
    file: UploadedFile,
  ) {
    return this.registry.execute(actor, {
      name: "songs.import-songbeamer.v1",
      fileName: file.originalname,
      content: file.buffer,
    });
  }

  @Get(":id/file")
  @Require(songReadPermissions)
  @Contract({
    params: idParam,
    response: "binary-file",
    summary: "SongBeamer-Datei herunterladen",
  })
  async download(@Current() actor: Actor, @Input("params") { id }: IdParam) {
    const song = await this.queries.execute(actor, {
      name: "songs.download-original.v1",
      songId: id,
    });
    return new StreamableFile(song.content, {
      type: "application/octet-stream",
      disposition: attachment(song.fileName, "lied.sng"),
    });
  }
}
