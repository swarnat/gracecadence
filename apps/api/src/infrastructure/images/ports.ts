import type { ImageActor } from "@gemeinde/backend/images";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";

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
  principal(actor: AccountActor): ImageActor;
};
