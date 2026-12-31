import type { Permission } from "@gemeinde/contracts/access";
import { paragraphs, type RichText } from "@gemeinde/contracts/rich-text";
import type { WikiPageInput } from "@gemeinde/contracts/wiki";
import { describe, expect, it } from "vitest";
import {
  createArea,
  deleteArea,
  updateArea,
  type AreaTransaction,
  type StoredArea,
} from "./areas.js";
import { areaRights, type WikiActor, type WikiGroup } from "./capabilities.js";
import {
  createPage,
  deleteHistory,
  deletePage,
  restorePage,
  updatePage,
  type NewVersion,
  type PageTransaction,
} from "./pages.js";
import {
  getPage,
  getVersion,
  listAreaGroups,
  listAreas,
  listPageOptions,
  listPages,
  listVersions,
  pageImageUses,
  readsPageWithImage,
  type ListedArea,
  type ListedPage,
  type WikiReads,
} from "./queries.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [groupId, areaId, pageId, categoryId, imageId, unknownId] = [
  1, 2, 3, 4, 5, 6,
].map(uuid) as [string, string, string, string, string, string];
const now = new Date("2027-01-06T12:00:00Z");
const group: WikiGroup = {
  id: groupId,
  name: "Begrüßung",
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
  isMember: false,
};
const member: WikiGroup = { ...group, isMember: true };

/** Holds the permissions for the group, or globally. */
const actor = (
  granted: readonly Permission[],
  { global = false, simulation = false } = {},
): WikiActor => ({
  simulation,
  allows: (permission, target) =>
    granted.includes(permission) &&
    (global || !!target?.groupIds?.includes(groupId)),
});
const nobody = actor([]);
const editor = actor(["wiki.edit"]);
const office = actor(["wiki.edit"], { global: true });
const code = (value: string) =>
  expect.objectContaining({ code: value }) as Error;

const picture = (id: string): RichText => ({
  type: "doc",
  content: [
    {
      type: "image",
      attrs: {
        imageId: id,
        alt: "",
        caption: "",
        width: "medium",
        place: "left",
      },
    },
  ],
});
const content: WikiPageInput = {
  title: "Anleitung",
  categoryId,
  text: paragraphs("Zuerst die Tür öffnen"),
};

/** Keeps the versions of one page in an area of the group. */
function memory(overrides: Partial<StoredArea> = {}) {
  const area: StoredArea = {
    id: areaId,
    revision: 2,
    group,
    categories: [{ id: categoryId }],
    ...overrides,
  };
  const versions: NewVersion[] = [
    { number: 1, title: "Alt", text: paragraphs("Alt"), imageIds: [] },
    { number: 2, title: "Neu", text: picture(imageId), imageIds: [imageId] },
  ];
  const calls: unknown[][] = [];
  const log =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return Promise.resolve();
    };
  const tx: AreaTransaction & PageTransaction = {
    loadGroup: (id) => Promise.resolve(id === groupId ? area.group : null),
    loadArea: (id) => Promise.resolve(id === areaId ? area : null),
    createArea: () => Promise.resolve({ id: areaId }),
    renameArea: log("rename"),
    setCategories: log("categories"),
    hasPages: () => Promise.resolve(versions.length > 0),
    removeArea: log("remove area"),
    loadPage: (id) =>
      Promise.resolve(id === pageId ? { areaId, revision: 2 } : null),
    loadVersion: (_id, number) =>
      Promise.resolve(versions.find((item) => item.number === number) ?? null),
    imagesOf: (_group, ids) =>
      Promise.resolve(ids.filter((id) => id === imageId)),
    createPage(_area, _category, version) {
      versions.push(version);
      return Promise.resolve({ id: pageId });
    },
    addVersion(_page, version, category) {
      versions.push(version);
      calls.push(["category", category]);
      return Promise.resolve();
    },
    removeVersionsBefore: log("remove versions"),
    removePage: log("remove page"),
  };
  return {
    calls,
    versions,
    inTransaction: <T>(work: (store: typeof tx) => Promise<T>) => work(tx),
  };
}

describe("areas", () => {
  it("opens areas of a group to its members and others to everybody", () => {
    expect(areaRights(nobody, null)).toEqual({ read: true, edit: false });
    expect(areaRights(editor, null)).toEqual({ read: true, edit: false });
    expect(areaRights(office, null)).toEqual({ read: true, edit: true });
    expect(areaRights(nobody, group)).toEqual({ read: false, edit: false });
    expect(areaRights(nobody, member)).toEqual({ read: true, edit: false });
    expect(areaRights(actor(["wiki.read"]), group).read).toBe(true);
    expect(areaRights(editor, group)).toEqual({ read: true, edit: true });
    const archived = { ...member, state: "ARCHIVED" as const };
    expect(areaRights(nobody, archived).read).toBe(false);
    const users = { ...member, purpose: "USER" as const };
    expect(areaRights(office, users)).toEqual({ read: false, edit: false });
  });

  it("creates areas only for running groups in reach", async () => {
    const create = (
      who: WikiActor,
      target: string | null,
      port = memory(),
      categories: { id?: string; name: string }[] = [{ name: "Ablauf" }],
    ) =>
      createArea(
        who,
        {
          name: "wiki.create-area.v1",
          input: { name: "Team", groupId: target, categories },
        },
        port,
      );
    const port = memory();
    await expect(create(editor, groupId, port)).resolves.toEqual({
      id: areaId,
    });
    expect(port.calls).toEqual([["categories", areaId, [{ name: "Ablauf" }]]]);
    await expect(create(office, null)).resolves.toEqual({ id: areaId });
    await expect(create(editor, null)).rejects.toThrow(code("forbidden"));
    await expect(create(nobody, groupId)).rejects.toThrow(code("forbidden"));
    await expect(create(editor, unknownId)).rejects.toThrow(code("not_found"));
    const ended = memory({ group: { ...group, state: "ENDED" } });
    await expect(create(editor, groupId, ended)).rejects.toThrow(
      code("invalid"),
    );
    const foreign = [{ id: categoryId, name: "Fremd" }];
    await expect(create(editor, groupId, memory(), foreign)).rejects.toThrow(
      code("invalid"),
    );
    const twice = [{ name: "Ablauf" }, { name: "ablauf" }];
    expect(() => create(editor, groupId, memory(), twice)).toThrow(
      code("invalid"),
    );
  });

  it("changes an area only from its present state", async () => {
    const update = (
      who: WikiActor,
      { revision = 2, category = categoryId, port = memory() } = {},
    ) =>
      updateArea(
        who,
        {
          name: "wiki.update-area.v1",
          areaId,
          input: {
            name: "Team",
            revision,
            categories: [{ id: category, name: "Ablauf" }, { name: "Neu" }],
          },
        },
        port,
      );
    await expect(update(editor)).resolves.toEqual({ ok: true });
    await expect(update(editor, { revision: 1 })).rejects.toThrow(
      code("conflict"),
    );
    await expect(update(editor, { category: unknownId })).rejects.toThrow(
      code("invalid"),
    );
    await expect(update(nobody)).rejects.toThrow(code("not_found"));
    await expect(
      update(nobody, { port: memory({ group: member }) }),
    ).rejects.toThrow(code("forbidden"));
  });

  it("deletes only empty areas", async () => {
    const port = memory();
    const remove = () =>
      deleteArea(editor, { name: "wiki.delete-area.v1", areaId }, port);
    await expect(remove()).rejects.toThrow(code("conflict"));
    port.versions.length = 0;
    await expect(remove()).resolves.toEqual({ ok: true });
    expect(port.calls).toEqual([["remove area", areaId]]);
  });
});

describe("pages", () => {
  const update = (
    input: Partial<WikiPageInput> & { revision?: number } = {},
    port = memory(),
    who = editor,
  ) =>
    updatePage(
      who,
      {
        name: "wiki.update-page.v1",
        pageId,
        input: { ...content, revision: 2, ...input },
      },
      port,
    );
  const restore = (number: number, port = memory(), revision = 2) =>
    restorePage(
      editor,
      { name: "wiki.restore-page.v1", pageId, input: { number, revision } },
      port,
    );

  it("adds a version with every saving", async () => {
    const port = memory();
    await createPage(
      editor,
      { name: "wiki.create-page.v1", input: { ...content, areaId } },
      port,
    );
    expect(port.versions.at(-1)).toMatchObject({ number: 1 });
    await update({ text: picture(imageId) }, port);
    expect(port.versions.at(-1)).toEqual({
      number: 3,
      title: "Anleitung",
      text: picture(imageId),
      imageIds: [imageId],
    });
    expect(port.calls).toEqual([["category", categoryId]]);
  });

  it("refuses outdated, foreign and unreadable contents", async () => {
    await expect(update({ revision: 1 })).rejects.toThrow(code("conflict"));
    await expect(update({ categoryId: unknownId })).rejects.toThrow(
      code("invalid"),
    );
    await expect(update({ text: picture(unknownId) })).rejects.toThrow(
      code("invalid"),
    );
    // Without a group there is no image folder.
    await expect(
      update({ text: picture(imageId) }, memory({ group: null }), office),
    ).rejects.toThrow(code("invalid"));
    await expect(update({}, memory(), nobody)).rejects.toThrow(
      code("not_found"),
    );
    const simulated = actor(["wiki.edit"], { simulation: true });
    expect(() => update({}, memory(), simulated)).toThrow(code("forbidden"));
  });

  it("brings an earlier version back as a new one", async () => {
    const port = memory();
    await expect(restore(1, port)).resolves.toEqual({ ok: true });
    expect(port.versions).toHaveLength(3);
    expect(port.versions.at(-1)).toMatchObject({
      number: 3,
      title: "Alt",
      restoredFrom: 1,
    });
    expect(port.calls).toEqual([["category", undefined]]);
    await expect(restore(2)).rejects.toThrow(code("conflict"));
    await expect(restore(1, memory(), 1)).rejects.toThrow(code("conflict"));
    await expect(restore(9)).rejects.toThrow(code("not_found"));
  });

  it("restores a version whose image is gone", async () => {
    const port = memory();
    port.versions[0] = {
      number: 1,
      title: "Alt",
      text: picture(unknownId),
      imageIds: [unknownId],
    };
    await restore(1, port);
    expect(port.versions.at(-1)?.imageIds).toEqual([]);
  });

  it("deletes the page or only its earlier versions", async () => {
    const port = memory();
    await deleteHistory(
      editor,
      { name: "wiki.delete-history.v1", pageId },
      port,
    );
    await deletePage(editor, { name: "wiki.delete-page.v1", pageId }, port);
    expect(port.calls).toEqual([
      ["remove versions", pageId, 2],
      ["remove page", pageId],
    ]);
    await expect(
      deletePage(nobody, { name: "wiki.delete-page.v1", pageId }, port),
    ).rejects.toThrow(code("not_found"));
  });
});

describe("reading", () => {
  const listed: ListedArea = {
    id: areaId,
    name: "Team",
    revision: 0,
    group,
    categories: [{ id: categoryId, name: "Ablauf" }],
    pages: 1,
  };
  const page: ListedPage = {
    id: pageId,
    title: "Anleitung",
    areaId,
    categoryId,
    editedAt: now,
  };
  const version = {
    number: 2,
    title: "Anleitung",
    createdAt: now,
    author: null,
    restoredFrom: null,
  };
  const reads = (area: Partial<ListedArea> = {}): WikiReads => ({
    listAreas: () => Promise.resolve([{ ...listed, ...area }]),
    listGroups: () => Promise.resolve([group, { ...group, state: "ENDED" }]),
    listPages: (areaIds) => Promise.resolve(areaIds.length ? [page] : []),
    searchPages: (areaIds) =>
      Promise.resolve(areaIds.length ? [{ ...page, excerpt: "Tür" }] : []),
    loadPage: (id) =>
      Promise.resolve(
        id === pageId
          ? { ...page, text: content.text, revision: 2, author: "Anna Amt" }
          : null,
      ),
    pagesWithImage: () => Promise.resolve([page]),
    listVersions: () => Promise.resolve([version]),
    loadVersion: () =>
      Promise.resolve({ ...version, text: content.text, previous: null }),
  });
  const list = (
    who: WikiActor,
    filter: { areaId?: string; search?: string },
    port = reads(),
  ) =>
    listPages(
      who,
      { name: "wiki.list-pages.v1", filter: { page: 1, ...filter } },
      port,
    );

  it("lists and searches only readable areas", async () => {
    expect(await listAreas(nobody, reads())).toEqual([]);
    expect(await listAreas(editor, reads())).toMatchObject([
      { group: { id: groupId, name: "Begrüßung" }, canEdit: true },
    ]);
    expect(await listAreas(nobody, reads({ group: null }))).toMatchObject([
      { group: null, canEdit: false },
    ]);
    expect(await listAreaGroups(editor, reads())).toEqual([
      { id: groupId, name: "Begrüßung" },
    ]);
    expect((await list(nobody, { search: "Tür" })).pages).toEqual([]);
    expect((await list(editor, { search: "Tür" })).pages).toMatchObject([
      { excerpt: "Tür", category: { name: "Ablauf" }, area: { name: "Team" } },
    ]);
    expect((await list(editor, { areaId })).pages).toMatchObject([
      { excerpt: null },
    ]);
    await expect(list(nobody, { areaId })).rejects.toThrow(code("not_found"));
  });

  it("offers a service only pages that its team can read", async () => {
    const options = (target: string, port = reads()) =>
      listPageOptions(
        editor,
        { name: "wiki.list-options.v1", filter: { groupId: target } },
        port,
      );
    const option = [{ id: pageId, name: "Anleitung (Team)" }];
    expect(await options(groupId)).toEqual(option);
    expect(await options(unknownId)).toEqual([]);
    expect(await options(unknownId, reads({ group: null }))).toEqual(option);
  });

  it("shows a page to its readers and the versions to its editors", async () => {
    const get = (who: WikiActor, port = reads()) =>
      getPage(who, { name: "wiki.get-page.v1", pageId }, port);
    const versions = (who: WikiActor, port = reads()) =>
      listVersions(
        who,
        { name: "wiki.list-versions.v1", pageId, filter: { page: 1 } },
        port,
      );
    const forMembers = reads({ group: member });
    expect(await get(nobody, forMembers)).toMatchObject({
      canEdit: false,
      author: "Anna Amt",
      area: { groupId },
      category: { name: "Ablauf" },
    });
    await expect(get(nobody)).rejects.toThrow(code("not_found"));
    await expect(versions(nobody, forMembers)).rejects.toThrow(
      code("forbidden"),
    );
    expect(await versions(editor)).toMatchObject({
      versions: [{ number: 2, createdAt: now.toISOString() }],
      hasMore: false,
    });
    const single = (who: WikiActor) =>
      getVersion(
        who,
        { name: "wiki.get-version.v1", pageId, number: 2 },
        forMembers,
      );
    expect(await single(editor)).toMatchObject({ number: 2, previous: null });
    await expect(single(nobody)).rejects.toThrow(code("forbidden"));
  });

  it("shows images to readers and locks them for people without access", async () => {
    expect(await readsPageWithImage(editor, imageId, reads())).toBe(true);
    expect(await readsPageWithImage(nobody, imageId, reads())).toBe(false);
    expect(await pageImageUses(editor, imageId, reads())).toEqual([
      { kind: "wiki", id: pageId, title: "Anleitung", locked: false },
    ]);
    expect(await pageImageUses(nobody, imageId, reads())).toEqual([
      { kind: "wiki", id: pageId, title: "Wiki-Seite", locked: true },
    ]);
  });
});
