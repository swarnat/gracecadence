import { randomUUID } from "node:crypto";
import {
  createImageFolder,
  deleteImage,
  deleteImageFolder,
  listImageGroups,
  listImages,
  listImageUses,
  readImageFile,
  removeOrphanedFiles,
  renameImageFolder,
  updateImage,
  uploadImage,
  type ImageReads,
  type ImageTransaction,
} from "@gemeinde/backend/images";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  ImageFoldersCreateCommand,
  ImageFoldersDeleteCommand,
  ImageFoldersRenameCommand,
  ImagesDeleteCommand,
  ImagesListQuery,
  ImagesListUsesQuery,
  ImagesReadFileQuery,
  ImagesUpdateCommand,
  ImagesUploadCommand,
} from "@gemeinde/contracts/images";
import { systemClock } from "@gemeinde/foundation";
import { Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ImageFileStore } from "./files";
import type { ImageDatabase, ImagePorts, Tx } from "./ports";
import { createReducer } from "./reduce";

const idOnly = { id: true } as const;
const groupSelect = {
  id: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true } },
} satisfies Prisma.GroupSelect;

const groupRow = ({
  type: { purpose },
  ...group
}: Prisma.GroupGetPayload<{ select: typeof groupSelect }>) => ({
  ...group,
  purpose,
});

function records(tx: Tx) {
  return {
    async loadGroup(id: string) {
      const group = await tx.group.findUnique({
        where: { id },
        select: groupSelect,
      });
      return group && groupRow(group);
    },
    async loadImage(id: string) {
      const image = await tx.image.findUnique({
        where: { id },
        select: { id: true, group: { select: groupSelect } },
      });
      return image && { id: image.id, group: groupRow(image.group) };
    },
  };
}

function reads(tx: Tx): ImageReads {
  return {
    ...records(tx),
    async listGroups() {
      const groups = await tx.group.findMany({
        select: { ...groupSelect, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      const used = await tx.image.findMany({
        distinct: ["groupId"],
        select: { groupId: true },
      });
      const withImages = new Set(used.map(({ groupId }) => groupId));
      return groups.map(({ type: { purpose }, ...group }) => ({
        ...group,
        purpose,
        hasImages: withImages.has(group.id),
      }));
    },
    async listFolders(groupId) {
      const folders = await tx.imageFolder.findMany({
        where: { groupId },
        select: { id: true, name: true, _count: { select: { images: true } } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return folders.map(({ _count, ...folder }) => ({
        ...folder,
        images: _count.images,
      }));
    },
    listImages: ({ groupId, folderId, offset, limit }) =>
      tx.image.findMany({
        where: { groupId, folderId },
        omit: { groupId: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: offset,
        take: limit,
      }),
  };
}

function store(tx: Tx): ImageTransaction {
  return {
    ...records(tx),
    async loadFolder(id) {
      const folder = await tx.imageFolder.findUnique({
        where: { id },
        select: { id: true, name: true, group: { select: groupSelect } },
      });
      return folder && { ...folder, group: groupRow(folder.group) };
    },
    countImages: (groupId) => tx.image.count({ where: { groupId } }),
    async folderHoldsImages(folderId) {
      return !!(await tx.image.findFirst({
        where: { folderId },
        select: idOnly,
      }));
    },
    folderNamed: (groupId, name) =>
      tx.imageFolder.findUnique({
        where: { groupId_name: { groupId, name } },
        select: idOnly,
      }),
    async createImage(data) {
      await tx.image.create({ data });
    },
    async updateImage(id, data) {
      await tx.image.update({ where: { id }, data });
    },
    async removeImage(id) {
      await tx.image.delete({ where: { id } });
    },
    createFolder: (groupId, name) =>
      tx.imageFolder.create({ data: { groupId, name }, select: idOnly }),
    async renameFolder(id, name) {
      await tx.imageFolder.update({ where: { id }, data: { name } });
    },
    async removeFolder(id) {
      await tx.imageFolder.delete({ where: { id } });
    },
  };
}

export function createImageUseCases(db: ImageDatabase, ports: ImagePorts) {
  const { files } = ports;
  const logger = new Logger("Images");
  const reduce = createReducer();
  const writes = (actor: AccountActor) => ({
    inTransaction: <T>(work: (tx: ImageTransaction) => Promise<T>) =>
      db.writeOwned(
        "images",
        actor.personId,
        (tx) => work(store(tx)),
        ports.verify(actor),
      ),
  });
  const read = <T>(work: (reads: ImageReads) => Promise<T>) =>
    db.readOwned("images", (tx) => work(reads(tx)));
  return {
    upload: (actor: AccountActor, command: ImagesUploadCommand) =>
      uploadImage(ports.principal(actor), command, {
        ...writes(actor),
        files,
        reduce,
        newId: randomUUID,
        loadGroup: (id) => read((images) => images.loadGroup(id)),
      }),
    update: (actor: AccountActor, command: ImagesUpdateCommand) =>
      updateImage(ports.principal(actor), command, writes(actor)),
    delete: (actor: AccountActor, command: ImagesDeleteCommand) =>
      deleteImage(ports.principal(actor), command, {
        ...writes(actor),
        files,
        uses: (id) => ports.usage.uses(actor, id),
        leftBehind(id, cause) {
          logger.error({
            message: "Bilddateien konnten nicht gelöscht werden.",
            id,
            error: cause instanceof Error ? cause.name : "Unknown",
          });
        },
      }),
    createFolder: (actor: AccountActor, command: ImageFoldersCreateCommand) =>
      createImageFolder(ports.principal(actor), command, writes(actor)),
    renameFolder: (actor: AccountActor, command: ImageFoldersRenameCommand) =>
      renameImageFolder(ports.principal(actor), command, writes(actor)),
    deleteFolder: (actor: AccountActor, command: ImageFoldersDeleteCommand) =>
      deleteImageFolder(ports.principal(actor), command, writes(actor)),
    listGroups: (actor: AccountActor) =>
      read((images) => listImageGroups(ports.principal(actor), images)),
    list: (actor: AccountActor, query: ImagesListQuery) =>
      read((images) => listImages(ports.principal(actor), query, images)),
    readFile: (actor: AccountActor, query: ImagesReadFileQuery) =>
      readImageFile(ports.principal(actor), query, {
        loadImage: (id) => read((images) => images.loadImage(id)),
        file: files.read,
        inReadableText: (id) => ports.usage.readable(actor, id),
      }),
    listUses: (actor: AccountActor, query: ImagesListUsesQuery) =>
      listImageUses(ports.principal(actor), query, {
        loadImage: (id) => read((images) => images.loadImage(id)),
        uses: (id) => ports.usage.uses(actor, id),
      }),
  };
}
export type ImageUseCases = ReturnType<typeof createImageUseCases>;

/** Prepares the file directory and removes files without an image daily. */
export function imageCleanup(
  db: ImageDatabase,
  files: ImageFileStore,
  daily: (clean: () => Promise<void>) => Promise<void>,
) {
  return {
    onModuleInit: files.prepare,
    onApplicationBootstrap: () =>
      daily(() =>
        removeOrphanedFiles({
          ...systemClock,
          files,
          known: async (ids) => {
            const images = await db.readOwned("images", ({ image }) =>
              image.findMany({ where: { id: { in: ids } }, select: idOnly }),
            );
            return images.map(({ id }) => id);
          },
        }),
      ),
  };
}
