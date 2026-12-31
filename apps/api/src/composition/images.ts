import {
  imageFoldersCreateCommand,
  imageFoldersDeleteCommand,
  imageFoldersRenameCommand,
  imagesDeleteCommand,
  imagesListGroupsQuery,
  imagesListQuery,
  imagesReadFileQuery,
  imagesUpdateCommand,
  imagesUploadCommand,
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
import { Mail } from "../mail";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";

const IMAGE_FILES = Symbol("image files");
const IMAGE_CLEANUP = Symbol("image cleanup");
const IMAGE_USE_CASES = Symbol("image use cases");
export const IMAGE_OPERATIONS = Symbol("image operations");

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
  {
    provide: IMAGE_USE_CASES,
    inject: [Database, IMAGE_FILES, Auth, Access],
    useFactory: (
      db: Database,
      files: ImageFileStore,
      auth: Auth,
      access: Access,
    ) =>
      createImageUseCases(db, files, {
        verify: (actor) => verifyWriteActor(auth, access, actor),
        principal,
      }),
  },
  recordProvider(
    IMAGE_OPERATIONS,
    { images: IMAGE_USE_CASES },
    imageOperations,
  ),
];
