import {
  ownRegistrations,
  registration,
  registrationInput,
} from "@gemeinde/contracts/registrations";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Anmeldungen")
@ApiSession()
@Controller("api/registrations")
export class RegistrationsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("own")
  @Contract({
    response: ownRegistrations,
    summary: "Offene Angebote und eigene Anmeldungen auflisten",
  })
  own(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "registrations.list-own.v1" });
  }

  @Post()
  @Contract({
    body: registrationInput,
    response: registration.array(),
    code: 201,
    summary: "Sich selbst oder eigene Kinder anmelden",
  })
  submit(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof registrationInput>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.submit.v1",
      input,
    });
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @Contract({
    params: idParam,
    response: registration,
    summary: "Eine Anmeldung zurückziehen",
  })
  cancel(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.cancel.v1",
      registrationId: id,
    });
  }

  @Post(":id/reject")
  @HttpCode(200)
  @Contract({
    params: idParam,
    response: registration,
    summary: "Eine Anmeldung ablehnen",
  })
  reject(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.reject.v1",
      registrationId: id,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Eine Anmeldung endgültig löschen",
  })
  delete(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.delete.v1",
      registrationId: id,
    });
  }

  @Post("submissions/:id/approve")
  @HttpCode(200)
  @Contract({
    params: idParam,
    response: registration.array(),
    summary: "Einen Anmeldevorgang freigeben",
  })
  approve(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.approve.v1",
      submissionId: id,
    });
  }

  @Post("submissions/:id/prioritize")
  @HttpCode(200)
  @Contract({
    params: idParam,
    response: registration.array(),
    summary: "Einen Vorgang auf der Warteliste vorziehen",
  })
  prioritize(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.prioritize.v1",
      submissionId: id,
    });
  }
}
