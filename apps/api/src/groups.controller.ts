import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { type Actor } from "./access";
import { Contract, Current, Input, Require, ApiSession } from "./http";

const ManageGroupTypes = Require("group.type.manage");

@ApiTags("Gruppen")
@ApiSession()
@Controller("api")
export class GroupsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}

  @Get("group-types")
  @ManageGroupTypes
  @Contract({
    response: dto.groupType.array(),
    summary: "Gruppentypen und Rollen",
  })
  types(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "group-types.list.v1" });
  }

  @Post("group-types")
  @ManageGroupTypes
  @Contract({
    body: dto.groupTypeInput,
    response: dto.groupType,
    code: 201,
    summary: "Gruppentyp anlegen",
  })
  createType(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.groupTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "group-types.create.v1",
      input: data,
    });
  }

  @Patch("group-types/:id")
  @ManageGroupTypes
  @Contract({
    params: dto.idParam,
    body: dto.groupTypeInput,
    response: dto.groupType,
    summary: "Gruppentyp bearbeiten und Rollen ergänzen",
  })
  editType(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.groupTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "group-types.update.v1",
      groupTypeId: params.id,
      input: data,
    });
  }

  @Get("groups")
  @Contract({ response: dto.group.array(), summary: "Sichtbare Gruppen" })
  list(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "groups.list-visible.v1" });
  }

  @Post("groups")
  @Contract({
    body: dto.groupInput,
    response: dto.group,
    code: 201,
    summary: "Gruppe anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof dto.groupInput>,
  ) {
    return this.registry.execute(actor, {
      name: "groups.create.v1",
      input: data,
    });
  }

  @Patch("groups/:id")
  @Contract({
    params: dto.idParam,
    body: dto.groupInput,
    response: dto.group,
    summary: "Gruppe bearbeiten",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.groupInput>,
  ) {
    return this.registry.execute(actor, {
      name: "groups.update.v1",
      groupId: params.id,
      input: data,
    });
  }

  @Get("groups/:id/members")
  @Contract({
    params: dto.idParam,
    query: dto.atQuery,
    response: dto.member.array(),
    summary: "Mitglieder zum Stichtag",
  })
  members(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("query") query: z.infer<typeof dto.atQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "memberships.list-at-date.v1",
      groupId: params.id,
      at: query.at,
    });
  }

  @Get("groups/:id/member-history")
  @Contract({
    params: dto.idParam,
    response: dto.member.array(),
    summary: "Verlauf der Mitgliedschaften",
  })
  history(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "memberships.list-history.v1",
      groupId: params.id,
    });
  }

  @Post("groups/:id/members")
  @Contract({
    params: dto.idParam,
    body: dto.memberInput,
    response: dto.member,
    code: 201,
    summary: "Mitgliedschaft mit Gültigkeit ändern",
  })
  save(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof dto.idParam>,
    @Input("body") data: z.infer<typeof dto.memberInput>,
  ) {
    return this.registry.execute(actor, {
      name: "memberships.record-period.v1",
      groupId: params.id,
      input: data,
    });
  }
}
