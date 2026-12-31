import type { Permission } from "@gemeinde/contracts/access";
import {
  isParishGroup,
  type GroupInput,
  type GroupTypeInput,
} from "@gemeinde/contracts/groups";
import type { Principal } from "@gemeinde/foundation";

export type WikiActor = Principal<
  Permission,
  { groupIds?: string[]; campusId?: string | null }
>;
export type WikiGroup = {
  id: string;
  name: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
  /** Whether the actor belongs to the group today. */
  isMember: boolean;
};

/**
 * What the actor may do in an area. Without a group everybody reads it.
 * Decided on every access, so leaving a group ends the access at once.
 */
export function areaRights(actor: WikiActor, group: WikiGroup | null) {
  // Only a global right reaches what has no group.
  if (!group) return { read: true, edit: actor.allows("wiki.edit") };
  const target = { groupIds: [group.id], campusId: group.campusId };
  const parish = isParishGroup(group);
  const edit = parish && actor.allows("wiki.edit", target);
  const read =
    edit ||
    (parish &&
      (actor.allows("wiki.read", target) ||
        (group.isMember && group.state !== "ARCHIVED")));
  return { read, edit };
}
