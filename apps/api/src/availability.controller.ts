import { id, idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Delete,
  Get,
  Inject,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  absenceInput,
  absenceView,
  preferenceInput,
  preferenceView,
  type AbsenceInput,
  type PreferenceInput,
} from "@gemeinde/contracts/service-planning";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Contract, Current, Input, ApiSession } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

const absenceParams = idParam.extend({ absenceId: id });
@ApiTags("Verfügbarkeit")
@ApiSession()
@Controller("api")
export class AvailabilityController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("people/:id/absences")
  @Contract({
    params: idParam,
    response: absenceView.array(),
    summary: "Abwesenheiten auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "absences.list.v1",
      personId: id,
    });
  }
  @Post("people/:id/absences")
  @Contract({
    params: idParam,
    body: absenceInput,
    response: absenceView,
    code: 201,
    summary: "Abwesenheit anlegen",
  })
  add(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: AbsenceInput,
  ) {
    return this.commands.execute(actor, {
      name: "absences.create.v1",
      personId: id,
      input,
    });
  }
  @Patch("people/:id/absences/:absenceId")
  @Contract({
    params: absenceParams,
    body: absenceInput,
    response: absenceView,
    summary: "Abwesenheit ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id, absenceId }: Input<typeof absenceParams>,
    @Input("body") input: AbsenceInput,
  ) {
    return this.commands.execute(actor, {
      name: "absences.update.v1",
      personId: id,
      absenceId,
      input,
    });
  }
  @Delete("people/:id/absences/:absenceId")
  @Contract({
    params: absenceParams,
    response: ok,
    summary: "Abwesenheit löschen",
  })
  remove(
    @Current() actor: Actor,
    @Input("params") { id, absenceId }: Input<typeof absenceParams>,
  ) {
    return this.commands.execute(actor, {
      name: "absences.delete.v1",
      personId: id,
      absenceId,
    });
  }
  @Get("my-services/preferences")
  @Contract({
    response: preferenceView.array(),
    summary: "Eigene Dienstpräferenzen auflisten",
  })
  preferences(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "service-preferences.list-mine.v1",
    });
  }
  @Put("my-services/preferences/:id")
  @Contract({
    params: idParam,
    body: preferenceInput,
    response: preferenceView,
    summary: "Eigene Dienstpräferenz speichern",
  })
  preference(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: PreferenceInput,
  ) {
    return this.commands.execute(actor, {
      name: "service-preferences.save.v1",
      serviceId: id,
      input,
    });
  }
}
