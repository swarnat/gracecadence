import { idParam, ok } from "@gemeinde/contracts/scalars";
import { eventPage } from "@gemeinde/contracts/service-planning-views";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  archiveEventInput,
  seriesChangeInput,
  seriesInput,
  seriesResult,
  eventChangePreview,
  previewEventChangeInput,
  rescheduleEventInput,
  eventInput,
  eventItem,
  eventQuery,
  scheduleInput,
  standalone,
} from "@gemeinde/contracts/events";
import { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Contract, Current, Input, ApiSession } from "./http";

/** Appointments, events and series in the calendar. */
@ApiTags("Kalender und Dienste")
@ApiSession()
@Controller("api")
export class CalendarController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get("appointments")
  @Contract({
    query: eventQuery,
    response: standalone.array(),
    summary: "Sichtbare Einzeltermine im Zeitraum",
  })
  appointments(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof eventQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "appointments.list-standalone.v1",
      filter: query,
    });
  }

  @Post("appointments")
  @Contract({
    body: scheduleInput,
    response: standalone,
    code: 201,
    summary: "Einzeltermin anlegen",
  })
  createAppointment(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.create-standalone.v1",
      input: data,
    });
  }

  @Patch("appointments/:id")
  @Contract({
    params: idParam,
    body: scheduleInput,
    response: standalone,
    summary: "Einzeltermin bearbeiten",
  })
  editAppointment(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.update-standalone.v1",
      appointmentId: params.id,
      input: data,
    });
  }

  @Patch("appointments/:id/archive")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Einzeltermin archivieren",
  })
  archiveAppointment(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "appointments.archive-standalone.v1",
      appointmentId: params.id,
    });
  }

  @Get("events")
  @Contract({
    query: eventQuery,
    response: eventItem.array(),
    summary: "Sichtbare Events im Kalender",
  })
  list(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof eventQuery>,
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
    params: idParam,
    body: seriesChangeInput,
    response: seriesResult,
    summary: "Serientermine ändern",
  })
  updateSeries(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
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
    body: eventInput,
    response: eventItem,
    code: 201,
    summary: "Event und Termin gleichzeitig anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof eventInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.create.v1",
      input: data,
    });
  }

  @Get("events/:id")
  @Contract({
    params: idParam,
    response: eventPage,
    summary: "Event mit sichtbaren Dienstpositionen",
  })
  detail(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "events.get-details.v1",
      eventId: params.id,
    });
  }

  @Patch("events/:id")
  @Contract({
    params: idParam,
    body: scheduleInput,
    response: eventItem,
    summary: "Event bearbeiten oder im Kalender verschieben",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof scheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.update-schedule.v1",
      eventId: params.id,
      input: data,
    });
  }

  @Patch("events/:id/archive")
  @Contract({
    params: idParam,
    body: archiveEventInput,
    response: ok,
    summary: "Event und Termin archivieren",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: z.infer<typeof archiveEventInput>,
  ) {
    return this.commands.execute(actor, {
      name: "events.archive.v1",
      eventId: params.id,
      input,
    });
  }

  @Post("events/:id/preview-change")
  @Contract({
    params: idParam,
    body: previewEventChangeInput,
    response: eventChangePreview,
    code: 200,
    summary: "Folgen einer Terminänderung prüfen",
  })
  previewChange(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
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
    params: idParam,
    body: rescheduleEventInput,
    response: eventItem,
    summary: "Terminänderung bestätigen und Betroffene informieren",
  })
  change(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: z.infer<typeof rescheduleEventInput>,
  ) {
    return this.commands.execute(actor, {
      ...input,
      name: "events.reschedule.v1",
      eventId: id,
    });
  }
}
