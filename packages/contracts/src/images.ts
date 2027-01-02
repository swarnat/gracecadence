import { z } from "zod";
import type { AccountActor } from "./accounts.js";
import { id, instant, name } from "./scalars.js";

/** Largest file that can be uploaded as an image, in bytes. */
export const imageFileLimit = 15 * 1024 * 1024;

const folderName = z.string().trim().min(1).max(80);

/** `small` for overviews, `large` for reading. */
export const imageSize = z.enum(["small", "large"]);
export const imageVariant = z.object({ size: imageSize.default("large") });

export const image = z.object({
  id,
  name,
  folderId: id.nullable(),
  /** Pixels of the large size. */
  width: z.number().int(),
  height: z.number().int(),
  createdAt: instant,
});
export const imageFolder = z.object({
  id,
  name: folderName,
  images: z.number().int(),
});
/** A group whose images can be shown. */
export const imageGroupOption = z.object({ id, name: z.string() });
export const imagesFilter = z.object({
  groupId: id,
  /** A folder of the group; images outside of any folder without it. */
  folderId: id.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
/** Where an image appears. */
export const imageUse = z.object({
  kind: z.enum(["post", "wiki", "newsletter", "group"]),
  id,
  title: name,
  /** Whether readers see it there and the asking person may not change that. */
  locked: z.boolean(),
});
export const imagePage = z.object({
  folders: imageFolder.array(),
  images: image.array(),
  hasMore: z.boolean(),
  /** Whether the reader may upload, sort and delete here. */
  canEdit: z.boolean(),
});
export const imageUploadInput = z.object({
  groupId: id,
  folderId: id.optional(),
});
export const imageUpdateInput = z.object({ name, folderId: id.nullable() });
export const imageFolderInput = z.object({ name: folderName });
export const imageFolderCreateInput = imageFolderInput.extend({ groupId: id });

/**
 * Stores a JPG, PNG or WebP for a group. Only two reduced copies are kept, not
 * the file itself, so the place and the device of a photo are gone. Needs
 * `post.edit` or `wiki.edit` for the group. Fails with `invalid` for ended groups, for other
 * formats, for too many pixels and for a full image folder, with `too_large`
 * above the byte limit and with `not_found` for a folder of another group. The
 * copies are written before the transaction that makes them known.
 */
export const imagesUploadCommand = z.object({
  name: z.literal("images.upload.v1"),
  fileName: z.string().trim().min(1).max(255),
  input: imageUploadInput,
  content: z.instanceof(Uint8Array),
});
/**
 * Renames an image or moves it to another folder of its group. Needs
 * `post.edit` or `wiki.edit` for the group. Fails with `not_found` for images or folders the
 * actor may not see. One transaction.
 */
export const imagesUpdateCommand = z.object({
  name: z.literal("images.update.v1"),
  imageId: id,
  input: imageUpdateInput,
});
/**
 * Deletes an image for good, also its files and its name in the audit log.
 * It leaves a gap where it appears. Needs `post.edit` or `wiki.edit` for the group. Fails with
 * `not_found`, and with `conflict` if it appears in a published text that the
 * actor may not change. The files go after the transaction; a daily job repeats
 * that if it fails.
 */
export const imagesDeleteCommand = z.object({
  name: z.literal("images.delete.v1"),
  imageId: id,
});
/**
 * Adds a folder to the images of a group. Needs `post.edit` or `wiki.edit` for the group.
 * Fails with `invalid` for ended groups and with `conflict` for a name that the
 * group already has. One transaction.
 */
export const imageFoldersCreateCommand = z.object({
  name: z.literal("image-folders.create.v1"),
  input: imageFolderCreateInput,
});
/** Renames a folder. Rights and errors as for `image-folders.create.v1`. */
export const imageFoldersRenameCommand = z.object({
  name: z.literal("image-folders.rename.v1"),
  folderId: id,
  input: imageFolderInput,
});
/**
 * Deletes an empty folder. Needs `post.edit` or `wiki.edit` for the group. Fails with
 * `conflict` while it holds images. One transaction.
 */
export const imageFoldersDeleteCommand = z.object({
  name: z.literal("image-folders.delete.v1"),
  folderId: id,
});
/**
 * The groups whose images the person may see, by name. Needs `post.edit`,
 * `post.publish`, `wiki.edit`, `public.publish` or `registration.publish` for each of them. Ended groups appear while they have images.
 */
export const imagesListGroupsQuery = z.object({
  name: z.literal("images.list-groups.v1"),
});
/**
 * One folder of a group with the folders beside it, latest images first. Needs
 * the rights of `images.list-groups.v1` for the group, otherwise `not_found`.
 */
export const imagesListQuery = z.object({
  name: z.literal("images.list.v1"),
  filter: imagesFilter,
});
/**
 * The file of an image in one of its sizes. Without a content if the reader
 * has it already. Whoever looks after the images of the group may see it, and
 * whoever may read a text with it. Fails with `not_found` for all others.
 */
export const imagesReadFileQuery = z.object({
  name: z.literal("images.read-file.v1"),
  imageId: id,
  size: imageSize,
  /** Whether the reader already has the file; access is checked regardless. */
  known: z.boolean(),
});

/** The texts with an image. Rights and errors as for `images.list.v1`. */
export const imagesListUsesQuery = z.object({
  name: z.literal("images.list-uses.v1"),
  imageId: id,
});

/** What an area with images in its texts answers about them. */
export type ImageUsage = {
  readable(actor: AccountActor, imageId: string): Promise<boolean>;
  /** The texts that the actor may read. */
  uses(actor: AccountActor, imageId: string): Promise<ImageUse[]>;
};
export type ImageUse = z.infer<typeof imageUse>;
export type ImagesListUsesQuery = z.infer<typeof imagesListUsesQuery>;
export type Image = z.infer<typeof image>;
export type ImageFolder = z.infer<typeof imageFolder>;
export type ImagePage = z.infer<typeof imagePage>;
export type ImageSize = z.infer<typeof imageSize>;
export type ImagesUploadCommand = z.infer<typeof imagesUploadCommand>;
export type ImagesUpdateCommand = z.infer<typeof imagesUpdateCommand>;
export type ImagesDeleteCommand = z.infer<typeof imagesDeleteCommand>;
export type ImageFoldersCreateCommand = z.infer<
  typeof imageFoldersCreateCommand
>;
export type ImageFoldersRenameCommand = z.infer<
  typeof imageFoldersRenameCommand
>;
export type ImageFoldersDeleteCommand = z.infer<
  typeof imageFoldersDeleteCommand
>;
export type ImageGroupOption = z.infer<typeof imageGroupOption>;
export type ImagesListQuery = z.infer<typeof imagesListQuery>;
export type ImagesReadFileQuery = z.infer<typeof imagesReadFileQuery>;
