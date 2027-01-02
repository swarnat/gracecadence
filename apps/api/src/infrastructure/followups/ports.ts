import type {
  FollowUpActor,
  FollowUpTarget,
} from "@gemeinde/backend/followups";
import type { Permission } from "@gemeinde/contracts/access";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { GroupContactOf } from "@gemeinde/contracts/followups";
import type { Notifier } from "@gemeinde/contracts/notifications";
import type {
  CreateGuestsCommand,
  PersonLabel,
} from "@gemeinde/contracts/people";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type FollowUpDatabase = {
  readOwned<T>(owner: "followups", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "followups",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(
    owner: "followups",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};

type Rights = Pick<AccountActor, "rights">;

/** What the composition root wires in for the follow-up use cases. */
export type FollowUpPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): FollowUpActor;
  /** Finds the people that the rights reach. */
  peopleWith(actor: Rights, permission: Permission): Prisma.PersonWhereInput;
  /** What the person may do now. */
  rightsOf(personId: string): Promise<AccountActor["rights"]>;
  /** Everybody with an account who has the permission for the target. */
  holders(permission: Permission, target: FollowUpTarget): Promise<string[]>;
  activeMemberships(): Prisma.MembershipWhereInput;
  createGuests(people: CreateGuestsCommand["people"]): Promise<string[]>;
  /** Visible people who may be the same, by the id of the guest. */
  possibleDuplicates(
    tx: Tx,
    actor: AccountActor,
    personIds: string[],
  ): Promise<Map<string, PersonLabel[]>>;
  contactOf: GroupContactOf;
  notifier: Notifier;
  /** Stored days; the database keeps them as midnight in UTC. */
  days: {
    today(): string;
    read(value: Date): string;
    write(day: string): Date;
  };
};
