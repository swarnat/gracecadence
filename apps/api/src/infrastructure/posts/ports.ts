import type { PostActor } from "@gemeinde/backend/posts";
import type { Permission } from "@gemeinde/contracts/access";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type PostDatabase = {
  readOwned<T>(owner: "posts", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "posts",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(owner: "posts", work: (tx: Tx) => Promise<T>): Promise<T>;
};

/** What the composition root wires in for the post use cases. */
export type PostPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): PostActor;
  /** Finds the groups that the actor holds the permission for. */
  groupsWith(
    actor: AccountActor,
    permission: Permission,
  ): Prisma.GroupWhereInput;
  /** Finds the memberships that the actor holds today. */
  ownMemberships(actor: AccountActor): Prisma.MembershipWhereInput;
};
