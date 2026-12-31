import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import type { ImageUse } from "@gemeinde/contracts/images";
import {
  postsGetQuery,
  postsListFeedQuery,
  type Post,
  type PostGroupOption,
  type PostPage,
  type PostsGetQuery,
  type PostsListFeedQuery,
} from "@gemeinde/contracts/posts";
import {
  pageWindow,
  parseInput,
  requireFound,
  slicePage,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  editorRights,
  mayReadPost,
  postActions,
  type PostActor,
  type PostGroup,
} from "./capabilities.js";

const postPageSize = 10;

export type ListedPost = Omit<
  Post,
  "publishedAt" | "editedAt" | "group" | "actions"
> & {
  publishedAt: Date | null;
  editedAt: Date | null;
  group: PostGroup & { name: string };
};
type Selection = Omit<PostsListFeedQuery["filter"], "page" | "mine"> &
  ReturnType<typeof pageWindow> & { mine: boolean };
export interface PostReads {
  loadPost(id: string): Promise<ListedPost | null>;
  /** Posts in reach of the actor, latest first. */
  listPosts(selection: Selection): Promise<ListedPost[]>;
  /** All posts with the image, whoever may read them. */
  postsWithImage(imageId: string): Promise<ListedPost[]>;
  /** Groups in reach of the right to write posts, by name. */
  listGroups(): Promise<
    (PostGroup & { name: string; roles: { id: string; name: string }[] })[]
  >;
}

const guarded = ({ roles, ...post }: ListedPost) => ({
  ...post,
  roleIds: roles.map(({ id }) => id),
});

function postView(actor: PostActor, item: ListedPost): Post {
  const { publishedAt, editedAt, group, ...post } = item;
  return {
    ...post,
    publishedAt: publishedAt?.toISOString() ?? null,
    editedAt: editedAt?.toISOString() ?? null,
    group: { id: group.id, name: group.name },
    actions: postActions(actor, guarded(item)),
  };
}

export async function listPosts(
  actor: PostActor,
  query: PostsListFeedQuery,
  port: Pick<PostReads, "listPosts">,
): Promise<PostPage> {
  const {
    filter: { page, mine, ...filter },
  } = parseInput(postsListFeedQuery, query);
  const { items, hasMore } = slicePage(
    await port.listPosts({
      ...filter,
      mine: mine === "true",
      ...pageWindow((page - 1) * postPageSize, postPageSize),
    }),
    postPageSize,
  );
  return {
    posts: items
      .filter((post) => mayReadPost(actor, guarded(post)))
      .map((post) => postView(actor, post)),
    hasMore,
  };
}

export async function getPost(
  actor: PostActor,
  query: PostsGetQuery,
  port: Pick<PostReads, "loadPost">,
): Promise<Post> {
  const { postId } = parseInput(postsGetQuery, query);
  const post = requireFound(await port.loadPost(postId));
  if (!mayReadPost(actor, guarded(post))) throw UseCaseError.notFound();
  return postView(actor, post);
}

export async function listPostGroups(
  actor: PostActor,
  port: Pick<PostReads, "listGroups">,
): Promise<PostGroupOption[]> {
  const groups = await port.listGroups();
  return groups.flatMap((group) => {
    const { edit, publish } = editorRights(actor, group);
    if (!edit || !isRunningParishGroup(group)) return [];
    const { id, name, roles } = group;
    return { id, name, roles, canPublish: publish };
  });
}

async function readableWithImage(
  actor: PostActor,
  imageId: string,
  port: Pick<PostReads, "postsWithImage">,
) {
  const posts = await port.postsWithImage(imageId);
  return posts.filter((post) => mayReadPost(actor, guarded(post)));
}

/** Whether the actor may see an image because of a post. */
export const readsPostWithImage = async (
  ...args: Parameters<typeof readableWithImage>
) => (await readableWithImage(...args)).length > 0;

/** The posts with an image, for whoever wants to delete it. */
export const postImageUses = async (
  ...[actor, ...rest]: Parameters<typeof readableWithImage>
): Promise<ImageUse[]> =>
  (await readableWithImage(actor, ...rest)).map(
    ({ id, title, state, group }) => ({
      kind: "post",
      id,
      title,
      locked: state === "PUBLISHED" && !editorRights(actor, group).publish,
    }),
  );
