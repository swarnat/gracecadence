import {
  groupPublication,
  groupPublicationInput,
  publicGroup,
  publicGroupFilter,
} from "@gemeinde/contracts/group-publication";
import { imageVariant } from "@gemeinde/contracts/images";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Get,
  Inject,
  Put,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  ApiSession,
  clientAddress,
  Contract,
  Current,
  Input,
  Public,
  type AppRequest,
} from "./http";
import { cached } from "./public-answer";
import {
  PUBLIC_QUERY_REGISTRY,
  QUERY_REGISTRY,
  type PublicQueryRegistry,
  type QueryRegistry,
} from "./queries";

/** What the public sees of a group. */
@ApiTags("Gruppen")
@ApiSession()
@Controller("api/groups/:id/publication")
export class GroupPublicationController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get()
  @Contract({
    params: idParam,
    response: groupPublication,
    summary: "Öffentliche Angaben einer Gruppe anzeigen",
  })
  get(@Current() actor: Actor, @Input("params") { id }: Input<typeof idParam>) {
    return this.queries.execute(actor, {
      name: "groups.get-publication.v1",
      groupId: id,
    });
  }

  @Put()
  @Contract({
    params: idParam,
    body: groupPublicationInput,
    response: ok,
    summary: "Gruppe veröffentlichen oder ihre öffentlichen Angaben ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof groupPublicationInput>,
  ) {
    return this.commands.execute(actor, {
      name: "groups.update-publication.v1",
      groupId: id,
      input,
    });
  }
}

/** Published groups and the title images of groups and offers. */
@ApiTags("Öffentliche Seiten")
@Controller("api/public")
export class PublicGroupsController {
  constructor(
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Public()
  @Get("groups")
  @Contract({
    query: publicGroupFilter,
    response: publicGroup.array(),
    summary: "Veröffentlichte Gruppen auflisten",
  })
  list(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("query") filter: Input<typeof publicGroupFilter>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "groups.list-public.v1", filter },
      ),
    );
  }

  @Public()
  @Get("groups/:id")
  @Contract({
    params: idParam,
    response: publicGroup,
    summary: "Eine veröffentlichte Gruppe anzeigen",
  })
  get(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "groups.get-public.v1", groupId: id },
      ),
    );
  }

  @Public()
  @Get("images/:id")
  @Contract({
    params: idParam,
    query: imageVariant,
    response: "image-file",
    summary: "Titelbild einer veröffentlichten Gruppe ansehen",
  })
  async image(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") { size }: Input<typeof imageVariant>,
  ) {
    const content = await cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "groups.read-public-image.v1", imageId: id, size },
      ),
    );
    return new StreamableFile(content, { type: "image/webp" });
  }
}
