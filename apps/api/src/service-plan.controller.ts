import {
  QUERY_REGISTRY,
  type QueryRegistry,
  PUBLIC_QUERY_REGISTRY,
  type PublicQueryRegistry,
} from "./queries";
import { Controller, Get, Inject, Patch, Post, Req, Sse } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  clientAddress,
  Contract,
  Current,
  Input,
  Public,
  Require,
  type AppRequest,
  ApiSession,
} from "./http";
import {
  CREDENTIAL_COMMANDS,
  type CredentialCommands,
} from "./credential-commands";

const catalogQuery = z.object({ eventId: dto.id.optional() });

const ManageServices = Require("service.manage");

/** Service plan, service catalog and assignment requests. */
@ApiTags("Kalender und Dienste")
@ApiSession()
@Controller("api")
export class ServicePlanController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(CREDENTIAL_COMMANDS)
    private readonly credentials: CredentialCommands,
  ) {}

  @Get("service-plan")
  @Contract({
    query: dto.eventQuery,
    response: dto.eventDetail.array(),
    summary: "Dienstplan-Matrix im Zeitraum",
  })
  matrix(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof dto.eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "service-plan.list.v1",
      filter: query,
    });
  }

  @Get("service-categories")
  @ManageServices
  @Contract({
    response: dto.named.array(),
    summary: "Dienstkategorien auflisten",
  })
  categories(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "service-categories.list.v1" });
  }

  @Post("service-categories")
  @ManageServices
  @Contract({
    body: dto.namedInput,
    response: dto.named,
    code: 201,
    summary: "Dienstkategorie anlegen",
  })
  createCategory(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.namedInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service-categories.create.v1",
      title: data.name,
    });
  }

  @Patch("service-categories/:id")
  @ManageServices
  @Contract({
    params: dto.idParam,
    body: z.union([dto.namedInput, dto.archived]),
    response: dto.named,
    summary: "Dienstkategorie bearbeiten",
  })
  editCategory(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body")
    data: z.infer<typeof dto.namedInput> | z.infer<typeof dto.archived>,
  ) {
    return this.commands.execute(
      actor,
      "name" in data
        ? {
            name: "service-categories.rename.v1",
            categoryId: params.id,
            title: data.name,
          }
        : {
            name: data.archived
              ? "service-categories.archive.v1"
              : "service-categories.restore.v1",
            categoryId: params.id,
          },
    );
  }

  @Get("services")
  @Contract({
    query: catalogQuery,
    response: dto.service.array(),
    summary: "Dienste zur Verwaltung oder Besetzung",
  })
  services(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof catalogQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "services.list-selectable.v1",
      eventId: query.eventId,
    });
  }

  @Post("services")
  @Contract({
    body: dto.serviceInput,
    response: dto.service,
    code: 201,
    summary: "Dienst mit Team verknüpfen",
  })
  createService(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.serviceInput>,
  ) {
    return this.commands.execute(actor, {
      name: "services.create.v1",
      input: data,
    });
  }

  @Patch("services/:id")
  @Contract({
    params: dto.idParam,
    body: dto.serviceInput,
    response: dto.service,
    summary: "Dienst bearbeiten",
  })
  editService(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.serviceInput>,
  ) {
    return this.commands.execute(actor, {
      name: "services.update.v1",
      serviceId: params.id,
      input: data,
    });
  }

  @Patch("events/:id/demand")
  @Contract({
    params: dto.idParam,
    body: dto.demandInput,
    response: dto.ok,
    summary: "Dienstbedarf und offene Positionen festlegen",
  })
  demand(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.demandInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service-plan.set-demand.v1",
      eventId: params.id,
      input: data,
    });
  }

  @Get("positions/:id/candidates")
  @Contract({
    params: dto.idParam,
    response: dto.assignmentCandidate.array(),
    summary: "Geeignete Mitglieder des verknüpften Teams",
  })
  candidates(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "service-assignments.list-candidates.v1",
      positionId: params.id,
    });
  }

  @Post("positions/:id/withdraw")
  @Contract({
    params: dto.idParam,
    response: dto.ok,
    code: 201,
    summary: "Einteilung zurückziehen und Position freigeben",
  })
  withdraw(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "service-assignments.withdraw.v1",
      positionId: params.id,
    });
  }

  @Post("positions/:id/request")
  @Contract({
    params: dto.idParam,
    body: dto.requestInput,
    response: dto.ok,
    code: 201,
    summary: "Person anfragen und Antwortlink senden",
  })
  request(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.requestInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service-assignments.request.v1",
      positionId: params.id,
      personId: data.personId,
    });
  }

  @Sse("my-services/updates")
  @Contract({
    response: "event-stream",
    summary: "Änderungen am persönlichen Dienstplan melden",
  })
  updates(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "service-assignments.watch-mine.v1",
    });
  }

  @Get("my-services")
  @Contract({
    response: dto.personalService.array(),
    summary: "Eigene Dienste mit aktueller Zeit und aktuellem Ort",
  })
  mine(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "service-assignments.list-mine.v1",
    });
  }

  @Post("my-services/:id/answer")
  @Contract({
    params: dto.idParam,
    body: dto.answer,
    response: dto.personalService,
    code: 201,
    summary: "Auf eigenen Dienst antworten",
  })
  answer(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.answer>,
  ) {
    return this.commands.execute(actor, {
      name: "service-assignments.answer-mine.v1",
      assignmentId: params.id,
      answer: data.answer,
    });
  }

  @Public()
  @Post("service-link/preview")
  @Contract({
    body: dto.linkInput,
    response: dto.personalService,
    code: 201,
    summary: "Dienstanfrage zum Antwortlink anzeigen",
  })
  async preview(
    @Input("body") data: z.infer<typeof dto.linkInput>,
    @Req() req: AppRequest,
  ) {
    return this.publicQueries.execute(
      { ip: clientAddress(req) },
      { name: "service-assignments.preview-link.v1", token: data.token },
    );
  }

  @Public()
  @Post("service-link/answer")
  @Contract({
    body: dto.linkAnswer,
    response: dto.personalService,
    code: 201,
    summary: "Einmalig per Antwortlink zu- oder absagen",
  })
  async answerLink(
    @Input("body") data: z.infer<typeof dto.linkAnswer>,
    @Req() req: AppRequest,
  ) {
    return this.credentials.execute(
      { ip: clientAddress(req) },
      {
        name: "service-assignments.answer-link.v1",
        ...data,
      },
    );
  }
}
