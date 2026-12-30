import { audit } from "@gemeinde/contracts/administration";
import { disclosure } from "@gemeinde/contracts/disclosure";
import {
  importCommit,
  imported,
  importInput,
  importPreview,
  invitation,
  mergeInput,
  peopleQuery,
  person,
  personDetail,
  personInput,
  personLabel,
  personPatch,
  relationship,
  relationshipInput,
  savedView,
  sendInvitationInput,
  viewInput,
} from "@gemeinde/contracts/people";
import { archived, id, idParam, ok } from "@gemeinde/contracts/scalars";
import { personActivity } from "@gemeinde/contracts/service-planning-views";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import {
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Patch,
  Post,
  Res,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { z } from "zod";
import { type Actor } from "./access";
import { Contract, Current, Input, Require, ApiSession } from "./http";

const relationParams = idParam.extend({ relationId: id });

@ApiTags("Personen")
@ApiSession()
@Controller("api/people")
export class PeopleController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get()
  @Contract({
    query: peopleQuery,
    response: person.array(),
    summary: "Sichtbare Personen suchen",
  })
  list(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof peopleQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "people.search.v1",
      filter: query,
    });
  }

  @Post()
  @Contract({
    body: personInput,
    response: person.partial().required({ id: true }),
    code: 201,
    summary: "Person anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof personInput>,
  ) {
    return this.registry.execute(actor, {
      name: "people.create.v1",
      input: data,
    });
  }

  @Get("export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="personen.csv"')
  @Contract({
    query: peopleQuery,
    response: "csv",
    summary: "Sichtbare Felder als CSV exportieren",
  })
  export(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof peopleQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "people.export-csv.v1",
      filter: query,
    });
  }

  @Get("names")
  @Contract({
    response: personLabel.array(),
    summary: "Namen der sichtbaren Personen für Auswahlfelder",
  })
  names(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "people.list-names.v1" });
  }

  @Get("views")
  @Contract({
    response: savedView.array(),
    summary: "Eigene gespeicherte Ansichten",
  })
  views(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "people.list-views.v1" });
  }

  @Post("views")
  @Contract({
    body: viewInput,
    response: savedView,
    code: 201,
    summary: "Ansicht speichern",
  })
  saveView(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof viewInput>,
  ) {
    return this.registry.execute(actor, {
      name: "people.save-view.v1",
      input: data,
    });
  }

  @Patch("views/:id/archive")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Eigene gespeicherte Ansicht archivieren",
  })
  archiveView(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.registry.execute(actor, {
      name: "people.archive-view.v1",
      viewId: params.id,
    });
  }

  @Post("import/preview")
  @Require("person.import")
  @Contract({
    body: importInput,
    response: importPreview,
    code: 201,
    summary: "CSV-Zuordnung und Dubletten prüfen",
  })
  preview(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof importInput>,
  ) {
    return this.queries.execute(actor, {
      name: "people.preview-import.v1",
      input: data,
    });
  }

  @Post("import")
  @Require("person.import")
  @Contract({
    body: importCommit,
    response: imported,
    code: 201,
    summary: "Ausgewählte Vorschauzeilen importieren",
  })
  import(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof importCommit>,
  ) {
    return this.registry.execute(actor, {
      name: "people.import-csv.v1",
      input: data,
    });
  }

  @Get(":id")
  @Contract({
    params: idParam,
    response: personDetail,
    summary: "Personendetail mit Feldfreigaben",
  })
  detail(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "people.get-details.v1",
      personId: params.id,
    });
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: personPatch,
    response: person.partial().required({ id: true }),
    summary: "Sichtbare Personenfelder bearbeiten",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof personPatch>,
  ) {
    return this.registry.execute(actor, {
      name: "people.update.v1",
      personId: params.id,
      input: data,
    });
  }

  @Patch(":id/archive")
  @Require("person.archive")
  @Contract({
    params: idParam,
    body: archived,
    response: archived,
    summary: "Person archivieren oder reaktivieren",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof archived>,
  ) {
    return this.registry.execute(actor, {
      name: data.archived ? "people.archive.v1" : "people.restore.v1",
      personId: params.id,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Archivierte Person endgültig löschen",
  })
  delete(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.registry.execute(actor, {
      name: "people.delete.v1",
      personId: params.id,
    });
  }

  @Post(":id/disclosure")
  @Contract({
    params: idParam,
    response: disclosure,
    code: 201,
    summary:
      "Alle gespeicherten Daten einer Person ausgeben und protokollieren",
  })
  disclose(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.registry.execute(actor, {
      name: "people.disclose.v1",
      personId: params.id,
    });
  }

  @Get(":id/activity")
  @Contract({
    params: idParam,
    response: personActivity,
    summary: "Sichtbare Mitgliedschaften und Dienste einer Person",
  })
  activity(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "people.get-activity.v1",
      personId: params.id,
    });
  }

  @Get(":id/history")
  @Contract({
    params: idParam,
    response: audit.array(),
    summary: "Änderungshistorie mit Feldfreigaben",
  })
  history(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "people.get-history.v1",
      personId: params.id,
    });
  }

  @Post(":id/relationships")
  @Contract({
    params: idParam,
    body: relationshipInput,
    response: relationship,
    code: 201,
    summary: "Familienbeziehung eintragen",
  })
  relation(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof relationshipInput>,
  ) {
    return this.registry.execute(actor, {
      name: "people.add-relationship.v1",
      personId: params.id,
      input: data,
    });
  }

  @Patch(":id/relationships/:relationId/archive")
  @Contract({
    params: relationParams,
    response: ok,
    summary: "Familienbeziehung archivieren",
  })
  archiveRelation(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof relationParams>,
  ) {
    return this.registry.execute(actor, {
      name: "people.archive-relationship.v1",
      personId: params.id,
      relationshipId: params.relationId,
    });
  }

  @Get(":id/invitation")
  @Contract({
    params: idParam,
    response: invitation.nullable(),
    summary: "Einladungsstatus",
  })
  async invitation(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Res() response: Response,
  ) {
    const invitation = await this.queries.execute(actor, {
      name: "people.get-invitation.v1",
      personId: params.id,
    });
    // Nest sends a bare null as an empty response. The API contract expects JSON null.
    response.json(invitation);
  }

  @Post(":id/invitation")
  @Contract({
    params: idParam,
    body: sendInvitationInput,
    response: invitation,
    code: 201,
    summary: "Einladung versenden oder erneuern",
  })
  invite(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") input: z.infer<typeof sendInvitationInput>,
  ) {
    return this.registry.execute(actor, {
      name: "people.send-invitation.v1",
      personId: params.id,
      input,
    });
  }

  @Post(":id/merge")
  @Require("person.merge")
  @Contract({
    params: idParam,
    body: mergeInput,
    response: ok,
    code: 201,
    summary: "Dubletten zusammenführen",
  })
  merge(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof mergeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "people.merge-duplicates.v1",
      personId: params.id,
      input: data,
    });
  }
}
