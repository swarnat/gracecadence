import type { ImageActor } from "@gemeinde/backend/images";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { ImageUsage } from "@gemeinde/contracts/images";
import type { Prisma } from "@prisma/client";
import type { ImageFileStore } from "./files";

export type Tx = Prisma.TransactionClient;

export type ImageDatabase = {
  readOwned<T>(owner: "images", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "images",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
};

/** What the composition root wires in for the image use cases. */
export type ImagePorts = {
  verify(actor: AccountActor): () => Promise<void>;
  files: ImageFileStore;
  principal(actor: AccountActor): ImageActor;
  /** Texts with images in all areas. */
  usage: ImageUsage;
};
