import {
  archivePost,
  createPost,
  deletePost,
  getPost,
  listPostGroups,
  listPosts,
  postImageUses,
  publishPost,
  readsPostWithImage,
  schedulePost,
  updatePost,
  type PostReads,
  type PostTransaction,
} from "@gemeinde/backend/posts";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { ImageUsage } from "@gemeinde/contracts/images";
import type {
  PostsArchiveCommand,
  PostsCreateCommand,
  PostsDeleteCommand,
  PostsGetQuery,
  PostsListFeedQuery,
  PostsPublishCommand,
  PostsScheduleCommand,
  PostsUpdateCommand,
} from "@gemeinde/contracts/posts";
import { systemClock } from "@gemeinde/foundation";
import type { PostDatabase, PostPorts, Reader, Tx } from "./ports";
import { postReads, postRecords } from "./reads";

const ids = (records: readonly { id: string }[]) => records.map(({ id }) => id);

/** Replaces the images that count as part of the text. */
async function setImages(tx: Tx, postId: string, imageIds: readonly string[]) {
  const present = await tx.postImage.findMany({ where: { postId } });
  await tx.postImage.deleteMany({
    where: { postId, imageId: { notIn: [...imageIds] } },
  });
  for (const imageId of imageIds)
    if (!present.some((image) => image.imageId === imageId))
      await tx.postImage.create({ data: { postId, imageId } });
}

/** Replaces the roles that a post is limited to. */
async function setRoles(tx: Tx, postId: string, roleIds: readonly string[]) {
  const present = await tx.postRole.findMany({ where: { postId } });
  await tx.postRole.deleteMany({
    where: { postId, roleId: { notIn: [...roleIds] } },
  });
  for (const roleId of roleIds)
    if (!present.some((role) => role.roleId === roleId))
      await tx.postRole.create({ data: { postId, roleId } });
}

export function store(
  tx: Tx,
  ports: PostPorts,
  reader: Reader,
): PostTransaction {
  const records = postRecords(tx, ports, reader);
  return {
    async loadGroup(id) {
      const group = await records.group(id);
      return group && { ...group, roleIds: ids(group.roles) };
    },
    async loadPost(id) {
      const post = await records.post(id);
      if (!post) return null;
      const { notices } = await tx.post.findUniqueOrThrow({
        where: { id },
        select: { notices: true },
      });
      return {
        ...post,
        notices,
        roleIds: ids(post.roles),
        group: { ...post.group, roleIds: ids(post.group.roles) },
      };
    },
    async imagesOf(groupId, imageIds) {
      return ids(
        await tx.image.findMany({
          where: { groupId, id: { in: imageIds } },
          select: { id: true },
        }),
      );
    },
    async create(groupId, { title, text, roleIds, imageIds }) {
      const { id } = await tx.post.create({
        data: { groupId, title, text, authorId: reader.personId },
        select: { id: true },
      });
      await setRoles(tx, id, roleIds);
      await setImages(tx, id, imageIds);
      return { id };
    },
    async change(id, { content, ...change }) {
      await tx.post.update({
        where: { id },
        data: {
          ...change,
          title: content?.title,
          text: content?.text,
          revision: { increment: 1 },
        },
      });
      if (!content) return;
      await setRoles(tx, id, content.roleIds);
      await setImages(tx, id, content.imageIds);
    },
    release: (id, at) => ports.schedule(id, at),
    announce: (id) => ports.announce(id),
    async remove(id) {
      await tx.postRole.deleteMany({ where: { postId: id } });
      await tx.postImage.deleteMany({ where: { postId: id } });
      await tx.post.delete({ where: { id } });
    },
  };
}

export function createPostUseCases(db: PostDatabase, ports: PostPorts) {
  const writes = (actor: AccountActor) => ({
    ...systemClock,
    inTransaction: <T>(work: (tx: PostTransaction) => Promise<T>) =>
      db.writeOwned(
        "posts",
        actor.personId,
        (tx) => work(store(tx, ports, actor)),
        ports.verify(actor),
      ),
  });
  const read = <T>(
    actor: AccountActor,
    work: (reads: PostReads) => Promise<T>,
  ) => db.readOwned("posts", (tx) => work(postReads(tx, ports, actor)));
  return {
    create: (actor: AccountActor, command: PostsCreateCommand) =>
      createPost(ports.principal(actor), command, writes(actor)),
    update: (actor: AccountActor, command: PostsUpdateCommand) =>
      updatePost(ports.principal(actor), command, writes(actor)),
    publish: (actor: AccountActor, command: PostsPublishCommand) =>
      publishPost(ports.principal(actor), command, writes(actor)),
    schedule: (actor: AccountActor, command: PostsScheduleCommand) =>
      schedulePost(ports.principal(actor), command, writes(actor)),
    archive: (actor: AccountActor, command: PostsArchiveCommand) =>
      archivePost(ports.principal(actor), command, writes(actor)),
    delete: (actor: AccountActor, command: PostsDeleteCommand) =>
      deletePost(ports.principal(actor), command, writes(actor)),
    list: (actor: AccountActor, query: PostsListFeedQuery) =>
      read(actor, (reads) => listPosts(ports.principal(actor), query, reads)),
    get: (actor: AccountActor, query: PostsGetQuery) =>
      read(actor, (reads) => getPost(ports.principal(actor), query, reads)),
    listGroups: (actor: AccountActor) =>
      read(actor, (reads) => listPostGroups(ports.principal(actor), reads)),
  };
}

/** Lets the readers of a post see its images. */
export const createPostImageUsage = (
  db: PostDatabase,
  ports: PostPorts,
): ImageUsage => ({
  readable: (actor, imageId) =>
    db.readOwned("posts", (tx) =>
      readsPostWithImage(
        ports.principal(actor),
        imageId,
        postReads(tx, ports, actor),
      ),
    ),
  uses: (actor, imageId) =>
    db.readOwned("posts", (tx) =>
      postImageUses(
        ports.principal(actor),
        imageId,
        postReads(tx, ports, actor),
      ),
    ),
});
export type PostUseCases = ReturnType<typeof createPostUseCases>;
