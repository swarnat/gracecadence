import {
  imageFileLimit,
  imageFolderCreateInput,
  imageFolderInput,
  imageGroupOption,
  imagePage,
  imagesFilter,
  imageUpdateInput,
  imageUploadInput,
  imageUse,
  imageVariant,
} from "@gemeinde/contracts/images";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Patch,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input, parseInput } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { RequiredFile, singleFileUpload, type UploadedFile } from "./upload";

@ApiTags("Bilder")
@ApiSession()
@Controller("api/images")
export class ImagesController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: imagesFilter,
    response: imagePage,
    summary: "Ordner und Bilder einer Gruppe auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof imagesFilter>,
  ) {
    return this.queries.execute(actor, { name: "images.list.v1", filter });
  }

  @Get("groups")
  @Contract({
    response: imageGroupOption.array(),
    summary: "Gruppen auflisten, deren Bilder das Konto sehen darf",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "images.list-groups.v1" });
  }

  @Post()
  @singleFileUpload({ field: "image", limit: imageFileLimit, textFields: 2 })
  @Contract({
    body: imageUploadInput,
    formFiles: { image: true },
    response: idParam,
    code: 201,
    summary: "Bild für eine Gruppe hochladen",
  })
  upload(
    @Current() actor: Actor,
    @Body() body: unknown,
    @RequiredFile({ field: "image", message: "Wähle ein Bild aus." })
    image: UploadedFile,
  ) {
    return this.commands.execute(actor, {
      name: "images.upload.v1",
      fileName: image.originalname,
      input: parseInput(imageUploadInput, body),
      content: image.buffer,
    });
  }

  @Post("folders")
  @Contract({
    body: imageFolderCreateInput,
    response: idParam,
    code: 201,
    summary: "Ordner für Bilder einer Gruppe anlegen",
  })
  createFolder(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof imageFolderCreateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "image-folders.create.v1",
      input,
    });
  }

  @Patch("folders/:id")
  @Contract({
    params: idParam,
    body: imageFolderInput,
    response: ok,
    summary: "Ordner umbenennen",
  })
  renameFolder(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof imageFolderInput>,
  ) {
    return this.commands.execute(actor, {
      name: "image-folders.rename.v1",
      folderId: id,
      input,
    });
  }

  @Delete("folders/:id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Leeren Ordner löschen",
  })
  deleteFolder(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "image-folders.delete.v1",
      folderId: id,
    });
  }

  @Get(":id/uses")
  @Contract({
    params: idParam,
    response: imageUse.array(),
    summary: "Texte mit einem Bild auflisten",
  })
  uses(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "images.list-uses.v1",
      imageId: id,
    });
  }

  /** The browser keeps the file but asks each time whether it may show it. */
  @Get(":id/file")
  @Contract({
    params: idParam,
    query: imageVariant,
    response: "image-file",
    summary: "Bild ansehen",
  })
  async file(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") { size }: Input<typeof imageVariant>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const etag = `"${id}-${size}"`;
    const { content } = await this.queries.execute(actor, {
      name: "images.read-file.v1",
      imageId: id,
      size,
      known: response.req.get("if-none-match") === etag,
    });
    response.setHeader("Cache-Control", "private, no-cache");
    response.setHeader("ETag", etag);
    if (content) return new StreamableFile(content, { type: "image/webp" });
    response.status(304);
    return undefined;
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: imageUpdateInput,
    response: ok,
    summary: "Bild umbenennen oder verschieben",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof imageUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "images.update.v1",
      imageId: id,
      input,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Bild endgültig löschen",
  })
  remove(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "images.delete.v1",
      imageId: id,
    });
  }
}
