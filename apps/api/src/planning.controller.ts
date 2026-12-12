import {
  QUERY_REGISTRY,
  type QueryRegistry,
  PUBLIC_QUERY_REGISTRY,
  type PublicQueryRegistry,
} from "./queries";
import { Controller, Get, Inject, Patch, Post, Req, Sse } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import {
  eventTemplateInput,
  eventTemplateOptions,
  eventTemplateView,
  seriesChangeInput,
  seriesInput,
  seriesResult,
  eventChangePreview,
  previewEventChangeInput,
  rescheduleEventInput,
  type EventTemplateInput,
} from "@gemeinde/contracts/events";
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

const venuesQuery = z.object({ eventGroupId: dto.id.optional() });
const catalogQuery = z.object({ eventId: dto.id.optional() });
const templateParams = dto.idParam.extend({ templateId: dto.id });

@ApiTags("Kalender und Dienste")
@ApiSession()
@Controller("api")
export class PlanningController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(CREDENTIAL_COMMANDS)
    private readonly credentials: CredentialCommands,
  ) {}

  @Get("event-groups")
  @Contract({
    response: dto.eventGroup.array(),
    summary: "Sichtbare Eventgruppen",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "event-groups.list-visible.v1",
    });
  }

  @Post("event-groups")
  @Contract({
    body: dto.eventGroupInput,
    response: dto.eventGroup,
    code: 201,
    summary: "Eventgruppe anlegen",
  })
  createGroup(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.eventGroupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "event-groups.create.v1",
      input: data,
    });
  }

  @Get("event-groups/:id/templates")
  @Contract({
    params: dto.idParam,
    response: eventTemplateView.array(),
    summary: "Eventvorlagen auflisten",
  })
  listTemplates(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "event-templates.list.v1",
      eventGroupId: id,
    });
  }

  @Get("event-groups/:id/templates/options")
  @Contract({
    params: dto.idParam,
    response: eventTemplateOptions,
    summary: "Auswahl für Eventvorlagen",
  })
  templateOptions(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "event-templates.options.v1",
      eventGroupId: id,
    });
  }

  @Post("event-groups/:id/templates")
  @Contract({
    params: dto.idParam,
    body: eventTemplateInput,
    response: eventTemplateView,
    code: 201,
    summary: "Eventvorlage anlegen",
  })
  createTemplate(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
    @Input("body") input: EventTemplateInput,
  ) {
    return this.commands.execute(actor, {
      name: "event-templates.create.v1",
      eventGroupId: id,
      input,
    });
  }

  @Patch("event-groups/:id/templates/:templateId")
  @Contract({
    params: templateParams,
    body: eventTemplateInput,
    response: eventTemplateView,
    summary: "Eventvorlage bearbeiten",
  })
  updateTemplate(
    @Current() actor: Actor,
    @Input("params") { id, templateId }: z.infer<typeof templateParams>,
    @Input("body") input: EventTemplateInput,
  ) {
    return this.commands.execute(actor, {
      name: "event-templates.update.v1",
      eventGroupId: id,
      templateId,
      input,
    });
  }

  @Patch("event-groups/:id/templates/:templateId/archive")
  @Contract({
    params: templateParams,
    response: eventTemplateView,
    summary: "Eventvorlage archivieren",
  })
  archiveTemplate(
    @Current() actor: Actor,
    @Input("params") { id, templateId }: z.infer<typeof templateParams>,
  ) {
    return this.commands.execute(actor, {
      name: "event-templates.archive.v1",
      eventGroupId: id,
      templateId,
    });
  }

  @Patch("event-groups/:id")
  @Contract({
    params: dto.idParam,
    body: dto.eventGroupInput,
    response: dto.eventGroup,
    summary: "Eventgruppe bearbeiten",
  })
  editGroup(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.eventGroupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "event-groups.update.v1",
      eventGroupId: params.id,
      input: data,
    });
  }

  @Patch("event-groups/:id/archive")
  @Contract({
    params: dto.idParam,
    body: dto.archived,
    response: dto.eventGroup,
    summary: "Eventgruppe archivieren",
  })
  archiveGroup(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.archived>,
  ) {
    return this.commands.execute(actor, {
      name: data.archived
        ? "event-groups.archive.v1"
        : "event-groups.restore.v1",
      eventGroupId: params.id,
    });
  }

  @Get("venues")
  @Contract({
    query: venuesQuery,
    response: dto.venue.array(),
    summary: "Orte und Räume zur Auswahl",
  })
  venues(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof venuesQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "venues.list-selectable.v1",
      eventGroupId: query.eventGroupId,
    });
  }

  @Post("venues")
  @Contract({
    body: dto.venueInput,
    response: dto.venue,
    code: 201,
    summary: "Ort oder Raum anlegen",
  })
  createVenue(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.venueInput>,
  ) {
    return this.commands.execute(actor, {
      name: "venues.create.v1",
      input: data,
    });
  }

  @Patch("venues/:id")
  @Contract({
    params: dto.idParam,
    body: dto.venueInput,
    response: dto.venue,
    summary: "Ort oder Raum bearbeiten",
  })
  editVenue(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.venueInput>,
  ) {
    return this.commands.execute(actor, {
      name: "venues.update.v1",
      venueId: params.id,
      input: data,
    });
  }

  @Get("appointments")
  @Contract({
    query: dto.eventQuery,
    response: dto.standalone.array(),
    summary: "Sichtbare Einzeltermine im Zeitraum",
  })
  appointments(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof dto.eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "appointments.list-standalone.v1",
      filter: query,
    });
  }

  @Post("appointments")
  @Contract({
    body: dto.scheduleInput,
    response: dto.standalone,
    code: 201,
    summary: "Einzeltermin anlegen",
  })
  createAppointment(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.create-standalone.v1",
      input: data,
    });
  }

  @Patch("appointments/:id")
  @Contract({
    params: dto.idParam,
    body: dto.scheduleInput,
    response: dto.standalone,
    summary: "Einzeltermin bearbeiten",
  })
  editAppointment(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.update-standalone.v1",
      appointmentId: params.id,
      input: data,
    });
  }

  @Patch("appointments/:id/archive")
  @Contract({
    params: dto.idParam,
    response: dto.ok,
    summary: "Einzeltermin archivieren",
  })
  archiveAppointment(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.archive-standalone.v1",
      appointmentId: params.id,
    });
  }

  @Get("events")
  @Contract({
    query: dto.eventQuery,
    response: dto.eventItem.array(),
    summary: "Sichtbare Events im Kalender",
  })
  list(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof dto.eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "events.list-calendar.v1",
      filter: query,
    });
  }

  @Post("calendar/series")
  @Contract({
    body: seriesInput,
    response: seriesResult,
    code: 201,
    summary: "Terminserie anlegen",
  })
  createSeries(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof seriesInput>,
  ) {
    return this.commands.execute(actor, {
      name: "calendar.series.create.v1",
      input,
    });
  }

  @Patch("calendar/series/occurrences/:id")
  @Contract({
    params: dto.idParam,
    body: seriesChangeInput,
    response: seriesResult,
    summary: "Serientermine ändern",
  })
  updateSeries(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") input: z.infer<typeof seriesChangeInput>,
  ) {
    return this.commands.execute(actor, {
      ...input,
      name: "calendar.series.update.v1",
      occurrenceId: params.id,
    });
  }

  @Post("events")
  @Contract({
    body: dto.eventInput,
    response: dto.eventItem,
    code: 201,
    summary: "Event und Termin gleichzeitig anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.eventInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.create.v1",
      input: data,
    });
  }

  @Get("events/:id")
  @Contract({
    params: dto.idParam,
    response: dto.eventDetail,
    summary: "Event mit sichtbaren Dienstpositionen",
  })
  detail(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "events.get-details.v1",
      eventId: params.id,
    });
  }

  @Patch("events/:id")
  @Contract({
    params: dto.idParam,
    body: dto.scheduleInput,
    response: dto.eventItem,
    summary: "Event bearbeiten oder im Kalender verschieben",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.update-schedule.v1",
      eventId: params.id,
      input: data,
    });
  }

  @Patch("events/:id/archive")
  @Contract({
    params: dto.idParam,
    response: dto.ok,
    summary: "Event und Termin archivieren",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "events.archive.v1",
      eventId: params.id,
    });
  }

  @Post("events/:id/preview-change")
  @Contract({
    params: dto.idParam,
    body: previewEventChangeInput,
    response: eventChangePreview,
    code: 200,
    summary: "Folgen einer Terminänderung prüfen",
  })
  previewChange(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
    @Input("body") input: z.infer<typeof previewEventChangeInput>,
  ) {
    return this.queries.execute(actor, {
      ...input,
      name: "events.preview-change.v1",
      eventId: id,
    });
  }

  @Patch("events/:id/change")
  @Contract({
    params: dto.idParam,
    body: rescheduleEventInput,
    response: dto.eventItem,
    summary: "Terminänderung bestätigen und Betroffene informieren",
  })
  change(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof dto.idParam>,
    @Input("body") input: z.infer<typeof rescheduleEventInput>,
  ) {
    return this.commands.execute(actor, {
      ...input,
      name: "events.reschedule.v1",
      eventId: id,
    });
  }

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
  @Require("service.manage")
  @Contract({
    response: dto.named.array(),
    summary: "Dienstkategorien auflisten",
  })
  categories(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "service-categories.list.v1" });
  }

  @Post("service-categories")
  @Require("service.manage")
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
  @Require("service.manage")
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
