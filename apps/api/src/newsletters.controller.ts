import {
  newsletterAddressInput,
  newsletterArchiveInput,
  newsletterInput,
  newsletterList,
  newsletterUpdateInput,
  ownNewsletter,
} from "@gemeinde/contracts/newsletters";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Newsletter")
@ApiSession()
@Controller("api")
export class NewslettersController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("newsletters")
  @Contract({
    response: newsletterList,
    summary: "Newsletter auflisten, die das Konto verwaltet",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "newsletters.list.v1" });
  }

  @Get("newsletters/mine")
  @Contract({
    response: ownNewsletter.array(),
    summary: "Newsletter mit dem eigenen Abo auflisten",
  })
  mine(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "newsletters.list-own.v1" });
  }

  @Post("newsletters")
  @Contract({
    body: newsletterInput,
    response: idParam,
    code: 201,
    summary: "Newsletter anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof newsletterInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.create.v1",
      input,
    });
  }

  @Patch("newsletters/:id")
  @Contract({
    params: idParam,
    body: newsletterUpdateInput,
    response: ok,
    summary: "Newsletter ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.update.v1",
      newsletterId: id,
      input,
    });
  }

  @Patch("newsletters/:id/archive")
  @Contract({
    params: idParam,
    body: newsletterArchiveInput,
    response: ok,
    summary: "Newsletter beenden oder fortsetzen",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterArchiveInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.archive.v1",
      newsletterId: id,
      input,
    });
  }

  @Put("newsletters/:id/subscription")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Newsletter für das eigene Konto abonnieren",
  })
  subscribe(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.subscribe.v1",
      newsletterId: id,
    });
  }

  @Delete("newsletters/:id/subscription")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Newsletter für das eigene Konto abbestellen",
  })
  unsubscribe(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.unsubscribe.v1",
      newsletterId: id,
    });
  }

  @Post("newsletters/:id/remove-address")
  @HttpCode(200)
  @Contract({
    params: idParam,
    body: newsletterAddressInput,
    response: ok,
    summary: "Eine E-Mail-Adresse aus einem Newsletter austragen",
  })
  removeAddress(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterAddressInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletters.remove-address.v1",
      newsletterId: id,
      input,
    });
  }
}
