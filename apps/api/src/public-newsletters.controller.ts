import {
  newsletterImageParams,
  newsletterSubscribeInput,
  newsletterSubscription,
  newsletterTokenInput,
  publicNewsletters,
} from "@gemeinde/contracts/newsletters";
import { ok } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Redirect,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import {
  CREDENTIAL_COMMANDS,
  type CredentialCommands,
} from "./credential-commands";
import {
  clientAddress,
  Contract,
  Input,
  Public,
  type AppRequest,
} from "./http";
import { PUBLIC_QUERY_REGISTRY, type PublicQueryRegistry } from "./queries";

@ApiTags("Newsletter")
@Public()
@Controller("api")
export class PublicNewslettersController {
  constructor(
    @Inject(CREDENTIAL_COMMANDS)
    private readonly commands: CredentialCommands,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Get("public/newsletters")
  @Public()
  @Contract({
    response: publicNewsletters,
    summary: "Öffentliche Newsletter auflisten",
  })
  list(@Req() request: AppRequest) {
    return this.queries.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.list-public.v1" },
    );
  }

  @Post("public/newsletters/subscriptions")
  @Public()
  @HttpCode(200)
  @Contract({
    body: newsletterSubscribeInput,
    response: ok,
    summary: "Newsletter ohne Konto bestellen",
  })
  request(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof newsletterSubscribeInput>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.request-subscription.v1", input },
    );
  }

  /** For mail programs that open the address instead; the page asks first. */
  @Get("public/newsletters/unsubscribe")
  @Public()
  @Redirect()
  @Contract({
    query: newsletterTokenInput,
    code: 302,
    summary: "Zur Seite weiterleiten, die ein Abo beendet",
  })
  unsubscribePage(
    @Input("query") { token }: Input<typeof newsletterTokenInput>,
  ) {
    return { url: "/oeffentlich/newsletter/abo#token=" + token };
  }

  /** Mail programs call it for the person; the body only names the way. */
  @Post("public/newsletters/unsubscribe")
  @Public()
  @HttpCode(200)
  @Contract({
    query: newsletterTokenInput,
    plainForm: true,
    response: ok,
    summary: "Newsletter mit einem Klick im Mailprogramm abbestellen",
  })
  oneClick(
    @Req() request: AppRequest,
    @Input("query") input: Input<typeof newsletterTokenInput>,
  ) {
    return this.endSubscription(request, input);
  }

  @Get("public/newsletter-images/:id/:imageId")
  @Public()
  @Contract({
    params: newsletterImageParams,
    response: "image-file",
    summary: "Bild einer verschickten Ausgabe ansehen",
  })
  async image(
    @Req() request: AppRequest,
    @Input("params") { id, imageId }: Input<typeof newsletterImageParams>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const content = await this.queries.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.read-image.v1", issueId: id, imageId },
    );
    response.setHeader("Cache-Control", "public, max-age=86400");
    // Mail programs in the browser show it from another origin.
    response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return new StreamableFile(content, { type: "image/jpeg" });
  }

  @Post("newsletter-link/preview")
  @Public()
  @HttpCode(200)
  @Contract({
    body: newsletterTokenInput,
    response: newsletterSubscription,
    summary: "Abo eines Links aus der E-Mail anzeigen",
  })
  preview(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof newsletterTokenInput>,
  ) {
    return this.queries.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.preview-link.v1", input },
    );
  }

  @Post("newsletter-link/confirm")
  @Public()
  @HttpCode(200)
  @Contract({
    body: newsletterTokenInput,
    response: ok,
    summary: "Newsletter ohne Konto bestätigen",
  })
  confirm(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof newsletterTokenInput>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.confirm-subscription.v1", input },
    );
  }

  @Post("newsletter-link/end")
  @Public()
  @HttpCode(200)
  @Contract({
    body: newsletterTokenInput,
    response: ok,
    summary: "Newsletter über den Link aus der E-Mail abbestellen",
  })
  end(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof newsletterTokenInput>,
  ) {
    return this.endSubscription(request, input);
  }

  private endSubscription(
    request: AppRequest,
    input: Input<typeof newsletterTokenInput>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "newsletters.end-subscription.v1", input },
    );
  }
}
