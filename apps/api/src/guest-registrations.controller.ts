import {
  guestCancellation,
  guestRegistration,
  guestRegistrationInput,
} from "@gemeinde/contracts/guest-registrations";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { linkInput } from "@gemeinde/contracts/service-planning";
import { Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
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

@ApiTags("Anmeldung ohne Konto")
@Controller("api")
export class GuestRegistrationsController {
  constructor(
    @Inject(CREDENTIAL_COMMANDS)
    private readonly commands: CredentialCommands,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly queries: PublicQueryRegistry,
  ) {}

  @Public()
  @Post("public/offers/:id/registrations")
  @HttpCode(200)
  @Contract({
    params: idParam,
    body: guestRegistrationInput,
    response: ok,
    summary: "Ohne Konto anmelden; die E-Mail enthält den Bestätigungslink",
  })
  request(
    @Req() request: AppRequest,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof guestRegistrationInput>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "registrations.request-guest.v1", offerId: id, input },
    );
  }

  @Public()
  @Post("registration-link/preview")
  @HttpCode(200)
  @Contract({
    body: linkInput,
    response: guestRegistration,
    summary: "Anmeldung zum Link anzeigen",
  })
  preview(
    @Req() request: AppRequest,
    @Input("body") { token }: Input<typeof linkInput>,
  ) {
    return this.queries.execute(
      { ip: clientAddress(request) },
      { name: "registrations.preview-guest.v1", token },
    );
  }

  @Public()
  @Post("registration-link/confirm")
  @HttpCode(200)
  @Contract({
    body: linkInput,
    response: guestRegistration,
    summary: "Anmeldung zum Link bestätigen",
  })
  confirm(
    @Req() request: AppRequest,
    @Input("body") { token }: Input<typeof linkInput>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "registrations.confirm-guest.v1", token },
    );
  }

  @Public()
  @Post("registration-link/cancel")
  @HttpCode(200)
  @Contract({
    body: guestCancellation,
    response: guestRegistration,
    summary: "Eine Anmeldung zum Link zurückziehen",
  })
  cancel(
    @Req() request: AppRequest,
    @Input("body") input: Input<typeof guestCancellation>,
  ) {
    return this.commands.execute(
      { ip: clientAddress(request) },
      { name: "registrations.cancel-guest.v1", ...input },
    );
  }
}
