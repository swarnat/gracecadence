import type { RenderTemplate, RoutineActor } from "@gemeinde/backend/routines";
import type { Permission } from "@gemeinde/contracts/access";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { CreateRoutineFollowUpCommand } from "@gemeinde/contracts/followups";
import type { MailTemplateInput } from "@gemeinde/contracts/messaging";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type RoutineDatabase = {
  readOwned<T>(owner: "routines", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "routines",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(
    owner: "routines",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};

/** What the composition root wires in for the routines. */
export type RoutinePorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): RoutineActor;
  /** Finds the people and groups that the rights reach. */
  peopleWith(
    actor: AccountActor,
    permission: Permission,
    level?: number,
  ): Prisma.PersonWhereInput;
  groupsWith(
    actor: AccountActor,
    permission: Permission,
  ): Prisma.GroupWhereInput;
  activeMemberships(): Prisma.MembershipWhereInput;
  render: RenderTemplate;
  createFollowUp(input: CreateRoutineFollowUpCommand["input"]): Promise<void>;
  /** Queues in the open transaction. */
  sendMail(
    runId: string,
    mail: Pick<MailTemplateInput, "subject" | "text"> & {
      to: string;
      recipientId: string;
    },
  ): Promise<void>;
  queueRun(runId: string): Promise<void>;
  /** Stored days; the database keeps them as midnight in UTC. */
  days: {
    today(): string;
    read(value: Date): string;
    write(day: string): Date;
  };
};
