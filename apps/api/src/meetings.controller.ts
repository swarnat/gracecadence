import {
  calendarMeeting,
  meetingArchiveInput,
  meetingCalendarFilter,
  meetingCheckInput,
  meetingConflicts,
  meetingGroup,
  meetingInput,
  meetingPage,
  meetingsFilter,
  meetingUpdateInput,
} from "@gemeinde/contracts/meetings";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Gruppentreffen")
@ApiSession()
@Controller("api")
export class MeetingsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("groups/:id/meetings")
  @Contract({
    params: idParam,
    query: meetingsFilter,
    response: meetingPage,
    summary: "Treffen einer Gruppe auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") filter: Input<typeof meetingsFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "meetings.list.v1",
      groupId: id,
      filter,
    });
  }

  @Post("groups/:id/meetings")
  @Contract({
    params: idParam,
    body: meetingInput,
    response: idParam,
    code: 201,
    summary: "Ein Treffen oder regelmäßige Treffen anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof meetingInput>,
  ) {
    return this.commands.execute(actor, {
      name: "meetings.create.v1",
      groupId: id,
      input,
    });
  }

  @Get("meetings")
  @Contract({
    query: meetingCalendarFilter,
    response: calendarMeeting.array(),
    summary: "Sichtbare Gruppentreffen eines Zeitraums auflisten",
  })
  calendar(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof meetingCalendarFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "meetings.list-calendar.v1",
      filter,
    });
  }

  @Get("meetings/groups")
  @Contract({
    response: meetingGroup.array(),
    summary: "Gruppen auflisten, für die das Konto Treffen planen darf",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "meetings.list-groups.v1" });
  }

  @Post("meetings/check-resources")
  @Contract({
    body: meetingCheckInput,
    response: meetingConflicts,
    code: 200,
    summary: "Belegte Ressourcen für geplante Treffen finden",
  })
  checkResources(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof meetingCheckInput>,
  ) {
    return this.queries.execute(actor, {
      name: "meetings.check-resources.v1",
      input,
    });
  }

  @Patch("meetings/:id")
  @Contract({
    params: idParam,
    body: meetingUpdateInput,
    response: ok,
    summary: "Ein Treffen oder die Treffen einer Serie ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof meetingUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "meetings.update.v1",
      meetingId: id,
      input,
    });
  }

  @Patch("meetings/:id/archive")
  @Contract({
    params: idParam,
    body: meetingArchiveInput,
    response: ok,
    summary: "Ein Treffen entfernen oder eine Serie beenden",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") { scope }: Input<typeof meetingArchiveInput>,
  ) {
    return this.commands.execute(actor, {
      name: "meetings.archive.v1",
      meetingId: id,
      scope,
    });
  }
}
