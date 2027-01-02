import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  screen,
  screenImageInput,
  screenInput,
  screenIssued,
  screenLink,
  screenView,
} from "@gemeinde/contracts/screens";
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Put,
  Req,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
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
import {
  PUBLIC_QUERY_REGISTRY,
  QUERY_REGISTRY,
  type PublicQueryRegistry,
  type QueryRegistry,
} from "./queries";

const tag = "Foyer-Bildschirme";

@ApiTags(tag)
@ApiSession()
@Controller("api/screens")
export class ScreensController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get()
  @Contract({ response: screen.array(), summary: "Bildschirme auflisten" })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "screens.list.v1" });
  }

  @Post()
  @Contract({
    body: screenInput,
    response: screenIssued,
    code: 201,
    summary: "Bildschirm anlegen und Link ausstellen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof screenInput>,
  ) {
    return this.commands.execute(actor, { name: "screens.create.v1", input });
  }

  @Put(":id")
  @Contract({
    params: idParam,
    body: screenInput,
    response: screen,
    summary: "Inhalte eines Bildschirms ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof screenInput>,
  ) {
    return this.commands.execute(actor, {
      name: "screens.update.v1",
      screenId: id,
      input,
    });
  }

  @Post(":id/revoke")
  @Contract({
    params: idParam,
    response: ok,
    code: 200,
    summary: "Link eines Bildschirms widerrufen",
  })
  revoke(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "screens.revoke.v1",
      screenId: id,
    });
  }
}

/** The link travels in the body, so that no server log contains it. */
@ApiTags(tag)
@Controller("api/public/screens")
export class PublicScreensController {
  constructor(
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Public()
  @Post("view")
  @Contract({
    body: screenLink,
    response: screenView,
    code: 200,
    summary: "Inhalte eines Bildschirms per Link lesen",
  })
  view(
    @Req() request: AppRequest,
    @Input("body") { token }: Input<typeof screenLink>,
  ) {
    return this.queries.execute(
      { ip: clientAddress(request) },
      { name: "screens.view.v1", token },
    );
  }

  @Public()
  @Post("image")
  @HttpCode(200)
  @Contract({
    body: screenImageInput,
    response: "image-file",
    summary: "Abkündigung eines Bildschirms per Link lesen",
  })
  async image(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof screenImageInput>,
  ) {
    const image = await this.queries.execute(
      { ip: clientAddress(request) },
      { name: "screens.read-image.v1", ...input },
    );
    return new StreamableFile(image.content, { type: image.mediaType });
  }
}
