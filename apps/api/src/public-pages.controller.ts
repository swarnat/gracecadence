import {
  publicCampus,
  publicEvent,
  publicEventFilter,
  publicEventListFilter,
} from "@gemeinde/contracts/event-publication";
import { publicFrame } from "@gemeinde/contracts/public-pages";
import { idParam } from "@gemeinde/contracts/scalars";
import { Controller, Get, Inject, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import {
  clientAddress,
  Contract,
  Input,
  Public,
  type AppRequest,
} from "./http";
import { cached, calendarFile } from "./public-answer";
import { PUBLIC_QUERY_REGISTRY, type PublicQueryRegistry } from "./queries";

/** The frame of the public pages and the published events. */
@ApiTags("Öffentliche Seiten")
@Controller("api/public")
export class PublicPagesController {
  constructor(
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Public()
  @Get("frame")
  @Contract({
    response: publicFrame,
    summary: "Gemeindename, Pflichtlinks und gefüllte Bereiche",
  })
  frame(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "public-pages.get-frame.v1" },
      ),
    );
  }

  @Public()
  @Get("events")
  @Contract({
    query: publicEventListFilter,
    response: publicEvent.array(),
    summary: "Veröffentlichte Termine auflisten",
  })
  events(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("query") filter: Input<typeof publicEventListFilter>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "events.list-public.v1", filter },
      ),
    );
  }

  @Public()
  @Get("events/campuses")
  @Contract({
    response: publicCampus.array(),
    summary: "Standorte mit veröffentlichten Terminen",
  })
  campuses(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "events.list-public-campuses.v1" },
      ),
    );
  }

  @Public()
  @Get("events/calendar.ics")
  @Contract({
    query: publicEventFilter,
    response: "calendar-file",
    summary: "Veröffentlichte Termine abonnieren",
  })
  async subscribe(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("query") filter: Input<typeof publicEventFilter>,
  ) {
    return calendarFile(
      await cached(
        response,
        this.queries.execute(
          { ip: clientAddress(request) },
          { name: "events.subscribe-public.v1", filter },
        ),
      ),
    );
  }

  @Public()
  @Get("events/:id")
  @Contract({
    params: idParam,
    response: publicEvent,
    summary: "Einen veröffentlichten Termin anzeigen",
  })
  event(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "events.get-public.v1", eventId: id },
      ),
    );
  }

  @Public()
  @Get("events/:id/calendar.ics")
  @Contract({
    params: idParam,
    response: "calendar-file",
    summary: "Veröffentlichten Termin als Kalenderdatei herunterladen",
  })
  async download(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return calendarFile(
      await cached(
        response,
        this.queries.execute(
          { ip: clientAddress(request) },
          { name: "events.download-public.v1", eventId: id },
        ),
      ),
      true,
    );
  }
}
