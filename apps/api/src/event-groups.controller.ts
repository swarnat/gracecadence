import { archived, id, idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  eventTemplateInput,
  eventTemplateOptions,
  eventTemplateView,
  type EventTemplateInput,
  eventGroup,
  eventGroupInput,
  venue,
  venueInput,
} from "@gemeinde/contracts/events";
import { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Contract, Current, Input, ApiSession } from "./http";

const venuesQuery = z.object({ eventGroupId: id.optional() });
const templateParams = idParam.extend({ templateId: id });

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
    response: eventGroup.array(),
    summary: "Sichtbare Eventgruppen",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "event-groups.list-visible.v1",
    });
  }

  @Post("event-groups")
  @Contract({
    body: eventGroupInput,
    response: eventGroup,
    code: 201,
    summary: "Eventgruppe anlegen",
  })
  createGroup(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof eventGroupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "event-groups.create.v1",
      input: data,
    });
  }

  @Get("event-groups/:id/templates")
  @Contract({
    params: idParam,
    response: eventTemplateView.array(),
    summary: "Eventvorlagen auflisten",
  })
  listTemplates(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "event-templates.list.v1",
      eventGroupId: id,
    });
  }

  @Get("event-groups/:id/templates/options")
  @Contract({
    params: idParam,
    response: eventTemplateOptions,
    summary: "Auswahl für Eventvorlagen",
  })
  templateOptions(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "event-templates.options.v1",
      eventGroupId: id,
    });
  }

  @Post("event-groups/:id/templates")
  @Contract({
    params: idParam,
    body: eventTemplateInput,
    response: eventTemplateView,
    code: 201,
    summary: "Eventvorlage anlegen",
  })
  createTemplate(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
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
    params: idParam,
    body: eventGroupInput,
    response: eventGroup,
    summary: "Eventgruppe bearbeiten",
  })
  editGroup(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof eventGroupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "event-groups.update.v1",
      eventGroupId: params.id,
      input: data,
    });
  }

  @Patch("event-groups/:id/archive")
  @Contract({
    params: idParam,
    body: archived,
    response: eventGroup,
    summary: "Eventgruppe archivieren",
  })
  archiveGroup(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof archived>,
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
    response: venue.array(),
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
    body: venueInput,
    response: venue,
    code: 201,
    summary: "Ort oder Raum anlegen",
  })
  createVenue(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof venueInput>,
  ) {
    return this.commands.execute(actor, {
      name: "venues.create.v1",
      input: data,
    });
  }

  @Patch("venues/:id")
  @Contract({
    params: idParam,
    body: venueInput,
    response: venue,
    summary: "Ort oder Raum bearbeiten",
  })
  editVenue(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof venueInput>,
  ) {
    return this.commands.execute(actor, {
      name: "venues.update.v1",
      venueId: params.id,
      input: data,
    });
  }
}
