import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import {
  eventTemplateInput,
  eventTemplateOptions,
  eventTemplateView,
  type EventTemplateInput,
} from "@gemeinde/contracts/events";
import { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Contract, Current, Input, ApiSession } from "./http";

const venuesQuery = z.object({ eventGroupId: dto.id.optional() });
const templateParams = dto.idParam.extend({ templateId: dto.id });

/** Event groups, their templates and venues. */
@ApiTags("Kalender und Dienste")
@ApiSession()
@Controller("api")
export class EventGroupsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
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
}
