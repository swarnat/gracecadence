import { personLabel } from "@gemeinde/contracts/people";
import { idParam } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Post, Req } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  answer as swapAnswer,
  linkAnswer,
  linkInput,
  proposeSwapInput,
  swapApprovalInput,
  swapView,
} from "@gemeinde/contracts/service-planning";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  CREDENTIAL_COMMANDS,
  type CredentialCommands,
} from "./credential-commands";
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

@ApiTags("Diensttausch")
@ApiSession()
@Controller("api")
export class SwapController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(CREDENTIAL_COMMANDS)
    private readonly credentials: CredentialCommands,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
  ) {}
  @Get("positions/:id/swap-candidates")
  @Contract({
    params: idParam,
    response: personLabel.array(),
    summary: "Mögliche Ersatzpersonen im Team",
  })
  candidates(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "service.swap.candidates.v1",
      positionId: id,
    });
  }
  @Post("positions/:id/swaps")
  @Contract({
    params: idParam,
    body: proposeSwapInput,
    response: swapView,
    code: 201,
    summary: "Eigenen Dienst zum Tausch anbieten",
  })
  propose(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof proposeSwapInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service.swap.propose.v1",
      positionId: id,
      input,
    });
  }
  @Get("my-services/swaps")
  @Contract({
    response: swapView.array(),
    summary: "Eigene Tauschangebote auflisten",
  })
  mine(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "service.swap.list-mine.v1" });
  }
  @Get("events/:id/swaps")
  @Contract({
    params: idParam,
    response: swapView.array(),
    summary: "Tausche zur Freigabe auflisten",
  })
  pending(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "service.swap.pending-approval.v1",
      eventId: id,
    });
  }
  @Post("service-swaps/:id/respond")
  @Contract({
    params: idParam,
    body: swapAnswer,
    response: swapView,
    code: 200,
    summary: "Tauschangebot annehmen oder ablehnen",
  })
  respond(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") { answer }: Input<typeof swapAnswer>,
  ) {
    return this.commands.execute(actor, {
      name: "service.swap.respond.v1",
      swapId: id,
      answer,
    });
  }
  @Post("service-swaps/:id/approve")
  @Contract({
    params: idParam,
    body: swapApprovalInput,
    response: swapView,
    code: 200,
    summary: "Diensttausch freigeben oder ablehnen",
  })
  approve(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") { approve }: Input<typeof swapApprovalInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service.swap.approve.v1",
      swapId: id,
      approve,
    });
  }
  @Public()
  @Post("service-swap-link/preview")
  @Contract({
    body: linkInput,
    response: swapView,
    code: 200,
    summary: "Tauschangebot per Antwortlink lesen",
  })
  preview(
    @Req() req: AppRequest,
    @Input("body") { token }: Input<typeof linkInput>,
  ) {
    return this.publicQueries.execute(
      { ip: clientAddress(req) },
      { name: "service.swap.preview-link.v1", token },
    );
  }
  @Public()
  @Post("service-swap-link/respond")
  @Contract({
    body: linkAnswer,
    response: swapView,
    code: 200,
    summary: "Per Antwortlink auf Diensttausch antworten",
  })
  respondLink(
    @Req() req: AppRequest,
    @Input("body") { token, answer }: Input<typeof linkAnswer>,
  ) {
    return this.credentials.execute(
      { ip: clientAddress(req) },
      { name: "service.swap.respond-link.v1", token, answer },
    );
  }
}
