import { idParam, ok } from "@gemeinde/contracts/scalars";
import {
  wikiArea,
  wikiAreaCreateInput,
  wikiAreaUpdateInput,
  wikiOption,
  wikiOptionsFilter,
  wikiPage,
  wikiPageCreateInput,
  wikiPageList,
  wikiPagesFilter,
  wikiPageUpdateInput,
  wikiRestoreInput,
  wikiVersionDetail,
  wikiVersionList,
  wikiVersionParams,
  wikiVersionsFilter,
} from "@gemeinde/contracts/wiki";
import { Controller, Delete, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Wiki")
@ApiSession()
@Controller("api/wiki")
export class WikiController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get("areas")
  @Contract({
    response: wikiArea.array(),
    summary: "Lesbare Bereiche des Wikis auflisten",
  })
  areas(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "wiki.list-areas.v1" });
  }

  @Get("groups")
  @Contract({
    response: wikiOption.array(),
    summary: "Gruppen auflisten, für die das Konto Bereiche anlegen darf",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "wiki.list-groups.v1" });
  }

  @Get("options")
  @Contract({
    query: wikiOptionsFilter,
    response: wikiOption.array(),
    summary: "Seiten auflisten, die alle Mitglieder einer Gruppe lesen",
  })
  options(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof wikiOptionsFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "wiki.list-options.v1",
      filter,
    });
  }

  @Post("areas")
  @Contract({
    body: wikiAreaCreateInput,
    response: idParam,
    code: 201,
    summary: "Einen Bereich für eine Gruppe oder für alle anlegen",
  })
  createArea(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof wikiAreaCreateInput>,
  ) {
    return this.commands.execute(actor, { name: "wiki.create-area.v1", input });
  }

  @Patch("areas/:id")
  @Contract({
    params: idParam,
    body: wikiAreaUpdateInput,
    response: ok,
    summary: "Einen Bereich und seine Kategorien ändern",
  })
  updateArea(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof wikiAreaUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.update-area.v1",
      areaId: id,
      input,
    });
  }

  @Delete("areas/:id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Einen Bereich ohne Seiten löschen",
  })
  removeArea(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.delete-area.v1",
      areaId: id,
    });
  }

  @Get("pages")
  @Contract({
    query: wikiPagesFilter,
    response: wikiPageList,
    summary: "Lesbare Seiten auflisten oder durchsuchen",
  })
  pages(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof wikiPagesFilter>,
  ) {
    return this.queries.execute(actor, { name: "wiki.list-pages.v1", filter });
  }

  @Post("pages")
  @Contract({
    body: wikiPageCreateInput,
    response: idParam,
    code: 201,
    summary: "Eine Seite schreiben",
  })
  createPage(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof wikiPageCreateInput>,
  ) {
    return this.commands.execute(actor, { name: "wiki.create-page.v1", input });
  }

  @Get("pages/:id")
  @Contract({
    params: idParam,
    response: wikiPage,
    summary: "Eine Seite lesen",
  })
  page(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "wiki.get-page.v1",
      pageId: id,
    });
  }

  @Patch("pages/:id")
  @Contract({
    params: idParam,
    body: wikiPageUpdateInput,
    response: ok,
    summary: "Eine Seite ändern und als neue Fassung speichern",
  })
  updatePage(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof wikiPageUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.update-page.v1",
      pageId: id,
      input,
    });
  }

  @Delete("pages/:id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Eine Seite mit allen Fassungen endgültig löschen",
  })
  removePage(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.delete-page.v1",
      pageId: id,
    });
  }

  @Get("pages/:id/versions")
  @Contract({
    params: idParam,
    query: wikiVersionsFilter,
    response: wikiVersionList,
    summary: "Fassungen einer Seite auflisten, die neueste zuerst",
  })
  versions(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("query") filter: Input<typeof wikiVersionsFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "wiki.list-versions.v1",
      pageId: id,
      filter,
    });
  }

  @Get("pages/:id/versions/:number")
  @Contract({
    params: wikiVersionParams,
    response: wikiVersionDetail,
    summary: "Eine Fassung mit der vorherigen lesen",
  })
  version(
    @Current() actor: Actor,
    @Input("params") { id, number }: Input<typeof wikiVersionParams>,
  ) {
    return this.queries.execute(actor, {
      name: "wiki.get-version.v1",
      pageId: id,
      number,
    });
  }

  @Post("pages/:id/restore")
  @Contract({
    params: idParam,
    body: wikiRestoreInput,
    response: ok,
    summary: "Eine frühere Fassung als neue Fassung wiederherstellen",
  })
  restore(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof wikiRestoreInput>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.restore-page.v1",
      pageId: id,
      input,
    });
  }

  @Delete("pages/:id/versions")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Alle früheren Fassungen endgültig löschen",
  })
  removeHistory(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "wiki.delete-history.v1",
      pageId: id,
    });
  }
}
