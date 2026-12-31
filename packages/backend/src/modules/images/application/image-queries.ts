import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  imagesListQuery,
  imagesListUsesQuery,
  imagesReadFileQuery,
  type Image,
  type ImageFolder,
  type ImageGroupOption,
  type ImagePage,
  type ImageSize,
  type ImagesListQuery,
  type ImagesListUsesQuery,
  type ImageUse,
  type ImagesReadFileQuery,
} from "@gemeinde/contracts/images";
import {
  pageWindow,
  parseInput,
  requireFound,
  slicePage,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  imageRights,
  type ImageActor,
  type ImageGroup,
} from "./capabilities.js";

const imagePageSize = 48;

type ListedImage = Omit<Image, "createdAt"> & { createdAt: Date };
export interface ImageReads {
  loadGroup(id: string): Promise<ImageGroup | null>;
  /** All groups by name. */
  listGroups(): Promise<(ImageGroup & { name: string; hasImages: boolean })[]>;
  loadImage(id: string): Promise<{ id: string; group: ImageGroup } | null>;
  /** All folders of a group by name. */
  listFolders(groupId: string): Promise<ImageFolder[]>;
  /** The images of one folder, or those without any, latest first. */
  listImages(
    selection: { groupId: string; folderId: string | null } & ReturnType<
      typeof pageWindow
    >,
  ): Promise<ListedImage[]>;
}

/** Groups that write posts, and others for as long as they have images. */
export async function listImageGroups(
  actor: ImageActor,
  port: Pick<ImageReads, "listGroups">,
): Promise<ImageGroupOption[]> {
  const groups = await port.listGroups();
  return groups
    .filter(
      (group) =>
        (group.hasImages || isRunningParishGroup(group)) &&
        imageRights(actor, group).view,
    )
    .map(({ id, name }) => ({ id, name }));
}

export async function listImages(
  actor: ImageActor,
  query: ImagesListQuery,
  port: Pick<ImageReads, "loadGroup" | "listFolders" | "listImages">,
): Promise<ImagePage> {
  const {
    filter: { groupId, folderId = null, page },
  } = parseInput(imagesListQuery, query);
  const group = requireFound(await port.loadGroup(groupId));
  const { view, edit } = imageRights(actor, group);
  if (!view) throw UseCaseError.notFound();
  const folders = await port.listFolders(groupId);
  const { items, hasMore } = slicePage(
    await port.listImages({
      groupId,
      folderId,
      ...pageWindow((page - 1) * imagePageSize, imagePageSize),
    }),
    imagePageSize,
  );
  return {
    folders,
    images: items.map(({ createdAt, ...image }) => ({
      ...image,
      createdAt: createdAt.toISOString(),
    })),
    hasMore,
    canEdit: edit && !actor.simulation,
  };
}

export async function readImageFile(
  actor: ImageActor,
  query: ImagesReadFileQuery,
  port: Pick<ImageReads, "loadImage"> & {
    /** Null if the file is missing. */
    file(id: string, size: ImageSize): Promise<Uint8Array<ArrayBuffer> | null>;
    /** Whether the actor may read a text with the image. */
    inReadableText(id: string): Promise<boolean>;
  },
) {
  const { imageId, size, known } = parseInput(imagesReadFileQuery, query);
  const { group } = requireFound(await port.loadImage(imageId));
  if (!imageRights(actor, group).view && !(await port.inReadableText(imageId)))
    throw UseCaseError.notFound();
  return {
    content: known ? null : requireFound(await port.file(imageId, size)),
  };
}

export async function listImageUses(
  actor: ImageActor,
  query: ImagesListUsesQuery,
  port: Pick<ImageReads, "loadImage"> & {
    uses(id: string): Promise<ImageUse[]>;
  },
) {
  const { imageId } = parseInput(imagesListUsesQuery, query);
  const { group } = requireFound(await port.loadImage(imageId));
  if (!imageRights(actor, group).view) throw UseCaseError.notFound();
  return port.uses(imageId);
}
