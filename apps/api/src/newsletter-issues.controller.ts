import {
  newsletterIssue,
  newsletterIssueInput,
  newsletterIssueList,
  newsletterIssueSendInput,
  newsletterIssuesFilter,
  newsletterIssueUpdateInput,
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
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

const issuePath = "newsletter-issues/:id";

@ApiTags("Newsletter")
@ApiSession()
@Controller("api")
export class NewsletterIssuesController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("newsletters/:id/issues")
  @Contract({
    params: idParam,
    query: newsletterIssuesFilter,
    response: newsletterIssueList,
    summary: "Ausgaben eines Newsletters auflisten",
  })
  issues(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") filter: Input<typeof newsletterIssuesFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "newsletter-issues.list.v1",
      newsletterId: id,
      filter,
    });
  }

  @Post("newsletters/:id/issues")
  @Contract({
    params: idParam,
    body: newsletterIssueInput,
    response: idParam,
    code: 201,
    summary: "Ausgabe als Entwurf anlegen",
  })
  createIssue(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterIssueInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletter-issues.create.v1",
      newsletterId: id,
      input,
    });
  }

  @Get(issuePath)
  @Contract({
    params: idParam,
    response: newsletterIssue,
    summary: "Ausgabe mit ihrem Text lesen",
  })
  issue(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "newsletter-issues.get.v1",
      issueId: id,
    });
  }

  @Patch(issuePath)
  @Contract({
    params: idParam,
    body: newsletterIssueUpdateInput,
    response: ok,
    summary: "Entwurf einer Ausgabe ändern",
  })
  updateIssue(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterIssueUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletter-issues.update.v1",
      issueId: id,
      input,
    });
  }

  @Delete(issuePath)
  @Contract({
    params: idParam,
    response: ok,
    summary: "Ausgabe endgültig löschen",
  })
  deleteIssue(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletter-issues.delete.v1",
      issueId: id,
    });
  }

  @Post("newsletter-issues/:id/test")
  @HttpCode(200)
  @Contract({
    params: idParam,
    response: ok,
    summary: "Ausgabe zum Test an sich selbst schicken",
  })
  sendTest(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletter-issues.send-test.v1",
      issueId: id,
    });
  }

  @Post("newsletter-issues/:id/send")
  @HttpCode(200)
  @Contract({
    params: idParam,
    body: newsletterIssueSendInput,
    response: ok,
    summary: "Ausgabe an alle Abonnierenden schicken",
  })
  send(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof newsletterIssueSendInput>,
  ) {
    return this.commands.execute(actor, {
      name: "newsletter-issues.send.v1",
      issueId: id,
      input,
    });
  }
}
