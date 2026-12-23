import { announcementPermissions } from "@gemeinde/contracts/access";
import {
  announcementImageLimit,
  announcementInput,
  announcementItem,
  announcementVideoInput,
} from "@gemeinde/contracts/announcements";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  ApiSession,
  attachment,
  Contract,
  Current,
  Input,
  parseInput,
  Require,
} from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { RequiredFile, singleFileUpload, type UploadedFile } from "./upload";

const videoFileName = "abkuendigungen.mp4";

@ApiTags("Abkündigungen")
@ApiSession()
@Controller("api/announcements")
export class AnnouncementsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get()
  @Require(announcementPermissions)
  @Contract({
    response: announcementItem.array(),
    summary: "Abkündigungen auflisten",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "announcements.list.v1" });
  }

  @Post()
  @Require("announcement.manage")
  @singleFileUpload({
    field: "image",
    limit: announcementImageLimit,
    textFields: 1,
  })
  @Contract({
    body: announcementInput,
    formFiles: { image: true },
    response: announcementItem,
    code: 201,
    summary: "Bild mit Löschdatum hochladen",
  })
  upload(
    @Current() actor: Actor,
    @Body() body: unknown,
    @RequiredFile({ field: "image", message: "Wähle ein Bild aus." })
    image: UploadedFile,
  ) {
    return this.registry.execute(actor, {
      name: "announcements.upload.v1",
      fileName: image.originalname,
      input: parseInput(announcementInput, body),
      content: image.buffer,
    });
  }

  @Post("video")
  @HttpCode(200)
  @Require("announcement.download")
  @Contract({
    body: announcementVideoInput,
    response: "video-file",
    summary: "Abkündigungsvideo aus ausgewählten Bildern erzeugen",
  })
  async video(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof announcementVideoInput>,
  ) {
    const video = await this.registry.execute(actor, {
      name: "announcements.render-video.v1",
      input,
    });
    return new StreamableFile(video, {
      type: "video/mp4",
      disposition: attachment(videoFileName, videoFileName),
    });
  }

  @Get(":id/image")
  @Require(announcementPermissions)
  @Contract({
    params: idParam,
    response: "image-file",
    summary: "Bild einer Abkündigung ansehen",
  })
  async image(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    const image = await this.queries.execute(actor, {
      name: "announcements.preview-image.v1",
      announcementId: id,
    });
    return new StreamableFile(image.content, { type: image.mediaType });
  }

  @Delete(":id")
  @Require("announcement.manage")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Abkündigung endgültig löschen",
  })
  delete(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.registry.execute(actor, {
      name: "announcements.delete.v1",
      announcementId: id,
    });
  }
}
