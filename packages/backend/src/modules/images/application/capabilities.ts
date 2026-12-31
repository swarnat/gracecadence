import {
  postEditorPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import {
  isParishGroup,
  type GroupInput,
  type GroupTypeInput,
} from "@gemeinde/contracts/groups";
import type { Principal } from "@gemeinde/foundation";

const [editPosts, publishPosts] = postEditorPermissions;

export type ImageActor = Principal<
  Permission,
  { groupIds?: string[]; campusId?: string | null }
>;
export type ImageGroup = {
  id: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
};

/** Whoever writes for a group looks after its images. */
export function imageRights(actor: ImageActor, group: ImageGroup) {
  const target = { groupIds: [group.id], campusId: group.campusId };
  const edit =
    isParishGroup(group) &&
    (actor.allows(editPosts, target) || actor.allows("wiki.edit", target));
  return {
    edit,
    view: edit || (isParishGroup(group) && actor.allows(publishPosts, target)),
  };
}
