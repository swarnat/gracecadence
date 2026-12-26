import type { GroupQuery, GroupTypeInput } from "@gemeinde/contracts/groups";
import { requireFound, requirePermission } from "@gemeinde/foundation";
import { groupTarget, type GroupsActor, type GroupState } from "./commands.js";

type Query<Name extends GroupQuery["name"]> = Extract<
  GroupQuery,
  { name: Name }
>;

export function listGroupTypes<Type>(
  _query: Query<"group-types.list.v1">,
  actor: GroupsActor,
  list: () => Promise<Type[]>,
) {
  requirePermission(actor, "group.type.manage");
  return list();
}

export async function listVisibleGroups<
  Group extends GroupState & { type: { purpose: GroupTypeInput["purpose"] } },
>(
  query: Query<"groups.list-visible.v1">,
  actor: GroupsActor,
  list: (id?: string) => Promise<Group[]>,
) {
  const canManageAccess = actor.allows("access.manage");
  return (await list(query.id))
    .filter((group) => group.type.purpose !== "USER" || canManageAccess)
    .map((group) => {
      const canManage = group.type.purpose !== "USER" || canManageAccess;
      const target = groupTarget(group);
      return {
        ...group,
        canEdit: canManage && actor.allows("group.edit", target),
        canManageMembers: canManage && actor.allows("membership.edit", target),
      };
    });
}

export async function listMemberships<Member>(
  query:
    Query<"memberships.list-at-date.v1"> | Query<"memberships.list-history.v1">,
  actor: GroupsActor,
  port: {
    load(id: string): Promise<
      | (Pick<GroupState, "id" | "campusId"> & {
          type: { purpose: GroupTypeInput["purpose"] };
        })
      | null
    >;
    list(
      id: string,
      options: { at?: string; history: boolean },
    ): Promise<Member[]>;
  },
) {
  const group = requireFound(await port.load(query.groupId));
  requirePermission(actor, "group.read", groupTarget(group));
  if (group.type.purpose === "USER") requirePermission(actor, "access.manage");
  return query.name === "memberships.list-history.v1"
    ? port.list(group.id, { history: true })
    : port.list(group.id, { at: query.at, history: false });
}
