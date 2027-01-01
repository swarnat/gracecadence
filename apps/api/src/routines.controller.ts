import { personLabel } from "@gemeinde/contracts/people";
import {
  routine,
  routineArchiveInput,
  routineInput,
  routineOptions,
  routinePreview,
  routinePreviewInput,
  routinePreviewPeopleFilter,
  routineRun,
  routineUpdateInput,
} from "@gemeinde/contracts/routines";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Get, HttpCode, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Routinen")
@ApiSession()
@Controller("api/routines")
export class RoutinesController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    response: routine.array(),
    summary: "Routinen auflisten, die das eigene Recht umfasst",
  })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "routines.list.v1" });
  }

  @Get("options")
  @Contract({
    response: routineOptions,
    summary: "Gruppen, Status und Vorlagen für Routinen",
  })
  options(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "routines.get-options.v1" });
  }

  @Post()
  @Contract({
    body: routineInput,
    response: idParam,
    code: 201,
    summary: "Eine Routine anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof routineInput>,
  ) {
    return this.commands.execute(actor, { name: "routines.create.v1", input });
  }

  @Get("preview-people")
  @Contract({
    query: routinePreviewPeopleFilter,
    response: personLabel.array(),
    summary: "Personen, für die sich eine Vorschau zeigen lässt",
  })
  previewPeople(
    @Current() actor: Actor,
    @Input("query")
    { groupId }: Input<typeof routinePreviewPeopleFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "routines.list-preview-people.v1",
      groupId: groupId ?? null,
    });
  }

  @Post("preview")
  @HttpCode(200)
  @Contract({
    body: routinePreviewInput,
    response: routinePreview,
    summary: "Zeigen, was eine Routine für eine Person tut, ohne es zu tun",
  })
  preview(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof routinePreviewInput>,
  ) {
    return this.queries.execute(actor, { name: "routines.preview.v1", input });
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: routineUpdateInput,
    response: ok,
    summary: "Eine Routine ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof routineUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "routines.update.v1",
      routineId: id,
      input,
    });
  }

  @Patch(":id/archive")
  @Contract({
    params: idParam,
    body: routineArchiveInput,
    response: ok,
    summary: "Eine Routine anhalten oder fortsetzen",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof routineArchiveInput>,
  ) {
    return this.commands.execute(actor, {
      name: "routines.archive.v1",
      routineId: id,
      input,
    });
  }

  @Get(":id/runs")
  @Contract({
    params: idParam,
    response: routineRun.array(),
    summary: "Die letzten Ausführungen einer Routine",
  })
  runs(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "routines.list-runs.v1",
      routineId: id,
    });
  }
}
