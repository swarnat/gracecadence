import type { PostActor } from "@gemeinde/backend/posts";
import type { Permission } from "@gemeinde/contracts/access";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Notifier } from "@gemeinde/contracts/notifications";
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

/** Whose memberships count. */
export type Reader = Pick<AccountActor, "personId">;

/** What the composition root wires in for the post use cases. */
export type PostPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): PostActor;
  /** Finds the groups that the actor holds the permission for. */
  groupsWith(
    actor: AccountActor,
    permission: Permission,
  ): Prisma.GroupWhereInput;
  /** Finds the memberships that the person holds today. */
  ownMemberships(person: Reader): Prisma.MembershipWhereInput;
  /** Finds everybody's memberships of today. */
  activeMemberships(): Prisma.MembershipWhereInput;
  notifier: Notifier;
  /** Has `release` called after the transaction or at the given time. */
  schedule(postId: string, at: Date): Promise<void>;
  /** Has the readers told after the transaction. */
  announce(postId: string): Promise<void>;
};
