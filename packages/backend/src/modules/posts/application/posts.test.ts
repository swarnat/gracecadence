import type { Permission } from "@gemeinde/contracts/access";
import type { PostContent } from "@gemeinde/contracts/posts";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import type { PostState } from "../domain/post-rules.js";
import type { PostActor } from "./capabilities.js";
import {
  getPost,
  listPostGroups,
  listPosts,
  type ListedPost,
} from "./post-queries.js";
import {
  archivePost,
  createPost,
  deletePost,
  publishPost,
  schedulePost,
  updatePost,
  type PostTransaction,
  type StoredPost,
} from "./posts.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const now = new Date("2027-01-06T12:00:00Z");
const [postId, groupId, leaderRole, memberRole, foreignRole] = [
  1, 2, 3, 4, 5,
].map(uuid) as [string, string, string, string, string];
const group: StoredPost["group"] = {
  id: groupId,
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
  memberRoleIds: [],
  roleIds: [leaderRole, memberRole],
};
const content: PostContent = {
  title: "Probe",
  text: paragraphs("Am Freitag"),
  roleIds: [],
};

/** Holds the permissions for the group in `within` or globally. */
const actor = (
  granted: readonly Permission[],
  {
    within,
    simulation = false,
  }: { within?: string; simulation?: boolean } = {},
): PostActor => ({
  simulation,
  allows: (permission, target) =>
    granted.includes(permission) &&
    (!within || !!target?.groupIds?.includes(within)),
});
const nobody = actor([]);
const writer = actor(["post.edit"], { within: groupId });
const editor = actor(["post.edit", "post.publish"], { within: groupId });

const ownImage = uuid(7);
const withImage = (imageId: string): PostContent => ({
  ...content,
  text: {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: {
          imageId,
          alt: "",
          caption: "",
          width: "medium",
          place: "left",
        },
      },
    ],
  },
});

function memory(overrides: Partial<StoredPost> = {}) {
  const post: StoredPost = {
    id: postId,
    revision: 2,
    state: "DRAFT",
    publishedAt: null,
    publishAt: null,
    notices: 0,
    roleIds: [],
    group,
    ...overrides,
  };
  const calls: unknown[] = [];
  const log = (...call: unknown[]) => {
    calls.push(call);
    return Promise.resolve();
  };
  const tx: PostTransaction = {
    imagesOf: (_, ids) => Promise.resolve(ids.filter((id) => id === ownImage)),
    loadGroup: (id) => Promise.resolve(id === groupId ? post.group : null),
    loadPost: (id) => Promise.resolve(id === postId ? post : null),
    create: async (id, input) => {
      await log("create", id, input);
      return { id: postId };
    },
    change: (id, change) => log("change", id, change),
    remove: (id) => log("remove", id),
    release: (id, at) => log("release", id, at),
    announce: (id) => log("announce", id),
  };
  return {
    calls,
    now: () => now,
    inTransaction: <T>(work: (port: PostTransaction) => Promise<T>) => work(tx),
  };
}
type Port = ReturnType<typeof memory>;
const create = (who: PostActor, port: Port, roleIds: string[] = []) =>
  createPost(
    who,
    { name: "posts.create.v1", input: { ...content, roleIds, groupId } },
    port,
  );
const update = (
  who: PostActor,
  port: Port,
  revision = 2,
  { notify = false, ...input }: PostContent & { notify?: boolean } = content,
) =>
  updatePost(
    who,
    { name: "posts.update.v1", postId, input: { ...input, notify, revision } },
    port,
  );
const schedule = (who: PostActor, port: Port, publishAt: string | null) =>
  schedulePost(
    who,
    { name: "posts.schedule.v1", postId, input: { revision: 2, publishAt } },
    port,
  );
const publish = (who: PostActor, port: Port, revision = 2) =>
  publishPost(
    who,
    { name: "posts.publish.v1", postId, input: { revision } },
    port,
  );
const archive = (who: PostActor, port: Port, revision = 2) =>
  archivePost(
    who,
    { name: "posts.archive.v1", postId, input: { revision } },
    port,
  );
const remove = (who: PostActor, port: Port) =>
  deletePost(who, { name: "posts.delete.v1", postId }, port);

describe("writing posts", () => {
  it("creates a draft with each role once", async () => {
    const port = memory();
    await create(writer, port, [leaderRole, leaderRole]);
    expect(port.calls).toEqual([
      ["create", groupId, { ...content, roleIds: [leaderRole], imageIds: [] }],
    ]);
  });

  it("rejects foreign roles, ended groups and user groups", async () => {
    const invalid = { code: "invalid" };
    await expect(create(writer, memory(), [foreignRole])).rejects.toMatchObject(
      invalid,
    );
    for (const other of [
      { ...group, state: "ENDED" as const },
      { ...group, purpose: "USER" as const },
    ])
      await expect(
        create(writer, memory({ group: other })),
      ).rejects.toMatchObject(invalid);
  });

  it("needs the right for this very group and no simulation", async () => {
    for (const who of [
      nobody,
      actor(["post.publish"]),
      actor(["post.edit"], { within: uuid(9) }),
    ])
      await expect(create(who, memory())).rejects.toMatchObject({
        code: "forbidden",
      });
    const simulated = actor(["post.edit", "post.publish"], {
      simulation: true,
    });
    for (const write of [create, update, publish, archive, remove])
      expect(() => write(simulated, memory())).toThrow(
        expect.objectContaining({ code: "forbidden" }),
      );
  });

  it("publishes only with the right to publish", async () => {
    await expect(publish(writer, memory())).rejects.toMatchObject({
      code: "forbidden",
    });
    const port = memory();
    await publish(editor, port);
    expect(port.calls).toEqual([
      [
        "change",
        postId,
        { state: "PUBLISHED", publishedAt: now, publishAt: null, notices: 1 },
      ],
      ["announce", postId],
    ]);
  });

  it("keeps the first publication when an archived post returns", async () => {
    const publishedAt = new Date("2026-12-24T12:00:00Z");
    const port = memory({ state: "ARCHIVED", publishedAt });
    await publish(editor, port);
    expect(port.calls).toEqual([
      ["change", postId, { state: "PUBLISHED", publishedAt, publishAt: null }],
    ]);
  });

  it("schedules only for the future and back into a draft", async () => {
    const later = "2030-01-07T12:00:00.000Z";
    await expect(schedule(writer, memory(), later)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      schedule(editor, memory(), now.toISOString()),
    ).rejects.toMatchObject({ code: "invalid" });
    const port = memory();
    await schedule(editor, port, later);
    const publishAt = new Date(later);
    expect(port.calls).toEqual([
      ["change", postId, { state: "SCHEDULED", publishAt }],
      ["release", postId, publishAt],
    ]);
    const scheduled = memory({ state: "SCHEDULED", publishAt });
    // It will appear by itself, so changing it needs the right to publish.
    await expect(update(writer, scheduled)).rejects.toMatchObject({
      code: "forbidden",
    });
    await schedule(editor, scheduled, null);
    expect(scheduled.calls).toEqual([
      ["change", postId, { state: "DRAFT", publishAt: null }],
    ]);
  });

  it("tells readers of a change only when asked to", async () => {
    const port = memory({ state: "PUBLISHED", publishedAt: now, notices: 1 });
    await update(editor, port, 2, { ...content, notify: true });
    expect(port.calls).toMatchObject([
      ["change", postId, { notices: 2 }],
      ["announce", postId],
    ]);
    const draft = memory();
    await update(editor, draft, 2, { ...content, notify: true });
    expect(draft.calls).toHaveLength(1);
  });

  it("lets nobody change published posts without the right to publish", async () => {
    const published = { state: "PUBLISHED" as const };
    await expect(update(writer, memory(published))).rejects.toMatchObject({
      code: "forbidden",
    });
    const port = memory(published);
    await update(editor, port);
    expect(port.calls).toEqual([
      [
        "change",
        postId,
        { content: { ...content, imageIds: [] }, editedAt: now },
      ],
    ]);
    const draft = memory();
    await update(writer, draft);
    expect(draft.calls).toEqual([
      ["change", postId, { content: { ...content, imageIds: [] } }],
    ]);
  });

  it("accepts only images from the folder of the group", async () => {
    const change = (imageId: string) =>
      update(editor, memory(), 2, withImage(imageId));
    await expect(change(ownImage)).resolves.toBeDefined();
    await expect(change(uuid(8))).rejects.toThrow(/Bild/u);
  });

  it("rejects outdated revisions and unsuitable states", async () => {
    const conflict = { code: "conflict" };
    await expect(update(editor, memory(), 1)).rejects.toMatchObject(conflict);
    await expect(publish(editor, memory(), 1)).rejects.toMatchObject(conflict);
    const archived = { state: "ARCHIVED" as const };
    await expect(update(editor, memory(archived))).rejects.toMatchObject(
      conflict,
    );
    await expect(archive(editor, memory())).rejects.toMatchObject(conflict);
    const ended = memory({ group: { ...group, state: "ENDED" } });
    await expect(publish(editor, ended)).rejects.toMatchObject(conflict);
  });

  it("deletes drafts and archived posts, but no published ones", async () => {
    const draft = memory();
    await remove(writer, draft);
    expect(draft.calls).toEqual([["remove", postId]]);
    await expect(
      remove(writer, memory({ state: "ARCHIVED" })),
    ).rejects.toMatchObject({ code: "forbidden" });
    const archived = memory({ state: "ARCHIVED" });
    await remove(editor, archived);
    expect(archived.calls).toHaveLength(1);
    await expect(
      remove(editor, memory({ state: "PUBLISHED" })),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("hides posts from people without access", async () => {
    await expect(archive(nobody, memory())).rejects.toMatchObject({
      code: "not_found",
    });
    // A member sees the post, but may not archive it.
    const known = memory({
      state: "PUBLISHED",
      group: { ...group, memberRoleIds: [memberRole] },
    });
    await expect(archive(nobody, known)).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

describe("reading posts", () => {
  type Case = {
    state?: PostState;
    onlyFor?: string[];
    memberRoleIds?: string[];
    groupState?: "ACTIVE" | "ARCHIVED";
    purpose?: "TEAM" | "USER";
  };
  const listed = ({
    state = "PUBLISHED",
    onlyFor = [],
    memberRoleIds = [],
    groupState = "ACTIVE",
    purpose = "TEAM",
  }: Case = {}): ListedPost => ({
    id: postId,
    revision: 0,
    title: "Probe",
    text: paragraphs("Text"),
    state,
    publishedAt: state === "DRAFT" ? null : now,
    publishAt: null,
    editedAt: null,
    author: null,
    roles: onlyFor.map((id) => ({ id, name: id })),
    group: {
      ...group,
      name: "Musik",
      state: groupState,
      purpose,
      memberRoleIds,
    },
  });
  const read = async (who: PostActor, item: Case) => {
    const post = listed(item);
    const { posts } = await listPosts(
      who,
      {
        name: "posts.list-feed.v1",
        filter: { state: post.state, page: 1 },
      },
      { listPosts: () => Promise.resolve([post]) },
    );
    const single = await getPost(
      who,
      { name: "posts.get.v1", postId },
      { loadPost: () => Promise.resolve(post) },
    ).catch((error: unknown) => {
      expect(error).toMatchObject({ code: "not_found" });
    });
    // The list and the single post follow the same rule.
    expect(posts).toEqual(single ? [single] : []);
    return single?.actions;
  };

  it("shows published posts to members with a matching role", async () => {
    const member = { memberRoleIds: [memberRole] };
    expect(await read(nobody, member)).toEqual([]);
    expect(await read(nobody, {})).toBeUndefined();
    expect(
      await read(nobody, { ...member, onlyFor: [leaderRole] }),
    ).toBeUndefined();
    expect(
      await read(nobody, { ...member, onlyFor: [leaderRole, memberRole] }),
    ).toEqual([]);
    expect(await read(nobody, { ...member, state: "DRAFT" })).toBeUndefined();
    expect(
      await read(nobody, { ...member, state: "ARCHIVED" }),
    ).toBeUndefined();
    expect(
      await read(nobody, { ...member, groupState: "ARCHIVED" }),
    ).toBeUndefined();
    expect(await read(nobody, { ...member, purpose: "USER" })).toBeUndefined();
  });

  it("shows published posts of others with the right to read", async () => {
    const reader = actor(["post.read"], { within: groupId });
    expect(await read(reader, { onlyFor: [leaderRole] })).toEqual([]);
    expect(await read(reader, { state: "DRAFT" })).toBeUndefined();
    expect(
      await read(actor(["post.read"], { within: uuid(9) }), {}),
    ).toBeUndefined();
  });

  it("offers the actions that fit the rights and the state", async () => {
    expect(await read(writer, { state: "DRAFT" })).toEqual(["edit", "delete"]);
    expect(await read(writer, {})).toEqual([]);
    expect(await read(editor, { state: "DRAFT" })).toEqual([
      "edit",
      "schedule",
      "publish",
      "delete",
    ]);
    expect(await read(editor, {})).toEqual(["edit", "archive"]);
    expect(await read(editor, { state: "ARCHIVED" })).toEqual([
      "publish",
      "delete",
    ]);
    expect(await read(editor, { groupState: "ARCHIVED" })).toEqual(["archive"]);
  });

  it("lists running groups for writing and whether publishing is allowed", async () => {
    const option = { ...group, name: "Musik", roles: [] };
    const port = {
      listGroups: () =>
        Promise.resolve([option, { ...option, state: "ENDED" as const }]),
    };
    const shown = { id: groupId, name: "Musik", roles: [] };
    expect(await listPostGroups(writer, port)).toEqual([
      { ...shown, canPublish: false },
    ]);
    expect(await listPostGroups(editor, port)).toEqual([
      { ...shown, canPublish: true },
    ]);
    expect(await listPostGroups(nobody, port)).toEqual([]);
  });
});
