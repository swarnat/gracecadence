import {
  agendaInput,
  agendaResult,
  personalAgendaTask,
} from "@gemeinde/contracts/agenda";
import { id, idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { Controller, Get, Inject, Patch, StreamableFile } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  arrangementView,
  songDetail,
  songList,
  songQuery,
} from "@gemeinde/contracts/songs";
import type { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { attachment, Contract, Current, Input, ApiSession } from "./http";

type Id = z.infer<typeof idParam>;
type Agenda = z.infer<typeof agendaInput>;

@ApiTags("Ablaufpläne")
@ApiSession()
@Controller("api")
export class AgendaController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get("events/:id/agenda/songbeamer.col")
  @Contract({
    params: idParam,
    response: "binary-file",
    summary: "Ablaufdatei für SongBeamer herunterladen",
  })
  async exportSongBeamer(@Current() actor: Actor, @Input("params") { id }: Id) {
    const text = await this.queries.execute(actor, {
      name: "agenda.export-songbeamer.v1",
      eventId: id,
    });
    return new StreamableFile(Buffer.from(text), {
      type: "application/octet-stream",
      disposition: 'attachment; filename="ablaufplan.col"',
    });
  }

  @Get("events/:id/agenda/songs/:songId/arrangements")
  @Contract({
    params: idParam.extend({ songId: id }),
    response: arrangementView.array(),
    summary: "Arrangements für ein Lied im Ablauf auswählen",
  })
  arrangements(
    @Current() actor: Actor,
    @Input("params") { id, songId }: Id & { songId: string },
  ) {
    return this.queries.execute(actor, {
      name: "agenda.list-arrangements.v1",
      eventId: id,
      songId,
    });
  }
  @Get("events/:id/agenda/arrangements/:arrangementId/songbeamer.sng")
  @Contract({
    params: idParam.extend({ arrangementId: id }),
    response: "binary-file",
    summary: "SongBeamer-Datei zu einem Ablaufpunkt herunterladen",
  })
  async songBeamer(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: Id & { arrangementId: string },
  ) {
    const file = await this.queries.execute(actor, {
      name: "agenda.download-arrangement-songbeamer.v1",
      eventId: id,
      arrangementId,
    });
    return new StreamableFile(file.content, {
      type: "application/octet-stream",
      disposition: attachment(file.fileName, "lied.sng"),
    });
  }

  @Get("events/:id/agenda/arrangements/:arrangementId/score")
  @Contract({
    params: idParam.extend({ arrangementId: id }),
    response: "pdf-file",
    summary: "Noten-PDF zu einem Ablaufpunkt herunterladen",
  })
  async score(
    @Current() actor: Actor,
    @Input("params") { id, arrangementId }: Id & { arrangementId: string },
  ) {
    const bytes = await this.queries.execute(actor, {
      name: "agenda.download-arrangement-score.v1",
      eventId: id,
      arrangementId,
    });
    return new StreamableFile(bytes, {
      type: "application/pdf",
      disposition: 'attachment; filename="noten.pdf"',
    });
  }

  @Get("events/:id/agenda")
  @Contract({
    params: idParam,
    response: agendaResult,
    summary: "Ablaufplan mit Programmpunkten lesen",
  })
  read(@Current() actor: Actor, @Input("params") { id }: Id) {
    return this.queries.execute(actor, { name: "agenda.get.v1", eventId: id });
  }

  @Patch("events/:id/agenda")
  @Contract({
    params: idParam,
    body: agendaInput,
    response: agendaResult,
    summary: "Ablaufplan speichern",
  })
  async save(
    @Current() actor: Actor,
    @Input("params") { id }: Id,
    @Input("body") input: Agenda,
  ) {
    await this.commands.execute(actor, {
      name: "agenda.save.v1",
      eventId: id,
      input,
    });
    return this.queries.execute(actor, { name: "agenda.get.v1", eventId: id });
  }

  @Get("my-agenda-tasks")
  @Contract({
    response: personalAgendaTask.array(),
    summary: "Eigene bevorstehende Ablaufaufgaben lesen",
  })
  personalTasks(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "agenda.list-my-tasks.v1" });
  }

  @Get("events/:id/agenda/songs")
  @Contract({
    params: idParam,
    query: songQuery,
    response: songList,
    summary: "Lieder für diesen Ablaufplan suchen",
  })
  songs(
    @Current() actor: Actor,
    @Input("params") { id }: Id,
    @Input("query") query: z.infer<typeof songQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "agenda.search-songs.v1",
      eventId: id,
      filter: query,
    });
  }

  @Get("events/:id/agenda/songs/:songId")
  @Contract({
    params: idParam.extend({ songId: id }),
    response: songDetail,
    summary: "Liedtext zu einem Ablaufpunkt lesen",
  })
  song(
    @Current() actor: Actor,
    @Input("params") { id, songId }: Id & { songId: string },
  ) {
    return this.queries.execute(actor, {
      name: "agenda.get-linked-song.v1",
      eventId: id,
      songId,
    });
  }
}
