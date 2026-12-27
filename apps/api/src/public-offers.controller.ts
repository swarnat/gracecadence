import {
  publicOffer,
  publicOfferDetails,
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
import { PUBLIC_QUERY_REGISTRY, type PublicQueryRegistry } from "./queries";

/** Only answers are cached, no errors: a limit concerns a single client. */
async function cached<Result>(response: Response, answer: Promise<Result>) {
  const result = await answer;
  response.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
  return result;
}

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
    response: publicOffer.array(),
    summary: "Veröffentlichte Angebote auflisten",
  })
  list(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return cached(
      response,
      this.queries.execute(
        { ip: clientAddress(request) },
        { name: "offers.list-public.v1" },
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
