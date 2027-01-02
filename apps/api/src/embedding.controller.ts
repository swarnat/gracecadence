import { embedOrigin, embedOriginInput } from "@gemeinde/contracts/embedding";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Delete, Get, Inject, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

/** Websites that may show the public lists. */
@ApiTags("Verwaltung")
@ApiSession()
@Controller("api/admin/embed-origins")
export class EmbeddingController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get()
  @Contract({
    response: embedOrigin.array(),
    summary: "Websites auflisten, die einbetten dürfen",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "embed-origins.list.v1" });
  }

  @Post()
  @Contract({
    body: embedOriginInput,
    response: embedOrigin,
    code: 201,
    summary: "Einbettung auf einer Website erlauben",
  })
  add(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof embedOriginInput>,
  ) {
    return this.commands.execute(actor, {
      name: "embed-origins.add.v1",
      input,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Einbettung auf einer Website sperren",
  })
  remove(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "embed-origins.remove.v1",
      embedOriginId: id,
    });
  }
}
