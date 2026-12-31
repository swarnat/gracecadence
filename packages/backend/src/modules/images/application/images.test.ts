import type { Permission } from "@gemeinde/contracts/access";
import { imageFileLimit, type ImageUse } from "@gemeinde/contracts/images";
import { describe, expect, it, vi } from "vitest";
import type { ImageActor, ImageGroup } from "./capabilities.js";
import { listImages, readImageFile } from "./image-queries.js";
import {
  createImageFolder,
  deleteImage,
  deleteImageFolder,
  removeOrphanedFiles,
  renameImageFolder,
  updateImage,
  uploadImage,
  type ImageTransaction,
} from "./images.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [groupId, imageId, folderId, foreignFolderId, newId] = [
  1, 2, 3, 4, 5,
].map(uuid) as [string, string, string, string, string];
const group: ImageGroup = {
  id: groupId,
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
};
const actor = (granted: Permission[], simulation = false): ImageActor => ({
  simulation,
  allows: (permission, target) =>
    granted.includes(permission) && !!target?.groupIds?.includes(groupId),
});
const editor = actor(["post.edit"]);
const publisher = actor(["post.publish"]);
const nobody = actor(["post.read"]);
const code = (value: string) =>
  expect.objectContaining({ code: value }) as Error;
const copies = {
  small: new Uint8Array([1]),
  large: new Uint8Array([2]),
  width: 20,
  height: 10,
};

function memory({
  target = group,
  images = 0,
  storing = () => Promise.resolve(),
}: {
  target?: ImageGroup;
  images?: number;
  storing?: () => Promise<void>;
} = {}) {
  const calls: unknown[] = [];
  const log = (...call: unknown[]) => {
    calls.push(call);
    return Promise.resolve();
  };
  const loadGroup = (id: string) =>
    Promise.resolve(id === groupId ? target : null);
  const loadImage = (id: string) =>
    Promise.resolve(id === imageId ? { id, group: target } : null);
  const tx: ImageTransaction = {
    loadGroup,
    loadImage,
    loadFolder(id) {
      if (id === folderId)
        return Promise.resolve({ id, name: "Konzert", group: target });
      if (id === foreignFolderId)
        return Promise.resolve({
          id,
          name: "Fremd",
          group: { ...target, id: uuid(9) },
        });
      return Promise.resolve(null);
    },
    countImages: () => Promise.resolve(images),
    folderHoldsImages: () => Promise.resolve(images > 0),
    folderNamed: (_, name) =>
      Promise.resolve(name === "Konzert" ? { id: folderId } : null),
    createImage: (image) => log("create", image).then(storing),
    updateImage: (id, change) => log("update", id, change),
    removeImage: (id) => log("remove", id),
    async createFolder(id, name) {
      await log("create folder", id, name);
      return { id: folderId };
    },
    renameFolder: (id, name) => log("rename folder", id, name),
    removeFolder: (id) => log("remove folder", id),
  };
  return {
    calls,
    loadGroup,
    loadImage,
    newId: () => newId,
    reduce: vi.fn((content: Uint8Array) =>
      Promise.resolve(content.length ? copies : null),
    ),
    files: {
      write: (id: string) => log("write files", id),
      remove: (id: string) => log("remove files", id),
    },
    uses: (): Promise<ImageUse[]> => Promise.resolve([]),
    leftBehind: vi.fn(),
    inTransaction: <T>(work: (port: ImageTransaction) => Promise<T>) =>
      work(tx),
  };
}
const upload = (
  who: ImageActor,
  port: ReturnType<typeof memory>,
  { fileName = "Probe.jpg", folder = "", size = 1 } = {},
) =>
  uploadImage(
    who,
    {
      name: "images.upload.v1",
      fileName,
      input: { groupId, folderId: folder || undefined },
      content: new Uint8Array(size),
    },
    port,
  );
const update = (who: ImageActor, target: string | null, port = memory()) =>
  updateImage(
    who,
    {
      name: "images.update.v1",
      imageId,
      input: { name: "Chor", folderId: target },
    },
    port,
  );
const remove = (who: ImageActor, port = memory()) =>
  deleteImage(who, { name: "images.delete.v1", imageId }, port);

describe("uploading images", () => {
  it("writes the files before the image becomes known", async () => {
    const port = memory();
    await expect(upload(editor, port, { folder: folderId })).resolves.toEqual({
      id: newId,
    });
    expect(port.calls).toEqual([
      ["write files", newId],
      [
        "create",
        { id: newId, groupId, folderId, name: "Probe", width: 20, height: 10 },
      ],
    ]);
  });

  it("falls back to a general name", async () => {
    const port = memory();
    await upload(editor, port, { fileName: ".jpg" });
    expect(port.calls[1]).toMatchObject(["create", { name: "Bild" }]);
  });

  it("leaves no files behind when storing fails", async () => {
    const port = memory({ storing: () => Promise.reject(new Error("down")) });
    await expect(upload(editor, port)).rejects.toThrow("down");
    expect(port.calls.at(-1)).toEqual(["remove files", newId]);
  });

  it("checks the rights before it reads the file", async () => {
    for (const [who, failure] of [
      [nobody, "not_found"],
      [publisher, "forbidden"],
      [actor(["post.edit"], true), "forbidden"],
    ] as const) {
      const port = memory();
      await expect(upload(who, port)).rejects.toThrow(code(failure));
      expect(port.reduce).not.toHaveBeenCalled();
    }
  });

  it("refuses ended and user groups, full folders and foreign folders", async () => {
    const ended = memory({ target: { ...group, state: "ENDED" } });
    await expect(upload(editor, ended)).rejects.toThrow(code("invalid"));
    const users = memory({ target: { ...group, purpose: "USER" } });
    await expect(upload(editor, users)).rejects.toThrow(code("not_found"));
    const full = memory({ images: 2000 });
    await expect(upload(editor, full)).rejects.toThrow(code("invalid"));
    await expect(
      upload(editor, memory(), { folder: foreignFolderId }),
    ).rejects.toThrow(code("not_found"));
  });

  it("refuses unreadable and oversized files", async () => {
    await expect(upload(editor, memory(), { size: 0 })).rejects.toThrow(
      code("invalid"),
    );
    await expect(
      upload(editor, memory(), { size: imageFileLimit + 1 }),
    ).rejects.toThrow(code("too_large"));
  });
});

describe("looking after images", () => {
  it("renames and moves within the group only", async () => {
    const port = memory();
    await update(editor, folderId, port);
    expect(port.calls).toEqual([
      ["update", imageId, { name: "Chor", folderId }],
    ]);
    await expect(update(editor, foreignFolderId)).rejects.toThrow(
      code("not_found"),
    );
    await expect(update(publisher, null)).rejects.toThrow(code("forbidden"));
    await expect(update(nobody, null)).rejects.toThrow(code("not_found"));
  });

  it("deletes the files after the image and reports what stays", async () => {
    const port = memory();
    await remove(editor, port);
    expect(port.calls).toEqual([
      ["remove", imageId],
      ["remove files", imageId],
    ]);
    const cause = new Error("disk");
    const broken = {
      ...memory(),
      files: { remove: () => Promise.reject(cause) },
    };
    await expect(
      deleteImage(editor, { name: "images.delete.v1", imageId }, broken),
    ).resolves.toEqual({ ok: true });
    expect(broken.leftBehind).toHaveBeenCalledWith(imageId, cause);
    await expect(remove(nobody)).rejects.toThrow(code("not_found"));
  });

  it("keeps images of published texts that the actor may not change", async () => {
    const use = (locked: boolean) => ({
      ...memory(),
      uses: (): Promise<ImageUse[]> =>
        Promise.resolve([{ kind: "post", id: newId, title: "Probe", locked }]),
    });
    await expect(remove(editor, use(true))).rejects.toThrow(code("conflict"));
    await expect(remove(editor, use(false))).resolves.toEqual({ ok: true });

    // Somebody publishes the text just before the transaction starts.
    let published = false;
    const { inTransaction, ...port } = memory();
    const late = {
      ...port,
      uses: () => use(published).uses(),
      inTransaction: ((work) => {
        published = true;
        return inTransaction(work);
      }) as typeof inTransaction,
    };
    await expect(remove(editor, late)).rejects.toThrow(code("conflict"));
  });

  it("removes only files without an image", async () => {
    const removed: string[] = [];
    const now = new Date("2027-01-06T12:00:00Z");
    const writtenBefore = vi.fn(() => Promise.resolve([imageId, newId]));
    await removeOrphanedFiles({
      now: () => now,
      files: {
        writtenBefore,
        remove(id) {
          removed.push(id);
          return Promise.resolve();
        },
      },
      known: () => Promise.resolve([imageId]),
    });
    expect(removed).toEqual([newId]);
    expect(writtenBefore).toHaveBeenCalledWith(
      new Date("2027-01-05T12:00:00Z"),
    );
  });
});

describe("folders", () => {
  const create = (name: string, who = editor, port = memory()) =>
    createImageFolder(
      who,
      { name: "image-folders.create.v1", input: { groupId, name } },
      port,
    );
  const rename = (name: string) =>
    renameImageFolder(
      editor,
      { name: "image-folders.rename.v1", folderId, input: { name } },
      memory(),
    );
  const removeFolder = (port: ReturnType<typeof memory>) =>
    deleteImageFolder(
      editor,
      { name: "image-folders.delete.v1", folderId },
      port,
    );

  it("keeps names unique within the group", async () => {
    await expect(create("Freizeit")).resolves.toEqual({ id: folderId });
    await expect(create("Konzert")).rejects.toThrow(code("conflict"));
    await expect(create("Freizeit", publisher)).rejects.toThrow(
      code("forbidden"),
    );
    await expect(rename("Konzert")).resolves.toEqual({ ok: true });
  });

  it("deletes only empty folders", async () => {
    await expect(removeFolder(memory())).resolves.toEqual({ ok: true });
    await expect(removeFolder(memory({ images: 1 }))).rejects.toThrow(
      code("conflict"),
    );
  });
});

describe("reading images", () => {
  const file = vi.fn(() => Promise.resolve(new Uint8Array([7])));
  const read = (who: ImageActor, known = false, reads = false) =>
    readImageFile(
      who,
      { name: "images.read-file.v1", imageId, size: "small", known },
      { ...memory(), file, inReadableText: () => Promise.resolve(reads) },
    );

  it("checks the access even if the reader has the file", async () => {
    await expect(read(publisher)).resolves.toEqual({
      content: new Uint8Array([7]),
    });
    file.mockClear();
    await expect(read(editor, true)).resolves.toEqual({ content: null });
    await expect(read(nobody, true)).rejects.toThrow(code("not_found"));
    await expect(read(nobody, true, true)).resolves.toEqual({ content: null });
    expect(file).not.toHaveBeenCalled();
  });

  it("offers no changes in a simulation", async () => {
    const list = (who: ImageActor) =>
      listImages(
        who,
        { name: "images.list.v1", filter: { groupId, page: 1 } },
        {
          ...memory(),
          listFolders: () => Promise.resolve([]),
          listImages: () => Promise.resolve([]),
        },
      );
    await expect(list(editor)).resolves.toMatchObject({ canEdit: true });
    await expect(list(actor(["post.edit"], true))).resolves.toMatchObject({
      canEdit: false,
    });
    await expect(list(nobody)).rejects.toThrow(code("not_found"));
  });
});
