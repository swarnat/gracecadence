import {
  Controller,
  Delete,
  Get,
  Inject,
  Post,
  Req,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  calendarFeedInput,
  calendarFeedIssued,
  calendarFeedView,
  calendarToken,
} from "@gemeinde/contracts/accounts";
import { dto } from "@gemeinde/shared";
import { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  clientAddress,
  Contract,
  Current,
  Input,
  Public,
  type AppRequest,
  ApiSession,
} from "./http";
import {
  PUBLIC_QUERY_REGISTRY,
  QUERY_REGISTRY,
  type PublicQueryRegistry,
  type QueryRegistry,
} from "./queries";

function calendarFile(text: string, download = false) {
  return new StreamableFile(Buffer.from(text), {
    type: "text/calendar; charset=utf-8",
    disposition: download ? 'attachment; filename="termin.ics"' : undefined,
  });
}
const tokenParam = z.object({ token: calendarToken });

@ApiTags("Kalenderabonnements")
@ApiSession()
@Controller("api")
export class CalendarFeedsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
  ) {}
  @Get("calendar/feeds")
  @Contract({
    response: calendarFeedView.array(),
    summary: "Eigene Kalenderabonnements auflisten",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "calendar.feeds.list.v1" });
  }
  @Post("calendar/feeds")
  @Contract({
    body: calendarFeedInput,
    response: calendarFeedIssued,
    code: 201,
    summary: "Kalenderabonnement erstellen",
  })
  issue(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof calendarFeedInput>,
  ) {
    return this.commands.execute(actor, {
      name: "calendar.feeds.issue.v1",
      input,
    });
  }
  @Delete("calendar/feeds/:id")
  @Contract({
    params: dto.idParam,
    response: dto.ok,
    summary: "Kalenderabonnement widerrufen",
  })
  revoke(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "calendar.feeds.revoke.v1",
      feedId: id,
    });
  }
  @Public()
  @Get("calendar/feeds/:token.ics")
  @Contract({
    params: tokenParam,
    response: "calendar-file",
    summary: "Kalenderabonnement abrufen",
  })
  async read(
    @Req() req: AppRequest,
    @Input("params") { token }: Input<typeof tokenParam>,
  ) {
    return calendarFile(
      await this.publicQueries.execute(
        { ip: clientAddress(req) },
        { name: "calendar.feeds.read.v1", token },
      ),
    );
  }
  @Get("events/:id/calendar.ics")
  @Contract({
    params: dto.idParam,
    response: "calendar-file",
    summary: "Einzelnes Event als Kalenderdatei herunterladen",
  })
  async event(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
  ) {
    return calendarFile(
      await this.queries.execute(actor, {
        name: "calendar.events.download.v1",
        eventId: id,
      }),
      true,
    );
  }
}
