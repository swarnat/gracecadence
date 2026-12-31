import {
  archivePost,
  createPost,
  deletePost,
  getPost,
  listPostGroups,
  listPosts,
  publishPost,
  updatePost,
  type PostReads,
  type PostTransaction,
} from "@gemeinde/backend/posts";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  PostsArchiveCommand,
  PostsCreateCommand,
  PostsDeleteCommand,
  PostsGetQuery,
  PostsListFeedQuery,
  PostsPublishCommand,
  PostsUpdateCommand,
} from "@gemeinde/contracts/posts";
import { systemClock } from "@gemeinde/foundation";
import type { PostDatabase, PostPorts, Tx } from "./ports";
import { postReads, postRecords } from "./reads";

const ids = (records: readonly { id: string }[]) => records.map(({ id }) => id);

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

function store(tx: Tx, ports: PostPorts, actor: AccountActor): PostTransaction {
  const records = postRecords(tx, ports, actor);
  return {
    async loadGroup(id) {
      const group = await records.group(id);
      return group && { ...group, roleIds: ids(group.roles) };
    },
    async loadPost(id) {
      const post = await records.post(id);
      return (
        post && {
          ...post,
          roleIds: ids(post.roles),
          group: { ...post.group, roleIds: ids(post.group.roles) },
        }
      );
    },
    async create(groupId, { title, text, roleIds }) {
      const { id } = await tx.post.create({
        data: { groupId, title, text, authorId: actor.personId },
        select: { id: true },
      });
      await setRoles(tx, id, roleIds);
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
      if (content) await setRoles(tx, id, content.roleIds);
    },
    async remove(id) {
      await tx.postRole.deleteMany({ where: { postId: id } });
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
export type PostUseCases = ReturnType<typeof createPostUseCases>;
