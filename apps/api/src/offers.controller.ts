import {
  contactRegistrationInput,
  offer,
  offerAttendance,
  offerCreateInput,
  offerFields,
  offerGroup,
  offerPublication,
  offerRegistrations,
  offerType,
  offersFilter,
  offerUpdateInput,
  registration,
  registrationForm,
  registrationFormFilter,
} from "@gemeinde/contracts/registrations";
import { staffGuestInput } from "@gemeinde/contracts/guest-registrations";
import { idParam } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Get,
  Header,
  Inject,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Anmeldeangebote")
@ApiSession()
@Controller("api/offers")
export class OffersController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: offersFilter,
    response: offerGroup.array(),
    summary: "Angebotsgruppen mit ihrer Anmeldung auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof offersFilter>,
  ) {
    return this.queries.execute(actor, { name: "offers.list.v1", ...filter });
  }

  @Get("types")
  @Contract({
    response: offerType.array(),
    summary: "Gruppentypen für Angebote auflisten",
  })
  types(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "offer-types.list.v1" });
  }

  @Post()
  @Contract({
    body: offerCreateInput,
    response: offer,
    code: 201,
    summary: "Anmeldung für eine Gruppe einrichten",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof offerCreateInput>,
  ) {
    return this.commands.execute(actor, { name: "offers.create.v1", input });
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: offerUpdateInput,
    response: offer,
    summary: "Anmeldung einer Gruppe ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof offerUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "offers.update.v1",
      offerId: id,
      input,
    });
  }

  @Get(":id/fields")
  @Contract({
    params: idParam,
    response: offerFields,
    summary: "Formularfelder einer Anmeldung auflisten",
  })
  fields(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "offer-fields.list.v1",
      offerId: id,
    });
  }

  @Put(":id/fields")
  @Contract({
    params: idParam,
    body: offerFields,
    response: offerFields,
    summary: "Formularfelder einer Anmeldung festlegen",
  })
  replaceFields(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof offerFields>,
  ) {
    return this.commands.execute(actor, {
      name: "offer-fields.replace.v1",
      offerId: id,
      input,
    });
  }

  @Get(":id/registrations")
  @Contract({
    params: idParam,
    response: offerRegistrations,
    summary: "Anmeldungen eines Angebots auflisten",
  })
  registrations(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "registrations.list.v1",
      offerId: id,
    });
  }

  @Get(":id/registrations/export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="anmeldungen.csv"')
  @Contract({
    params: idParam,
    response: "csv",
    summary: "Anmeldungen eines Angebots als CSV exportieren",
  })
  exportRegistrations(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "registrations.export-csv.v1",
      offerId: id,
    });
  }

  @Get(":id/registrations/form")
  @Contract({
    params: idParam,
    query: registrationFormFilter,
    response: registrationForm,
    summary: "Formular zum Anmelden durch das Büro laden",
  })
  registrationForm(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") { contactId }: Input<typeof registrationFormFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "registrations.get-form.v1",
      offerId: id,
      contactId,
    });
  }

  @Post(":id/registrations")
  @Contract({
    params: idParam,
    body: contactRegistrationInput,
    response: registration.array(),
    code: 201,
    summary: "Eine Kontaktperson oder ihre Kinder anmelden",
  })
  register(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof contactRegistrationInput>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.register.v1",
      offerId: id,
      input,
    });
  }

  @Post(":id/registrations/guests")
  @Contract({
    params: idParam,
    body: staffGuestInput,
    response: registration.array(),
    code: 201,
    summary: "Gäste anlegen und anmelden",
  })
  registerGuest(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof staffGuestInput>,
  ) {
    return this.commands.execute(actor, {
      name: "registrations.register-guest.v1",
      offerId: id,
      input,
    });
  }

  @Patch(":id/publication")
  @Contract({
    params: idParam,
    body: offerPublication,
    response: offer,
    summary: "Ein Angebot veröffentlichen oder zurückziehen",
  })
  publication(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") { published }: Input<typeof offerPublication>,
  ) {
    return this.commands.execute(actor, {
      name: "offers.publish.v1",
      offerId: id,
      published,
    });
  }

  @Patch(":id/attendance")
  @Contract({
    params: idParam,
    body: offerAttendance,
    response: offer,
    summary: "Zahl der Teilnehmenden eines Angebots eintragen",
  })
  attendance(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof offerAttendance>,
  ) {
    return this.commands.execute(actor, {
      name: "offers.record-attendance.v1",
      offerId: id,
      input,
    });
  }
}
