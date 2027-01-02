import {
  factKind,
  factKindInput,
  factKindUpdate,
  missingFacts,
} from "@gemeinde/contracts/event-data";
import { idParam } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Kennzahlen")
@ApiSession()
@Controller("api")
export class FactKindsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("fact-kinds")
  @Contract({
    response: factKind.array(),
    summary: "Kennzahlen für Veranstaltungen auflisten",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "fact-kinds.list.v1" });
  }

  @Post("fact-kinds")
  @Contract({
    body: factKindInput,
    response: factKind,
    code: 201,
    summary: "Kennzahl für Veranstaltungen anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof factKindInput>,
  ) {
    return this.commands.execute(actor, {
      name: "fact-kinds.create.v1",
      input,
    });
  }

  @Patch("fact-kinds/:id")
  @Contract({
    params: idParam,
    body: factKindUpdate,
    response: factKind,
    summary: "Kennzahl umbenennen, archivieren oder wiederherstellen",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof factKindUpdate>,
  ) {
    return this.commands.execute(actor, {
      name: "fact-kinds.update.v1",
      factKindId: id,
      input,
    });
  }

  @Get("event-data/missing-facts")
  @Contract({
    response: missingFacts,
    summary: "Vergangene Veranstaltungen ohne eingetragene Kennzahlen",
  })
  missing(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "event-data.list-missing-facts.v1",
    });
  }
}
