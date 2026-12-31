import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  postsArchiveCommand,
  postsCreateCommand,
  postsDeleteCommand,
  postsPublishCommand,
  postsScheduleCommand,
  postsUpdateCommand,
  type PostAction,
  type PostContent,
  type PostsArchiveCommand,
  type PostsCreateCommand,
  type PostsDeleteCommand,
  type PostsPublishCommand,
  type PostsScheduleCommand,
  type PostsUpdateCommand,
} from "@gemeinde/contracts/posts";
import { richTextImages } from "@gemeinde/contracts/rich-text";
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
  publishAt: Date | null;
  /** How often readers were told about the post. */
  notices: number;
  group: TargetGroup;
};
/** The contents with the ids of the images in the text. */
export type CheckedContent = PostContent & { imageIds: string[] };
type PostChange = {
  content?: CheckedContent;
  state?: PostState;
  publishedAt?: Date;
  publishAt?: Date | null;
  notices?: number;
  editedAt?: Date;
};
/** Reads and writes of one transaction. */
export interface PostTransaction {
  loadGroup(id: string): Promise<TargetGroup | null>;
  loadPost(id: string): Promise<StoredPost | null>;
  /** Those of the images that lie in the folder of the group. */
  imagesOf(groupId: string, ids: string[]): Promise<string[]>;
  /** Stores a draft of the actor. */
  create(groupId: string, content: CheckedContent): Promise<{ id: string }>;
  /** Applies the change and raises the revision. */
  change(id: string, change: PostChange): Promise<void>;
  /** Calls `releasePost` at the time. */
  release(id: string, at: Date): Promise<void>;
  /** Calls `announcePost` after the transaction. */
  announce(id: string): Promise<void>;
  /** Deletes the post with its roles for good. */
  remove(id: string): Promise<void>;
}
interface PostWrites extends Clock {
  inTransaction<T>(work: (tx: PostTransaction) => Promise<T>): Promise<T>;
}

const done = { ok: true } as const;

/** The checked contents; every role and image has to belong to the group. */
async function contentFor(
  tx: PostTransaction,
  group: TargetGroup,
  { title, text, roleIds }: PostContent,
): Promise<CheckedContent> {
  const chosen = [...new Set(roleIds)];
  if (!chosen.every((id) => group.roleIds.includes(id)))
    throw UseCaseError.invalid("Diese Rolle gibt es in der Gruppe nicht.");
  const imageIds = richTextImages(text);
  if ((await tx.imagesOf(group.id, imageIds)).length !== imageIds.length)
    throw UseCaseError.invalid(
      "Ein Bild wurde gelöscht oder gehört nicht zu dieser Gruppe. Entferne es aus dem Text.",
    );
  return { title, text, roleIds: chosen, imageIds };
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
    return tx.create(group.id, await contentFor(tx, group, input));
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
    const published = post.state === "PUBLISHED";
    const announced = published && input.notify;
    await tx.change(postId, {
      content: await contentFor(tx, post.group, input),
      ...(published && { editedAt: port.now() }),
      ...(announced && { notices: post.notices + 1 }),
    });
    if (announced) await tx.announce(postId);
    return done;
  });
}

export function schedulePost(
  actor: PostActor,
  command: PostsScheduleCommand,
  port: PostWrites,
) {
  const { postId, input } = parseInput(postsScheduleCommand, command);
  assertWritable(actor);
  const publishAt = input.publishAt ? new Date(input.publishAt) : null;
  return port.inTransaction(async (tx) => {
    const post = await postFor(actor, "schedule", postId, tx);
    assertRevision(post.revision, input.revision);
    if (publishAt && publishAt <= port.now())
      throw UseCaseError.invalid("Der Zeitpunkt liegt in der Vergangenheit.");
    await tx.change(postId, {
      state: publishAt ? "SCHEDULED" : "DRAFT",
      publishAt,
    });
    if (publishAt) await tx.release(postId, publishAt);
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
      publishAt: null,
      ...(!post.publishedAt && { notices: post.notices + 1 }),
    });
    if (!post.publishedAt) await tx.announce(postId);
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
