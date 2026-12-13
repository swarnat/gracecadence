import { named } from "@gemeinde/contracts/administration";
import {
  eventData,
  eventDataOverview,
  eventDataUpdate,
  eventEntry,
  eventEntryArchive,
  eventEntryInput,
  eventEntryPage,
  eventEntryParam,
  eventEntryQuery,
  eventEntryUpdate,
  eventType,
  eventTypeAssignment,
  eventTypeInput,
  eventTypeUpdate,
} from "@gemeinde/contracts/event-data";
import { eventQuery } from "@gemeinde/contracts/events";
import { idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { z } from "zod";
import type { Actor } from "./access";
import { Contract, Current, Input, Require, ApiSession } from "./http";

type EventParam = z.infer<typeof idParam>;
type EntryParam = z.infer<typeof eventEntryParam>;

const ManageSettings = Require("settings.manage");

@ApiTags("Veranstaltungstypen und Einträge")
@ApiSession()
@Controller("api")
export class EventDataController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get("event-types")
  @ManageSettings
  @Contract({
    response: eventType.array(),
    summary: "Veranstaltungstypen und ihre Felder auflisten",
  })
  types(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "event-types.list.v1" });
  }

  @Get("event-types/agenda-teams")
  @ManageSettings
  @Contract({
    response: named
      .pick({ id: true, name: true })
      .extend({ campus: named.pick({ name: true }).nullable() })
      .array(),
    summary: "Aktive Teams für Ablaufplan-Vorlagen und Bausteine",
  })
  agendaTeams(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "event-types.list-agenda-teams.v1",
    });
  }

  @Post("event-types")
  @ManageSettings
  @Contract({
    body: eventTypeInput,
    response: eventType,
    code: 201,
    summary: "Veranstaltungstyp mit anpassbaren Feldern anlegen",
  })
  createType(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof eventTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "event-types.create.v1",
      input,
    });
  }

  @Patch("event-types/:id")
  @ManageSettings
  @Contract({
    params: idParam,
    body: eventTypeUpdate,
    response: eventType,
    summary: "Veranstaltungstyp und seine Felder bearbeiten",
  })
  editType(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") { revision, ...input }: z.infer<typeof eventTypeUpdate>,
  ) {
    return this.registry.execute(actor, {
      name: "event-types.update.v1",
      typeId: id,
      input: { ...input, revision },
    });
  }

  @Get("event-data/overview")
  @Contract({
    query: eventQuery,
    response: eventDataOverview.array(),
    summary: "Freigegebene Listenfelder sichtbarer Veranstaltungen",
  })
  overview(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "event-data.list-overview.v1",
      filter: query,
    });
  }

  @Get("events/:id/custom-data")
  @Contract({
    params: idParam,
    response: eventData,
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
    params: idParam,
    body: eventTypeAssignment,
    response: eventData,
    summary: "Veranstaltungstyp zuordnen",
  })
  assignType(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof eventTypeAssignment>,
  ) {
    return this.registry.execute(actor, {
      name: "event-data.assign-type.v1",
      eventId: id,
      input,
    });
  }

  @Patch("events/:id/custom-data")
  @Contract({
    params: idParam,
    body: eventDataUpdate,
    response: eventData,
    summary: "Zusatzinfos einer Veranstaltung speichern",
  })
  saveData(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof eventDataUpdate>,
  ) {
    return this.registry.execute(actor, {
      name: "event-data.save-values.v1",
      eventId: id,
      input,
    });
  }

  @Get("events/:id/entries")
  @Contract({
    params: idParam,
    query: eventEntryQuery,
    response: eventEntryPage,
    summary: "Frei strukturierte Einträge einer Veranstaltung auflisten",
  })
  entries(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("query") query: z.infer<typeof eventEntryQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "event-entries.list.v1",
      eventId: id,
      filter: query,
    });
  }

  @Get("events/:id/entries/:entryId")
  @Contract({
    params: eventEntryParam,
    response: eventEntry,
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
    params: idParam,
    body: eventEntryInput,
    response: eventEntry,
    code: 201,
    summary: "Eintrag zu einer Veranstaltung erfassen",
  })
  createEntry(
    @Current() actor: Actor,
    @Input("params") { id }: EventParam,
    @Input("body") input: z.infer<typeof eventEntryInput>,
  ) {
    return this.registry.execute(actor, {
      name: "event-entries.create.v1",
      eventId: id,
      input,
    });
  }

  @Patch("events/:id/entries/:entryId")
  @Contract({
    params: eventEntryParam,
    body: eventEntryUpdate,
    response: eventEntry,
    summary: "Eintrag bearbeiten",
  })
  editEntry(
    @Current() actor: Actor,
    @Input("params") { id, entryId }: EntryParam,
    @Input("body") { revision, ...input }: z.infer<typeof eventEntryUpdate>,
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
    params: eventEntryParam,
    body: eventEntryArchive,
    response: eventEntry,
    summary: "Eintrag archivieren oder reaktivieren",
  })
  archiveEntry(
    @Current() actor: Actor,
    @Input("params") { id, entryId }: EntryParam,
    @Input("body") input: z.infer<typeof eventEntryArchive>,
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
