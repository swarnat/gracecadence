import { named, namedInput } from "@gemeinde/contracts/administration";
import { eventQuery } from "@gemeinde/contracts/events";
import { archived, id, idParam, ok } from "@gemeinde/contracts/scalars";
import {
  answer,
  demandInput,
  linkAnswer,
  linkInput,
  requestInput,
  serviceInput,
} from "@gemeinde/contracts/service-planning";
import {
  assignmentCandidate,
  eventDetail,
  personalService,
  service,
} from "@gemeinde/contracts/service-planning-views";
import {
  QUERY_REGISTRY,
  type QueryRegistry,
  PUBLIC_QUERY_REGISTRY,
  type PublicQueryRegistry,
} from "./queries";
import { Controller, Get, Inject, Patch, Post, Req, Sse } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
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

const catalogQuery = z.object({ eventId: id.optional() });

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
    query: eventQuery,
    response: eventDetail.array(),
    summary: "Dienstplan-Matrix im Zeitraum",
  })
  matrix(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "service-plan.list.v1",
      filter: query,
    });
  }

  @Get("service-categories")
  @ManageServices
  @Contract({
    response: named.array(),
    summary: "Dienstkategorien auflisten",
  })
  categories(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "service-categories.list.v1" });
  }

  @Post("service-categories")
  @ManageServices
  @Contract({
    body: namedInput,
    response: named,
    code: 201,
    summary: "Dienstkategorie anlegen",
  })
  createCategory(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof namedInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service-categories.create.v1",
      title: data.name,
    });
  }

  @Patch("service-categories/:id")
  @ManageServices
  @Contract({
    params: idParam,
    body: z.union([namedInput, archived]),
    response: named,
    summary: "Dienstkategorie bearbeiten",
  })
  editCategory(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body")
    data: z.infer<typeof namedInput> | z.infer<typeof archived>,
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
    response: service.array(),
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
    body: serviceInput,
    response: service,
    code: 201,
    summary: "Dienst mit Team verknüpfen",
  })
  createService(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof serviceInput>,
  ) {
    return this.commands.execute(actor, {
      name: "services.create.v1",
      input: data,
    });
  }

  @Patch("services/:id")
  @Contract({
    params: idParam,
    body: serviceInput,
    response: service,
    summary: "Dienst bearbeiten",
  })
  editService(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof serviceInput>,
  ) {
    return this.commands.execute(actor, {
      name: "services.update.v1",
      serviceId: params.id,
      input: data,
    });
  }

  @Patch("events/:id/demand")
  @Contract({
    params: idParam,
    body: demandInput,
    response: ok,
    summary: "Dienstbedarf und offene Positionen festlegen",
  })
  demand(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof demandInput>,
  ) {
    return this.commands.execute(actor, {
      name: "service-plan.set-demand.v1",
      eventId: params.id,
      input: data,
    });
  }

  @Get("positions/:id/candidates")
  @Contract({
    params: idParam,
    response: assignmentCandidate.array(),
    summary: "Geeignete Mitglieder des verknüpften Teams",
  })
  candidates(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "service-assignments.list-candidates.v1",
      positionId: params.id,
    });
  }

  @Post("positions/:id/withdraw")
  @Contract({
    params: idParam,
    response: ok,
    code: 201,
    summary: "Einteilung zurückziehen und Position freigeben",
  })
  withdraw(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "service-assignments.withdraw.v1",
      positionId: params.id,
    });
  }

  @Post("positions/:id/request")
  @Contract({
    params: idParam,
    body: requestInput,
    response: ok,
    code: 201,
    summary: "Person anfragen und Antwortlink senden",
  })
  request(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof requestInput>,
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
    response: personalService.array(),
    summary: "Eigene Dienste mit aktueller Zeit und aktuellem Ort",
  })
  mine(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "service-assignments.list-mine.v1",
    });
  }

  @Post("my-services/:id/answer")
  @Contract({
    params: idParam,
    body: answer,
    response: personalService,
    code: 201,
    summary: "Auf eigenen Dienst antworten",
  })
  answer(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof answer>,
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
    body: linkInput,
    response: personalService,
    code: 201,
    summary: "Dienstanfrage zum Antwortlink anzeigen",
  })
  async preview(
    @Input("body") data: z.infer<typeof linkInput>,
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
    body: linkAnswer,
    response: personalService,
    code: 201,
    summary: "Einmalig per Antwortlink zu- oder absagen",
  })
  async answerLink(
    @Input("body") data: z.infer<typeof linkAnswer>,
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
