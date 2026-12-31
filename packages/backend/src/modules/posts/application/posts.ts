import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  postsArchiveCommand,
  postsCreateCommand,
  postsDeleteCommand,
  postsPublishCommand,
  postsUpdateCommand,
  type PostAction,
  type PostContent,
  type PostsArchiveCommand,
  type PostsCreateCommand,
  type PostsDeleteCommand,
  type PostsPublishCommand,
  type PostsUpdateCommand,
} from "@gemeinde/contracts/posts";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import { fitsState, mayDo, type PostState } from "../domain/post-rules.js";
import {
  editorRights,
  mayReadPost,
  type GuardedPost,
  type PostActor,
  type PostGroup,
} from "./capabilities.js";

type TargetGroup = PostGroup & {
  /** Roles that members of the group can have. */
  roleIds: string[];
};
export type StoredPost = GuardedPost & {
  id: string;
  revision: number;
  publishedAt: Date | null;
  group: TargetGroup;
};
type PostChange = {
  content?: PostContent;
  state?: PostState;
  publishedAt?: Date;
  editedAt?: Date;
};
/** Reads and writes of one transaction. */
export interface PostTransaction {
  loadGroup(id: string): Promise<TargetGroup | null>;
  loadPost(id: string): Promise<StoredPost | null>;
  /** Stores a draft of the actor. */
  create(groupId: string, content: PostContent): Promise<{ id: string }>;
  /** Applies the change and raises the revision. */
  change(id: string, change: PostChange): Promise<void>;
  /** Deletes the post with its roles for good. */
  remove(id: string): Promise<void>;
}
interface PostWrites extends Clock {
  inTransaction<T>(work: (tx: PostTransaction) => Promise<T>): Promise<T>;
}

const done = { ok: true } as const;

/** The checked contents; every role has to exist in the group. */
function contentFor(
  group: TargetGroup,
  { title, text, roleIds }: PostContent,
): PostContent {
  const chosen = [...new Set(roleIds)];
  if (!chosen.every((id) => group.roleIds.includes(id)))
    throw UseCaseError.invalid("Diese Rolle gibt es in der Gruppe nicht.");
  return { title, text, roleIds: chosen };
}

export function createPost(
  actor: PostActor,
  command: PostsCreateCommand,
  port: PostWrites,
) {
  const { input } = parseInput(postsCreateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroup(input.groupId));
    requireAllowed(editorRights(actor, group).edit);
    if (!isRunningParishGroup(group))
      throw UseCaseError.invalid(
        "Für diese Gruppe lassen sich keine Beiträge schreiben.",
      );
    return tx.create(group.id, contentFor(group, input));
  });
}

/** Loads a post for the action; people without access learn nothing of it. */
async function postFor(
  actor: PostActor,
  action: PostAction,
  id: string,
  tx: PostTransaction,
) {
  const post = requireFound(await tx.loadPost(id));
  if (!mayReadPost(actor, post)) throw UseCaseError.notFound();
  requireAllowed(mayDo(action, editorRights(actor, post.group), post.state));
  if (!fitsState(action, post.state, isRunningParishGroup(post.group)))
    throw UseCaseError.conflict(
      "Der Stand des Beitrags oder der Gruppe lässt das nicht zu.",
    );
  return post;
}

export function updatePost(
  actor: PostActor,
  command: PostsUpdateCommand,
  port: PostWrites,
) {
  const { postId, input } = parseInput(postsUpdateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const post = await postFor(actor, "edit", postId, tx);
    assertRevision(post.revision, input.revision);
    await tx.change(postId, {
      content: contentFor(post.group, input),
      ...(post.state === "PUBLISHED" && { editedAt: port.now() }),
    });
    return done;
  });
}

export function publishPost(
  actor: PostActor,
  command: PostsPublishCommand,
  port: PostWrites,
) {
  const { postId, input } = parseInput(postsPublishCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const post = await postFor(actor, "publish", postId, tx);
    assertRevision(post.revision, input.revision);
    await tx.change(postId, {
      state: "PUBLISHED",
      publishedAt: post.publishedAt ?? port.now(),
    });
    return done;
  });
}

export function archivePost(
  actor: PostActor,
  command: PostsArchiveCommand,
  port: Pick<PostWrites, "inTransaction">,
) {
  const { postId, input } = parseInput(postsArchiveCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const post = await postFor(actor, "archive", postId, tx);
    assertRevision(post.revision, input.revision);
    await tx.change(postId, { state: "ARCHIVED" });
    return done;
  });
}

export function deletePost(
  actor: PostActor,
  command: PostsDeleteCommand,
  port: Pick<PostWrites, "inTransaction">,
) {
  const { postId } = parseInput(postsDeleteCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await postFor(actor, "delete", postId, tx);
    await tx.remove(postId);
    return done;
  });
}
