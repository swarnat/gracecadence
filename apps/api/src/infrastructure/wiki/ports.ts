import type { WikiActor } from "@gemeinde/backend/wiki";
import type { Permission } from "@gemeinde/contracts/access";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type WikiDatabase = {
  readOwned<T>(owner: "wiki", work: (tx: Tx) => Promise<T>): Promise<T>;
  rawRead<T>(owner: "wiki", sql: Prisma.Sql): Promise<T[]>;
  writeOwned<T>(
    owner: "wiki",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(owner: "wiki", work: (tx: Tx) => Promise<T>): Promise<T>;
};

/** What the composition root wires in for the wiki use cases. */
export type WikiPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): WikiActor;
  /** Finds the groups that the actor holds the permission for. */
  groupsWith(
    actor: AccountActor,
    permission: Permission,
  ): Prisma.GroupWhereInput;
  /** Finds the memberships that the person holds today. */
  ownMemberships(
    person: Pick<AccountActor, "personId">,
  ): Prisma.MembershipWhereInput;
};
