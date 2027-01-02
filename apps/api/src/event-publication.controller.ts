import {
  eventPublication,
  publishEventInput,
  withdrawEventInput,
} from "@gemeinde/contracts/event-publication";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Post, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

/** What the public sees of an event. */
@ApiTags("Kalender und Dienste")
@ApiSession()
@Controller("api/events/:id/publication")
export class EventPublicationController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get()
  @Contract({
    params: idParam,
    response: eventPublication,
    summary: "Freigabe eines Events anzeigen",
  })
  get(@Current() actor: Actor, @Input("params") { id }: Input<typeof idParam>) {
    return this.queries.execute(actor, {
      name: "events.get-publication.v1",
      eventId: id,
    });
  }

  @Put()
  @Contract({
    params: idParam,
    body: publishEventInput,
    response: ok,
    summary: "Event oder Serientermine veröffentlichen",
  })
  publish(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof publishEventInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.publish.v1",
      eventId: id,
      input,
    });
  }

  @Post("withdraw")
  @Contract({
    params: idParam,
    body: withdrawEventInput,
    response: ok,
    code: 200,
    summary: "Veröffentlichung zurückziehen",
  })
  withdraw(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof withdrawEventInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.withdraw.v1",
      eventId: id,
      input,
    });
  }
}
