import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  availability,
  bookingDecisionInput,
  bookingInput,
  bookingListFilter,
  bookingNote,
  bookingView,
  seriesDecision,
  resourceInput,
  resourceOptions,
  resourcesFilter,
  openRequestsFilter,
  resourceView,
  type BookingDecision,
  type BookingInput,
  type BookingListFilter,
  type BookingNote,
  type OpenRequestsFilter,
  type ResourceInput,
  type ResourcesFilter,
} from "@gemeinde/contracts/resources";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Contract, Current, Input, ApiSession } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Ressourcen")
@ApiSession()
@Controller("api/resources")
export class ResourcesController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("options")
  @Contract({
    response: resourceOptions,
    summary: "Auswahl für Ressourcenstammdaten",
  })
  options(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "resources.options.v1" });
  }

  @Get()
  @Contract({
    query: resourcesFilter,
    response: resourceView.array(),
    summary: "Ressourcen nach Standort und Art auflisten",
  })
  list(@Current() actor: Actor, @Input("query") filter: ResourcesFilter) {
    return this.queries.execute(actor, { name: "resources.list.v1", filter });
  }
  @Post()
  @Contract({
    body: resourceInput,
    response: resourceView,
    code: 201,
    summary: "Ressource anlegen",
  })
  add(@Current() actor: Actor, @Input("body") input: ResourceInput) {
    return this.commands.execute(actor, { name: "resources.create.v1", input });
  }
  @Patch(":id")
  @Contract({
    params: idParam,
    body: resourceInput,
    response: resourceView,
    summary: "Ressource bearbeiten",
  })
  update(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: ResourceInput,
  ) {
    return this.commands.execute(actor, {
      name: "resources.update.v1",
      resourceId: params.id,
      input,
    });
  }
  @Patch(":id/archive")
  @Contract({
    params: idParam,
    response: resourceView,
    summary: "Ressource archivieren",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "resources.archive.v1",
      resourceId: params.id,
    });
  }
  @Get("bookings")
  @Contract({
    query: bookingListFilter,
    response: bookingView.array(),
    summary: "Buchungen und Anfragen im Zeitraum",
  })
  bookings(@Current() actor: Actor, @Input("query") filter: BookingListFilter) {
    return this.queries.execute(actor, {
      name: "resources.bookings.v1",
      filter,
    });
  }
  @Get("requests")
  @Contract({
    query: openRequestsFilter,
    response: bookingView.array(),
    summary: "Alle offenen Anfragen, über die das Konto entscheidet",
  })
  openRequests(
    @Current() actor: Actor,
    @Input("query") filter: OpenRequestsFilter,
  ) {
    return this.queries.execute(actor, {
      name: "resources.list-open-requests.v1",
      filter,
    });
  }
  @Post("availability")
  @Contract({
    body: bookingInput,
    response: availability,
    code: 200,
    summary: "Buchungskonflikte vor dem Absenden prüfen",
  })
  check(@Current() actor: Actor, @Input("body") input: BookingInput) {
    return this.queries.execute(actor, {
      name: "resources.check-availability.v1",
      input,
    });
  }
  @Post("bookings")
  @Contract({
    body: bookingInput,
    response: bookingView,
    code: 201,
    summary: "Ressource buchen oder anfragen",
  })
  book(@Current() actor: Actor, @Input("body") input: BookingInput) {
    return this.commands.execute(actor, { name: "resources.book.v1", input });
  }
  @Patch("bookings/:id")
  @Contract({
    params: idParam,
    body: bookingDecisionInput,
    response: bookingView,
    summary: "Buchung bestätigen oder ablehnen",
  })
  decide(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: BookingDecision,
  ) {
    return this.commands.execute(actor, {
      name: "resources.decide.v1",
      bookingId: params.id,
      input,
    });
  }
  @Patch("bookings/:id/note")
  @Contract({
    params: idParam,
    body: bookingNote,
    response: ok,
    summary: "Zweck und Person einer Buchung von Hand ändern",
  })
  annotate(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: BookingNote,
  ) {
    return this.commands.execute(actor, {
      name: "resources.annotate.v1",
      bookingId: params.id,
      input,
    });
  }
  @Patch("bookings/:id/series")
  @Contract({
    params: idParam,
    body: bookingDecisionInput,
    response: seriesDecision,
    summary: "Alle offenen Anfragen einer Serie bestätigen oder ablehnen",
  })
  decideSeries(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: BookingDecision,
  ) {
    return this.commands.execute(actor, {
      name: "resources.decide-series.v1",
      bookingId: params.id,
      input,
    });
  }
}
