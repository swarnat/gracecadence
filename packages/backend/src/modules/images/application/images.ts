import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  imageFileLimit,
  imageFoldersCreateCommand,
  imageFoldersDeleteCommand,
  imageFoldersRenameCommand,
  imagesDeleteCommand,
  imagesUpdateCommand,
  imagesUploadCommand,
  type ImageFoldersCreateCommand,
  type ImageFoldersDeleteCommand,
  type ImageFoldersRenameCommand,
  type ImagesDeleteCommand,
  type ImageSize,
  type ImagesUpdateCommand,
  type ImagesUploadCommand,
  type ImageUse,
} from "@gemeinde/contracts/images";
import {
  assertWritable,
  days,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import {
  imageRights,
  type ImageActor,
  type ImageGroup,
} from "./capabilities.js";

/** Keeps one group from filling the disk. */
const imagesPerGroup = 2000;
/** Files of an upload that is still running are not orphaned. */
const uploadGrace = days(1);
const bytesPerMebibyte = 1024 * 1024;

export type ImageCopies = Record<ImageSize, Uint8Array> & {
  width: number;
  height: number;
};
export type StoredFolder = { id: string; name: string; group: ImageGroup };
export type StoredImage = { id: string; group: ImageGroup };

export interface ImageTransaction {
  loadGroup(id: string): Promise<ImageGroup | null>;
  loadFolder(id: string): Promise<StoredFolder | null>;
  loadImage(id: string): Promise<StoredImage | null>;
  countImages(groupId: string): Promise<number>;
  folderHoldsImages(id: string): Promise<boolean>;
  folderNamed(groupId: string, name: string): Promise<{ id: string } | null>;
  createImage(image: {
    id: string;
    groupId: string;
    folderId: string | null;
    name: string;
    width: number;
    height: number;
  }): Promise<void>;
  updateImage(
    id: string,
    change: { name: string; folderId: string | null },
  ): Promise<void>;
  removeImage(id: string): Promise<void>;
  createFolder(groupId: string, name: string): Promise<{ id: string }>;
  renameFolder(id: string, name: string): Promise<void>;
  removeFolder(id: string): Promise<void>;
}
export interface ImageFiles {
  write(id: string, copies: Pick<ImageCopies, ImageSize>): Promise<void>;
  /** Succeeds as well if the files are gone already. */
  remove(id: string): Promise<void>;
  /** The images whose files were written before the time. */
  writtenBefore(time: Date): Promise<string[]>;
}
interface ImageWrites {
  inTransaction<T>(work: (tx: ImageTransaction) => Promise<T>): Promise<T>;
}
interface ImageUploads extends ImageWrites {
  files: Pick<ImageFiles, "write" | "remove">;
  newId(): string;
  loadGroup(id: string): Promise<ImageGroup | null>;
  /** The reduced copies without any metadata; null for an unusable file. */
  reduce(content: Uint8Array): Promise<ImageCopies | null>;
}
interface ImageDeletions extends ImageWrites {
  files: Pick<ImageFiles, "remove">;
  /** Asked inside of the transaction, so that it counts what applies then. */
  uses(id: string): Promise<ImageUse[]>;
  /** Hears of files that the daily job has to remove. */
  leftBehind(id: string, cause: unknown): void;
}

const done = { ok: true } as const;

/** Raises `not_found` for groups whose images the actor may not see. */
function requireEditor(actor: ImageActor, group: ImageGroup) {
  const { edit, view } = imageRights(actor, group);
  if (!view) throw UseCaseError.notFound();
  requireAllowed(edit);
}

async function runningGroup(
  actor: ImageActor,
  groupId: string,
  load: (id: string) => Promise<ImageGroup | null>,
) {
  const group = requireFound(await load(groupId));
  requireEditor(actor, group);
  if (!isRunningParishGroup(group))
    throw UseCaseError.invalid(
      "Für diese Gruppe lassen sich keine Bilder mehr ablegen.",
    );
  return group;
}

/** A folder can only take images of its own group. */
async function folderOf(
  tx: ImageTransaction,
  groupId: string,
  folderId: string | null | undefined,
) {
  if (!folderId) return null;
  const folder = await tx.loadFolder(folderId);
  if (folder?.group.id !== groupId)
    throw UseCaseError.notFound("Diesen Ordner gibt es nicht mehr.");
  return folder.id;
}

/** The name of the file as a first title, without its extension. */
const titleOf = (fileName: string) =>
  fileName
    .replace(/\.[a-z\d]{2,5}$/iu, "")
    .trim()
    .slice(0, 150) || "Bild";

export async function uploadImage(
  actor: ImageActor,
  command: ImagesUploadCommand,
  port: ImageUploads,
) {
  const { fileName, input, content } = parseInput(imagesUploadCommand, command);
  assertWritable(actor);
  // Before the costly reduction, and again when the image is stored.
  await runningGroup(actor, input.groupId, (id) => port.loadGroup(id));
  if (content.length > imageFileLimit)
    throw new UseCaseError(
      "too_large",
      `Das Bild darf höchstens ${imageFileLimit / bytesPerMebibyte} MB groß sein.`,
    );
  const copies = await port.reduce(content);
  if (!copies)
    throw UseCaseError.invalid(
      "Die Datei ist kein lesbares JPG-, PNG- oder WebP-Bild oder hat zu viele Pixel.",
    );
  const id = port.newId();
  try {
    await port.files.write(id, copies);
    await port.inTransaction(async (tx) => {
      const group = await runningGroup(actor, input.groupId, (groupId) =>
        tx.loadGroup(groupId),
      );
      if ((await tx.countImages(group.id)) >= imagesPerGroup)
        throw UseCaseError.invalid(
          `Eine Gruppe kann höchstens ${imagesPerGroup} Bilder haben. Lösche zuerst nicht mehr benötigte.`,
        );
      await tx.createImage({
        id,
        groupId: group.id,
        folderId: await folderOf(tx, group.id, input.folderId),
        name: titleOf(fileName),
        width: copies.width,
        height: copies.height,
      });
    });
  } catch (error) {
    // What stays here nevertheless is found by the daily job.
    await port.files.remove(id).catch(() => undefined);
    throw error;
  }
  return { id };
}

async function imageFor(actor: ImageActor, id: string, tx: ImageTransaction) {
  const image = requireFound(await tx.loadImage(id));
  requireEditor(actor, image.group);
  return image;
}

export function updateImage(
  actor: ImageActor,
  command: ImagesUpdateCommand,
  port: ImageWrites,
) {
  const { imageId, input } = parseInput(imagesUpdateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { group } = await imageFor(actor, imageId, tx);
    await tx.updateImage(imageId, {
      name: input.name,
      folderId: await folderOf(tx, group.id, input.folderId),
    });
    return done;
  });
}

export async function deleteImage(
  actor: ImageActor,
  command: ImagesDeleteCommand,
  port: ImageDeletions,
) {
  const { imageId } = parseInput(imagesDeleteCommand, command);
  assertWritable(actor);
  await port.inTransaction(async (tx) => {
    await imageFor(actor, imageId, tx);
    if ((await port.uses(imageId)).some(({ locked }) => locked))
      throw UseCaseError.conflict(
        "Das Bild steht in einem veröffentlichten Text, den du nicht ändern darfst.",
      );
    await tx.removeImage(imageId);
  });
  await port.files
    .remove(imageId)
    .catch((cause: unknown) => port.leftBehind(imageId, cause));
  return done;
}

async function assertFreeName(
  tx: ImageTransaction,
  groupId: string,
  name: string,
  ownId?: string,
) {
  const present = await tx.folderNamed(groupId, name);
  if (present && present.id !== ownId)
    throw UseCaseError.conflict("Diesen Ordner gibt es schon.");
}

export function createImageFolder(
  actor: ImageActor,
  command: ImageFoldersCreateCommand,
  port: ImageWrites,
) {
  const { input } = parseInput(imageFoldersCreateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const group = await runningGroup(actor, input.groupId, (id) =>
      tx.loadGroup(id),
    );
    await assertFreeName(tx, group.id, input.name);
    return tx.createFolder(group.id, input.name);
  });
}

async function folderFor(actor: ImageActor, id: string, tx: ImageTransaction) {
  const folder = requireFound(await tx.loadFolder(id));
  requireEditor(actor, folder.group);
  return folder;
}

export function renameImageFolder(
  actor: ImageActor,
  command: ImageFoldersRenameCommand,
  port: ImageWrites,
) {
  const { folderId, input } = parseInput(imageFoldersRenameCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { group } = await folderFor(actor, folderId, tx);
    await assertFreeName(tx, group.id, input.name, folderId);
    await tx.renameFolder(folderId, input.name);
    return done;
  });
}

export function deleteImageFolder(
  actor: ImageActor,
  command: ImageFoldersDeleteCommand,
  port: ImageWrites,
) {
  const { folderId } = parseInput(imageFoldersDeleteCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await folderFor(actor, folderId, tx);
    if (await tx.folderHoldsImages(folderId))
      throw UseCaseError.conflict(
        "Der Ordner enthält noch Bilder. Verschiebe oder lösche sie zuerst.",
      );
    await tx.removeFolder(folderId);
    return done;
  });
}

/**
 * Removes files without an image: from uploads that failed, from deletions
 * that could not remove them and from a restored backup.
 */
export async function removeOrphanedFiles(
  port: Clock & {
    files: Pick<ImageFiles, "writtenBefore" | "remove">;
    /** Those of the images that exist. */
    known(ids: string[]): Promise<string[]>;
  },
) {
  const written = await port.files.writtenBefore(
    new Date(port.now().getTime() - uploadGrace),
  );
  if (!written.length) return;
  const known = new Set(await port.known(written));
  for (const id of written) if (!known.has(id)) await port.files.remove(id);
}
