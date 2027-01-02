import {
  contactForm,
  contactSettings,
  contactSettingsInput,
  followUpCompleteInput,
  followUpCreateInput,
  followUpList,
  followUpPostponeInput,
  followUpsFilter,
  followUpUpdateInput,
  publicContactFilter,
  publicContactForm,
  publicContactInput,
  staffContactInput,
} from "@gemeinde/contracts/followups";
import { personLabel } from "@gemeinde/contracts/people";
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
  Req,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  CREDENTIAL_COMMANDS,
  type CredentialCommands,
} from "./credential-commands";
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

@ApiTags("Begleitung")
@ApiSession()
@Controller("api/follow-ups")
export class FollowUpsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: followUpsFilter,
    response: followUpList,
    summary: "Eigene und andere lesbare Aufgaben auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof followUpsFilter>,
  ) {
    return this.queries.execute(actor, { name: "followups.list.v1", filter });
  }

  @Get("assignees")
  @Contract({
    response: personLabel.array(),
    summary: "Personen auflisten, die zuständig sein können",
  })
  assignees(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "followups.list-assignees.v1" });
  }

  @Post()
  @Contract({
    body: followUpCreateInput,
    response: idParam,
    code: 201,
    summary: "Eine Aufgabe zu einer Person anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof followUpCreateInput>,
  ) {
    return this.commands.execute(actor, { name: "followups.create.v1", input });
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: followUpUpdateInput,
    response: ok,
    summary: "Eine offene Aufgabe ändern oder übergeben",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof followUpUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.update.v1",
      followUpId: id,
      input,
    });
  }

  @Post(":id/complete")
  @HttpCode(200)
  @Contract({
    params: idParam,
    body: followUpCompleteInput,
    response: ok,
    summary: "Eine Aufgabe mit Ergebnis abschließen",
  })
  complete(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof followUpCompleteInput>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.complete.v1",
      followUpId: id,
      input,
    });
  }

  @Post(":id/postpone")
  @HttpCode(200)
  @Contract({
    params: idParam,
    body: followUpPostponeInput,
    response: ok,
    summary: "Eine Aufgabe auf einen anderen Tag verschieben",
  })
  postpone(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof followUpPostponeInput>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.postpone.v1",
      followUpId: id,
      input,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Eine Aufgabe endgültig löschen",
  })
  remove(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.delete.v1",
      followUpId: id,
    });
  }
}

@ApiTags("Kontaktanfragen")
@Controller("api")
export class ContactController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(CREDENTIAL_COMMANDS)
    private readonly publicCommands: CredentialCommands,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
  ) {}

  @Public()
  @Get("public/contact")
  @Contract({
    query: publicContactFilter,
    response: publicContactForm,
    summary: "Öffentliches Kontaktformular anzeigen",
  })
  publicForm(
    @Req() request: AppRequest,
    @Input("query") filter: Input<typeof publicContactFilter>,
  ) {
    return this.publicQueries.execute(
      { ip: clientAddress(request) },
      { name: "followups.get-public-form.v1", ...filter },
    );
  }

  @Public()
  @Post("public/contact")
  @HttpCode(200)
  @Contract({
    body: publicContactInput,
    response: ok,
    summary: "Ohne Konto um Kontakt bitten",
  })
  request(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof publicContactInput>,
  ) {
    return this.publicCommands.execute(
      { ip: clientAddress(request) },
      { name: "followups.request-contact.v1", input },
    );
  }

  @ApiSession()
  @Get("contact-requests/form")
  @Contract({
    response: contactForm,
    summary: "Standorte und Anlässe zum Erfassen einer Kontaktanfrage",
  })
  form(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "followups.get-contact-form.v1",
    });
  }

  @ApiSession()
  @Post("contact-requests")
  @HttpCode(200)
  @Contract({
    body: staffContactInput,
    response: ok,
    summary: "Eine Kontaktanfrage für jemanden erfassen",
  })
  record(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof staffContactInput>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.record-contact.v1",
      input,
    });
  }

  @ApiSession()
  @Get("admin/contact")
  @Contract({
    response: contactSettings,
    summary: "Kontaktformular und Zuständigkeiten lesen",
  })
  settings(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "followups.get-settings.v1" });
  }

  @ApiSession()
  @Put("admin/contact")
  @Contract({
    body: contactSettingsInput,
    response: ok,
    summary: "Kontaktformular und Zuständigkeiten ändern",
  })
  updateSettings(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof contactSettingsInput>,
  ) {
    return this.commands.execute(actor, {
      name: "followups.update-settings.v1",
      input,
    });
  }
}
