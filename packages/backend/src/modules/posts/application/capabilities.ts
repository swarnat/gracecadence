import {
  postEditorPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import {
  isParishGroup,
  isRunningParishGroup,
  type GroupInput,
  type GroupTypeInput,
} from "@gemeinde/contracts/groups";
import { postAction, type PostAction } from "@gemeinde/contracts/posts";
import type { Principal } from "@gemeinde/foundation";
import {
  fitsState,
  mayDo,
  reachesMember,
  type EditorRights,
  type PostState,
} from "../domain/post-rules.js";

const [editPosts, publishPosts] = postEditorPermissions;
const readPosts = "post.read";

export type PostActor = Principal<
  Permission,
  { groupIds?: string[]; campusId?: string | null }
>;
export type PostGroup = {
  id: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
  /** Roles that the actor holds in the group today; none for others. */
  memberRoleIds: string[];
};
export type GuardedPost = {
  state: PostState;
  roleIds: string[];
  group: PostGroup;
};

const target = ({ id, campusId }: PostGroup) => ({ groupIds: [id], campusId });

export const editorRights = (
  actor: PostActor,
  group: PostGroup,
): EditorRights => ({
  edit: actor.allows(editPosts, target(group)),
  publish: actor.allows(publishPosts, target(group)),
});

/** Decided on every access, so leaving a group ends the access at once. */
export function mayReadPost(actor: PostActor, post: GuardedPost) {
  const { group, state, roleIds } = post;
  if (!isParishGroup(group)) return false;
  const { edit, publish } = editorRights(actor, group);
  if (edit || publish) return true;
  if (state !== "PUBLISHED") return false;
  return (
    actor.allows(readPosts, target(group)) ||
    (group.state !== "ARCHIVED" && reachesMember(roleIds, group.memberRoleIds))
  );
}

/** What the actor may do with the post right now. */
export function postActions(
  actor: PostActor,
  { group, state }: GuardedPost,
): PostAction[] {
  const rights = editorRights(actor, group);
  const running = isRunningParishGroup(group);
  return postAction.options.filter(
    (action) =>
      mayDo(action, rights, state) && fitsState(action, state, running),
  );
}
