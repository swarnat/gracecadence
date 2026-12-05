import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import type { z } from "zod";
import type { Actor } from "./access";
import { Contract, Current, Input, Require } from "./http";

type EventParam = z.infer<typeof dto.idParam>;
type EntryParam = z.infer<typeof dto.eventEntryParam>;

@ApiTags("Veranstaltungstypen und Einträge")
@ApiCookieAuth("gemeinde_session")
@Controller("api")
export class EventDataController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get("event-types")
  @Require("settings.manage")
  @Contract({
    response: dto.eventType.array(),
    summary: "Veranstaltungstypen und ihre Felder auflisten",
  })
  types(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "event-types.list.v1" });
  }

  @Get("event-types/agenda-teams")
  @Require("settings.manage")
  @Contract({
    response: dto.named
      .pick({ id: true, name: true })
      .extend({ campus: dto.named.pick({ name: true }).nullable() })
      .array(),
    summary: "Aktive Teams für Ablaufplan-Vorlagen und Bausteine",
  })
  agendaTeams(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "event-types.list-agenda-teams.v1",
    });
  }

  @Post("event-types")
  @Require("settings.manage")
  @Contract({
    body: dto.eventTypeInput,
    response: dto.eventType,
    code: 201,
    summary: "Veranstaltungstyp mit anpassbaren Feldern anlegen",
  })
  createType(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof dto.eventTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "event-types.create.v1",
      input,
    });
  }

  @Patch("event-types/:id")
  @Require("settings.manage")
  @Contract({
    params: dto.idParam,
    body: dto.eventTypeUpdate,
    response: dto.eventType,
    summary: "Veranstaltungstyp und seine Felder bearbeiten",
  })
  editType(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") { revision, ...input }: z.infer<typeof dto.eventTypeUpdate>,
  ) {
    return this.registry.execute(actor, {
      name: "event-types.update.v1",
      typeId: id,
      input: { ...input, revision },
    });
  }

  @Get("event-data/overview")
  @Contract({
    query: dto.eventQuery,
    response: dto.eventDataOverview.array(),
    summary: "Freigegebene Listenfelder sichtbarer Veranstaltungen",
  })
  overview(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof dto.eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "event-data.list-overview.v1",
      filter: query,
    });
  }

  @Get("events/:id/custom-data")
  @Contract({
    params: dto.idParam,
    response: dto.eventData,
    summary: "Struktur und Zusatzinfos einer Veranstaltung",
  })
  data(@Current() actor: Actor, @Input("params") { id }: EventParam) {
    return this.queries.execute(actor, {
      name: "event-data.get.v1",
      eventId: id,
    });
  }

  @Patch("events/:id/type")
  @Contract({
    params: dto.idParam,
    body: dto.eventTypeAssignment,
    response: dto.eventData,
    summary: "Veranstaltungstyp zuordnen",
  })
  assignType(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof dto.eventTypeAssignment>,
  ) {
    return this.registry.execute(actor, {
      name: "event-data.assign-type.v1",
      eventId: id,
      input,
    });
  }

  @Patch("events/:id/custom-data")
  @Contract({
    params: dto.idParam,
    body: dto.eventDataUpdate,
    response: dto.eventData,
    summary: "Zusatzinfos einer Veranstaltung speichern",
  })
  saveData(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof dto.eventDataUpdate>,
  ) {
    return this.registry.execute(actor, {
      name: "event-data.save-values.v1",
      eventId: id,
      input,
    });
  }

  @Get("events/:id/entries")
  @Contract({
    params: dto.idParam,
    query: dto.eventEntryQuery,
    response: dto.eventEntryPage,
    summary: "Frei strukturierte Einträge einer Veranstaltung auflisten",
  })
  entries(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("query") query: z.infer<typeof dto.eventEntryQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "event-entries.list.v1",
      eventId: id,
      filter: query,
    });
  }

  @Get("events/:id/entries/:entryId")
  @Contract({
    params: dto.eventEntryParam,
    response: dto.eventEntry,
    summary: "Eintrag mit allen gespeicherten Feldern ansehen",
  })
  entry(@Current() actor: Actor, @Input("params") { id, entryId }: EntryParam) {
    return this.queries.execute(actor, {
      name: "event-entries.get.v1",
      eventId: id,
      entryId,
    });
  }

  @Post("events/:id/entries")
  @Contract({
    params: dto.idParam,
    body: dto.eventEntryInput,
    response: dto.eventEntry,
    code: 201,
    summary: "Eintrag zu einer Veranstaltung erfassen",
  })
  createEntry(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof dto.eventEntryInput>,
  ) {
    return this.registry.execute(actor, {
      name: "event-entries.create.v1",
      eventId: id,
      input,
    });
  }

  @Patch("events/:id/entries/:entryId")
  @Contract({
    params: dto.eventEntryParam,
    body: dto.eventEntryUpdate,
    response: dto.eventEntry,
    summary: "Eintrag bearbeiten",
  })
  editEntry(
    @Current() actor: Actor,
    @Input("params") { id, entryId }: EntryParam,
    @Input("body") { revision, ...input }: z.infer<typeof dto.eventEntryUpdate>,
  ) {
    return this.registry.execute(actor, {
      name: "event-entries.update.v1",
      eventId: id,
      entryId,
      input: { ...input, revision },
    });
  }

  @Patch("events/:id/entries/:entryId/archive")
  @Contract({
    params: dto.eventEntryParam,
    body: dto.eventEntryArchive,
    response: dto.eventEntry,
    summary: "Eintrag archivieren oder reaktivieren",
  })
  archiveEntry(
    @Current() actor: Actor,
    @Input("params") { id, entryId }: EntryParam,
    @Input("body") input: z.infer<typeof dto.eventEntryArchive>,
  ) {
    return this.registry.execute(actor, {
      name: input.archived
        ? "event-entries.archive.v1"
        : "event-entries.restore.v1",
      eventId: id,
      entryId,
      revision: input.revision,
    });
  }
}
