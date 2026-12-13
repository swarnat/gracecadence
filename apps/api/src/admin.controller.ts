import {
  bundle,
  bundleInput,
  explanation,
  explanationInput,
  grant,
  grantInput,
} from "@gemeinde/contracts/access";
import { imported } from "@gemeinde/contracts/people";
import { archived, id, idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  directoryResource,
  audit,
  directory,
  named,
  namedInput,
  settings,
  settingsResult,
} from "@gemeinde/contracts/administration";
import {
  deliveryStatus,
  mailTemplate,
  mailTemplateInput,
  messageInput,
  recipient,
  recipientsQuery,
} from "@gemeinde/contracts/messaging";
import { z } from "zod";
import type { Actor } from "./access";
import { Contract, Current, Input, Require, ApiSession } from "./http";

const resourceParam = z.object({ resource: directoryResource });
const resourceId = resourceParam.extend({ id: id });

const ManageSettings = Require("settings.manage");

const ManageAccess = Require("access.manage");

@ApiTags("Administration")
@ApiSession()
@Controller("api")
export class AdminController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get("directory")
  @Contract({
    response: directory,
    summary: "Gemeinde und sichtbare Stammdaten",
  })
  directory(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "directory.list-visible.v1" });
  }

  @Patch("admin/settings")
  @ManageSettings
  @Contract({
    body: settings,
    response: settingsResult,
    summary: "Gemeindeeinstellungen speichern",
  })
  settings(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof settings>,
  ) {
    return this.registry.execute(actor, {
      name: "parish.update-settings.v1",
      input: data,
    });
  }

  @Get("admin/mail-delivery")
  @ManageSettings
  @Contract({
    response: deliveryStatus,
    summary: "Endgültig fehlgeschlagene E-Mails der letzten 24 Stunden",
  })
  mailDelivery(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "mail-delivery.get-status.v1" });
  }

  @Get("admin/audit")
  @Require("audit.read")
  @Contract({ response: audit.array(), summary: "Neueste Audit-Einträge" })
  audit(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "audit.list-recent.v1" });
  }

  @Get("admin/directory/:resource")
  @ManageSettings
  @Contract({
    params: resourceParam,
    response: named.array(),
    summary: "Stammdaten einschließlich Archiv",
  })
  names(
    @Current() actor: Actor,
    @Input("params") params: z.infer<typeof resourceParam>,
  ) {
    return this.queries.execute(actor, {
      name: "directory.list-for-management.v1",
      resource: params.resource,
    });
  }

  @Post("admin/directory/:resource")
  @ManageSettings
  @Contract({
    params: resourceParam,
    body: namedInput,
    response: named,
    code: 201,
    summary: "Standort oder Personenstatus anlegen",
  })
  createName(
    @Current() actor: Actor,
    @Input("params") params: z.infer<typeof resourceParam>,
    @Input("body") data: z.infer<typeof namedInput>,
  ) {
    return this.registry.execute(actor, {
      name: `${params.resource}.create.v1`,
      input: data,
    });
  }

  @Patch("admin/directory/:resource/:id")
  @ManageSettings
  @Contract({
    params: resourceId,
    body: z.union([namedInput, archived]),
    response: named,
    summary: "Stammdaten bearbeiten oder archivieren",
  })
  editName(
    @Current() actor: Actor,
    @Input("params") params: z.infer<typeof resourceId>,
    @Input("body")
    data: z.infer<typeof namedInput> | z.infer<typeof archived>,
  ) {
    return this.registry.execute(
      actor,
      "name" in data
        ? {
            name: `${params.resource}.rename.v1`,
            entryId: params.id,
            input: data,
          }
        : {
            name: data.archived
              ? `${params.resource}.archive.v1`
              : `${params.resource}.restore.v1`,
            entryId: params.id,
          },
    );
  }

  @Get("access/bundles")
  @ManageAccess
  @Contract({ response: bundle.array(), summary: "Rollenbündel auflisten" })
  bundles(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "role-bundles.list.v1" });
  }

  @Post("access/bundles")
  @ManageAccess
  @Contract({
    body: bundleInput,
    response: bundle,
    code: 201,
    summary: "Rollenbündel anlegen",
  })
  createBundle(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof bundleInput>,
  ) {
    return this.registry.execute(actor, {
      name: "role-bundles.create.v1",
      input: data,
    });
  }

  @Patch("access/bundles/:id")
  @ManageAccess
  @Contract({
    params: idParam,
    body: bundleInput,
    response: bundle,
    summary: "Rollenbündel bearbeiten",
  })
  editBundle(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof bundleInput>,
  ) {
    return this.registry.execute(actor, {
      name: "role-bundles.update.v1",
      bundleId: params.id,
      input: data,
    });
  }

  @Patch("access/bundles/:id/archive")
  @ManageAccess
  @Contract({
    params: idParam,
    body: archived,
    response: bundle,
    summary: "Rollenbündel archivieren oder reaktivieren",
  })
  archiveBundle(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof archived>,
  ) {
    return this.registry.execute(actor, {
      name: data.archived
        ? "role-bundles.archive.v1"
        : "role-bundles.restore.v1",
      bundleId: params.id,
    });
  }

  @Get("access/grants")
  @ManageAccess
  @Contract({
    response: grant.array(),
    summary: "Rechtefreigaben auflisten",
  })
  grants(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "access-grants.list.v1" });
  }

  @Post("access/grants")
  @ManageAccess
  @Contract({
    body: grantInput,
    response: grant,
    code: 201,
    summary: "Recht an Benutzergruppe vergeben",
  })
  createGrant(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof grantInput>,
  ) {
    return this.registry.execute(actor, {
      name: "access-grants.create.v1",
      input: data,
    });
  }

  @Patch("access/grants/:id")
  @ManageAccess
  @Contract({
    params: idParam,
    body: grantInput,
    response: grant,
    summary: "Rechtefreigabe ändern",
  })
  editGrant(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof grantInput>,
  ) {
    return this.registry.execute(actor, {
      name: "access-grants.replace.v1",
      grantId: params.id,
      input: data,
    });
  }

  @Patch("access/grants/:id/archive")
  @ManageAccess
  @Contract({
    params: idParam,
    response: grant,
    summary: "Rechtefreigabe beenden",
  })
  archiveGrant(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.registry.execute(actor, {
      name: "access-grants.archive.v1",
      grantId: params.id,
    });
  }

  @Post("access/explain")
  @Require("access.simulate")
  @Contract({
    body: explanationInput,
    response: explanation,
    code: 201,
    summary: "Berechtigung, Feldstufe und Herkunft erklären",
  })
  explain(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof explanationInput>,
  ) {
    return this.queries.execute(actor, {
      name: "access.explain.v1",
      input: data,
    });
  }

  @Get("mail/recipients")
  @Contract({
    query: recipientsQuery,
    response: recipient.array(),
    summary: "Zulässige Mail-Empfänger",
  })
  recipients(
    @Current() actor: Actor,
    @Input("query") query: z.infer<typeof recipientsQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "mail-recipients.list.v1",
      filter: query,
    });
  }

  @Get("mail/templates")
  @Contract({
    response: mailTemplate.array(),
    summary: "Verfügbare Mailvorlagen",
  })
  templates(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "mail-templates.list.v1" });
  }

  @Post("mail/templates")
  @Require("mail.template.manage")
  @Contract({
    body: mailTemplateInput,
    response: mailTemplate,
    code: 201,
    summary: "Mailvorlage anlegen",
  })
  createTemplate(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof mailTemplateInput>,
  ) {
    return this.registry.execute(actor, {
      name: "mail-templates.create.v1",
      input: data,
    });
  }

  @Patch("mail/templates/:id")
  @Require("mail.template.manage")
  @Contract({
    params: idParam,
    body: z.union([mailTemplateInput, archived]),
    response: mailTemplate,
    summary: "Mailvorlage bearbeiten oder archivieren",
  })
  editTemplate(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body")
    data: z.infer<typeof mailTemplateInput> | z.infer<typeof archived>,
  ) {
    return this.registry.execute(
      actor,
      "archived" in data
        ? {
            name: data.archived
              ? "mail-templates.archive.v1"
              : "mail-templates.restore.v1",
            templateId: params.id,
          }
        : {
            name: "mail-templates.update.v1",
            templateId: params.id,
            input: data,
          },
    );
  }

  @Post("mail/messages")
  @Contract({
    body: messageInput,
    response: imported,
    code: 201,
    summary: "E-Mail an zulässige Personen versenden",
  })
  message(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof messageInput>,
  ) {
    return this.registry.execute(actor, {
      name: "mail-messages.queue.v1",
      input: data,
    });
  }
}
