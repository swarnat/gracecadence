import {
  publicOffer,
  publicOfferDetails,
  publicOfferFilter,
} from "@gemeinde/contracts/registrations";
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
import { cached } from "./public-answer";
import { PUBLIC_QUERY_REGISTRY, type PublicQueryRegistry } from "./queries";

@ApiTags("Öffentliche Angebote")
@Controller("api/public/offers")
export class PublicOffersController {
  constructor(
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Public()
  @Get()
  @Contract({
    query: publicOfferFilter,
    response: publicOffer.array(),
    summary: "Veröffentlichte Angebote auflisten",
  })
  list(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("query") filter: Input<typeof publicOfferFilter>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "offers.list-public.v1", filter },
      ),
    );
  }

  @Public()
  @Get(":id")
  @Contract({
    params: idParam,
    response: publicOfferDetails,
    summary: "Ein veröffentlichtes Angebot anzeigen",
  })
  get(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "offers.get-public.v1", offerId: id },
      ),
    );
  }
}
