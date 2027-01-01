import {
  imageFoldersCreateCommand,
  imageFoldersDeleteCommand,
  imageFoldersRenameCommand,
  imagesDeleteCommand,
  imagesListGroupsQuery,
  imagesListQuery,
  imagesListUsesQuery,
  imagesReadFileQuery,
  imagesUpdateCommand,
  imagesUploadCommand,
  type ImageUsage,
} from "@gemeinde/contracts/images";
import type { Provider } from "@nestjs/common";
import { Access, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import {
  createImageFiles,
  type ImageFileStore,
} from "../infrastructure/images/files";
import {
  createImageUseCases,
  imageCleanup,
  type ImageUseCases,
} from "../infrastructure/images/images";
import type { ImagePorts } from "../infrastructure/images/ports";
import { Mail } from "../mail";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import { IMAGE_USAGE } from "./tokens";

export const IMAGE_FILES = Symbol("image files");
const IMAGE_CLEANUP = Symbol("image cleanup");
const IMAGE_PORTS = Symbol("image ports");
const IMAGE_USES = Symbol("image uses");
const IMAGE_USE_CASES = Symbol("image use cases");
export const IMAGE_OPERATIONS = Symbol("image operations");

/** The answers of all areas together. */
function imageUsage(
  areas: Record<keyof typeof IMAGE_USAGE, ImageUsage>,
): ImageUsage {
  const all = Object.values(areas);
  return {
    async readable(actor, imageId) {
      for (const area of all)
        if (await area.readable(actor, imageId)) return true;
      return false;
    },
    uses: async (actor, imageId) =>
      (await Promise.all(all.map((area) => area.uses(actor, imageId)))).flat(),
  };
}

function imageOperations({ images }: { images: ImageUseCases }) {
  return {
    commands: [
      operation(imagesUploadCommand, images.upload),
      operation(imagesUpdateCommand, images.update),
      operation(imagesDeleteCommand, images.delete),
      operation(imageFoldersCreateCommand, images.createFolder),
      operation(imageFoldersRenameCommand, images.renameFolder),
      operation(imageFoldersDeleteCommand, images.deleteFolder),
    ],
    queries: [
      operation(imagesListGroupsQuery, images.listGroups),
      operation(imagesListQuery, images.list),
      operation(imagesListUsesQuery, images.listUses),
      operation(imagesReadFileQuery, images.readFile),
    ],
  };
}
export type ImageOperations = ReturnType<typeof imageOperations>;

export const imageProviders: Provider[] = [
  {
    provide: IMAGE_FILES,
    inject: [AppConfig],
    useFactory: (config: AppConfig) =>
      createImageFiles(() => config.env.FILES_DIR),
  },
  {
    provide: IMAGE_CLEANUP,
    inject: [Database, IMAGE_FILES, Mail],
    useFactory: (db: Database, files: ImageFileStore, mail: Mail) =>
      imageCleanup(db, files, (clean) => mail.dailyImageCleanup(clean)),
  },
  recordProvider(IMAGE_USES, IMAGE_USAGE, imageUsage),
  {
    provide: IMAGE_PORTS,
    inject: [IMAGE_FILES, IMAGE_USES, Auth, Access],
    useFactory: (
      files: ImageFileStore,
      usage: ImageUsage,
      auth: Auth,
      access: Access,
    ): ImagePorts => ({
      files,
      usage,
      verify: (actor) => verifyWriteActor(auth, access, actor),
      principal,
    }),
  },
  {
    provide: IMAGE_USE_CASES,
    inject: [Database, IMAGE_PORTS],
    useFactory: createImageUseCases,
  },
  recordProvider(
    IMAGE_OPERATIONS,
    { images: IMAGE_USE_CASES },
    imageOperations,
  ),
];
