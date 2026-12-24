import {
  atQuery,
  group,
  groupInput,
  groupType,
  groupsFilter,
  groupTypeInput,
  member,
  memberInput,
} from "@gemeinde/contracts/groups";
import { idParam } from "@gemeinde/contracts/scalars";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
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
    response: groupType.array(),
    summary: "Gruppentypen und Rollen",
  })
  types(@Current() actor: Actor) {
    return this.queries.execute(actor, { name: "group-types.list.v1" });
  }

  @Post("group-types")
  @ManageGroupTypes
  @Contract({
    body: groupTypeInput,
    response: groupType,
    code: 201,
    summary: "Gruppentyp anlegen",
  })
  createType(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof groupTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "group-types.create.v1",
      input: data,
    });
  }

  @Patch("group-types/:id")
  @ManageGroupTypes
  @Contract({
    params: idParam,
    body: groupTypeInput,
    response: groupType,
    summary: "Gruppentyp bearbeiten und Rollen ergänzen",
  })
  editType(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof groupTypeInput>,
  ) {
    return this.registry.execute(actor, {
      name: "group-types.update.v1",
      groupTypeId: params.id,
      input: data,
    });
  }

  @Get("groups")
  @Contract({
    query: groupsFilter,
    response: group.array(),
    summary: "Sichtbare Gruppen",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof groupsFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "groups.list-visible.v1",
      ...filter,
    });
  }

  @Post("groups")
  @Contract({
    body: groupInput,
    response: group,
    code: 201,
    summary: "Gruppe anlegen",
  })
  create(
    @Current() actor: Actor,
    @Input("body") data: z.infer<typeof groupInput>,
  ) {
    return this.registry.execute(actor, {
      name: "groups.create.v1",
      input: data,
    });
  }

  @Patch("groups/:id")
  @Contract({
    params: idParam,
    body: groupInput,
    response: group,
    summary: "Gruppe bearbeiten",
  })
  edit(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof groupInput>,
  ) {
    return this.registry.execute(actor, {
      name: "groups.update.v1",
      groupId: params.id,
      input: data,
    });
  }

  @Get("groups/:id/members")
  @Contract({
    params: idParam,
    query: atQuery,
    response: member.array(),
    summary: "Mitglieder zum Stichtag",
  })
  members(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("query") query: z.infer<typeof atQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "memberships.list-at-date.v1",
      groupId: params.id,
      at: query.at,
    });
  }

  @Get("groups/:id/member-history")
  @Contract({
    params: idParam,
    response: member.array(),
    summary: "Verlauf der Mitgliedschaften",
  })
  history(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
  ) {
    return this.queries.execute(actor, {
      name: "memberships.list-history.v1",
      groupId: params.id,
    });
  }

  @Post("groups/:id/members")
  @Contract({
    params: idParam,
    body: memberInput,
    response: member,
    code: 201,
    summary: "Mitgliedschaft mit Gültigkeit ändern",
  })
  save(
    @Current() actor: Actor,
    @Input("params") params: Input<typeof idParam>,
    @Input("body") data: z.infer<typeof memberInput>,
  ) {
    return this.registry.execute(actor, {
      name: "memberships.record-period.v1",
      groupId: params.id,
      input: data,
    });
  }
}
