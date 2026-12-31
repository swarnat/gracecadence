import { z } from "zod";
import { isEmptyRichText, richText } from "./rich-text.js";
import {
  archiveDate,
  boolQuery,
  id,
  instant,
  name,
  revision,
} from "./scalars.js";

const maxPostRoles = 25;

export const postState = z.enum([
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
  "ARCHIVED",
]);
/** What the reader may do with a post in its present state. */
export const postAction = z.enum([
  "edit",
  "schedule",
  "publish",
  "archive",
  "delete",
]);

export const postInput = z.object({
  title: name,
  /** Its images come from the image folder of the group. */
  text: richText.refine(
    (text) => !isEmptyRichText(text),
    "Schreibe einen Text oder füge ein Bild ein.",
  ),
  /** Only members with one of these roles may read it; all without any. */
  roleIds: id.array().max(maxPostRoles),
});
export const postCreateInput = postInput.extend({ groupId: id });
export const postUpdateInput = postInput.extend({
  revision,
  /** Tells the readers of a published post about the change. */
  notify: z.boolean().default(false),
});
export const postScheduleInput = z.object({
  revision,
  /** Null turns a scheduled post back into a draft. */
  publishAt: instant.nullable(),
});
export const postRevision = z.object({ revision });

const named = z.object({ id, name });
export const post = z.object({
  id,
  revision,
  title: name,
  text: richText,
  state: postState,
  publishedAt: archiveDate,
  /** When a scheduled post appears. */
  publishAt: archiveDate,
  /** Last change after the post was published. */
  editedAt: archiveDate,
  /** Null once the person was deleted. */
  author: z.string().nullable(),
  group: named,
  roles: named.array(),
  actions: postAction.array(),
});
export const postsFilter = z.object({
  state: postState.default("PUBLISHED"),
  /** Limits the list to one group. */
  groupId: id.optional(),
  /** Leaves out groups that the reader does not belong to. */
  mine: boolQuery,
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const postPage = z.object({
  posts: post.array(),
  hasMore: z.boolean(),
});
/** A running group that the reader may write posts for. */
export const postGroup = named.extend({
  roles: named.array(),
  canPublish: z.boolean(),
});

/**
 * Writes a draft for a group. Needs `post.edit` for the group. Fails with
 * `invalid` for ended groups, for user groups and for roles that the type of
 * the group does not have, and for images that are not in its image folder. One
 * transaction.
 */
export const postsCreateCommand = z.object({
  name: z.literal("posts.create.v1"),
  input: postCreateInput,
});
/**
 * Changes a draft, a scheduled or a published post. Needs `post.edit` for the
 * group, and `post.publish` as well once members can or will read it. Fails with `not_found` for
 * posts the actor may not see, and with `conflict` for an outdated revision or
 * an archived post. One transaction.
 */
export const postsUpdateCommand = z.object({
  name: z.literal("posts.update.v1"),
  postId: id,
  input: postUpdateInput,
});
/**
 * Lets a draft appear at a later time, moves that time or cancels it. The
 * readers of that moment are told about the post. If the group has ended by
 * then, the post becomes a draft again. Needs `post.publish` for the group.
 * Fails like `posts.update.v1`, and with `invalid` for a time in the past. One
 * transaction.
 */
export const postsScheduleCommand = z.object({
  name: z.literal("posts.schedule.v1"),
  postId: id,
  input: postScheduleInput,
});
/**
 * Shows a draft, a scheduled or an archived post to its readers. The first
 * time, they are told about it. A post keeps the time of its first publication. Needs `post.publish` for the group. Fails like
 * `posts.update.v1`. One transaction.
 */
export const postsPublishCommand = z.object({
  name: z.literal("posts.publish.v1"),
  postId: id,
  input: postRevision,
});
/**
 * Hides a published post from everybody without `post.edit` or `post.publish`
 * for the group. Needs `post.publish`. Fails like `posts.update.v1`. One
 * transaction.
 */
export const postsArchiveCommand = z.object({
  name: z.literal("posts.archive.v1"),
  postId: id,
  input: postRevision,
});
/**
 * Deletes a post for good, also its contents in the audit log. Needs
 * `post.edit` for a draft and `post.publish` for a scheduled or archived post. Published
 * posts fail with `conflict`, they have to be archived first. One transaction.
 */
export const postsDeleteCommand = z.object({
  name: z.literal("posts.delete.v1"),
  postId: id,
});
/**
 * Posts of all groups that the reader may see, latest first. Active members
 * read the published posts of their groups without a right, unless a post is
 * limited to other roles; leaving a group ends that at once. `post.read` shows
 * published posts of other groups. Drafts and archived posts need `post.edit`
 * or `post.publish`. Archived groups appear only when asked for by `groupId`.
 */
export const postsListFeedQuery = z.object({
  name: z.literal("posts.list-feed.v1"),
  filter: postsFilter,
});
/** One post under the rules of the feed; `not_found` without access. */
export const postsGetQuery = z.object({
  name: z.literal("posts.get.v1"),
  postId: id,
});
/** Running groups that the reader may write posts for, by name. */
export const postsListGroupsQuery = z.object({
  name: z.literal("posts.list-groups.v1"),
});

export type Post = z.infer<typeof post>;
export type PostState = z.infer<typeof postState>;
export type PostAction = z.infer<typeof postAction>;
export type PostContent = z.infer<typeof postInput>;
export type PostGroupOption = z.infer<typeof postGroup>;
export type PostPage = z.infer<typeof postPage>;
export type PostsCreateCommand = z.infer<typeof postsCreateCommand>;
export type PostsUpdateCommand = z.infer<typeof postsUpdateCommand>;
export type PostsScheduleCommand = z.infer<typeof postsScheduleCommand>;
export type PostsPublishCommand = z.infer<typeof postsPublishCommand>;
export type PostsArchiveCommand = z.infer<typeof postsArchiveCommand>;
export type PostsDeleteCommand = z.infer<typeof postsDeleteCommand>;
export type PostsListFeedQuery = z.infer<typeof postsListFeedQuery>;
export type PostsGetQuery = z.infer<typeof postsGetQuery>;
