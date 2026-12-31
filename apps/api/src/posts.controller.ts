import {
  post,
  postCreateInput,
  postGroup,
  postPage,
  postRevision,
  postScheduleInput,
  postsFilter,
  postUpdateInput,
} from "@gemeinde/contracts/posts";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Delete, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Gruppenbeiträge")
@ApiSession()
@Controller("api/posts")
export class PostsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: postsFilter,
    response: postPage,
    summary: "Lesbare Beiträge auflisten, die neuesten zuerst",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof postsFilter>,
  ) {
    return this.queries.execute(actor, { name: "posts.list-feed.v1", filter });
  }

  @Get("groups")
  @Contract({
    response: postGroup.array(),
    summary: "Gruppen auflisten, für die das Konto Beiträge schreiben darf",
  })
  groups(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "posts.list-groups.v1" });
  }

  @Get(":id")
  @Contract({
    params: idParam,
    response: post,
    summary: "Einen Beitrag lesen",
  })
  get(@Current() actor: Actor, @Input("params") { id }: Input<typeof idParam>) {
    return this.queries.execute(actor, { name: "posts.get.v1", postId: id });
  }

  @Post()
  @Contract({
    body: postCreateInput,
    response: idParam,
    code: 201,
    summary: "Einen Entwurf für eine Gruppe schreiben",
  })
  create(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof postCreateInput>,
  ) {
    return this.commands.execute(actor, { name: "posts.create.v1", input });
  }

  @Patch(":id")
  @Contract({
    params: idParam,
    body: postUpdateInput,
    response: ok,
    summary: "Einen Beitrag ändern",
  })
  update(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof postUpdateInput>,
  ) {
    return this.commands.execute(actor, {
      name: "posts.update.v1",
      postId: id,
      input,
    });
  }

  @Patch(":id/schedule")
  @Contract({
    params: idParam,
    body: postScheduleInput,
    response: ok,
    summary: "Einen Entwurf zu einem späteren Zeitpunkt veröffentlichen",
  })
  schedule(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof postScheduleInput>,
  ) {
    return this.commands.execute(actor, {
      name: "posts.schedule.v1",
      postId: id,
      input,
    });
  }

  @Patch(":id/publish")
  @Contract({
    params: idParam,
    body: postRevision,
    response: ok,
    summary: "Einen Entwurf oder archivierten Beitrag veröffentlichen",
  })
  publish(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof postRevision>,
  ) {
    return this.commands.execute(actor, {
      name: "posts.publish.v1",
      postId: id,
      input,
    });
  }

  @Patch(":id/archive")
  @Contract({
    params: idParam,
    body: postRevision,
    response: ok,
    summary: "Einen veröffentlichten Beitrag archivieren",
  })
  archive(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
    @Input("body") input: Input<typeof postRevision>,
  ) {
    return this.commands.execute(actor, {
      name: "posts.archive.v1",
      postId: id,
      input,
    });
  }

  @Delete(":id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Einen Entwurf oder archivierten Beitrag endgültig löschen",
  })
  remove(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "posts.delete.v1",
      postId: id,
    });
  }
}
