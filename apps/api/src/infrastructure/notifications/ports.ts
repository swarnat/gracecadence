import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  NotificationCategory,
  NotificationSource,
} from "@gemeinde/contracts/notifications";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type NotificationDatabase = {
  readOwned<T>(
    owner: "notifications",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
  writeOwned<T>(
    owner: "notifications",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(
    owner: "notifications",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};

/** What the composition root wires in for the notifications. */
export type NotificationPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  sources: Record<NotificationCategory, NotificationSource>;
};

export type NotificationMailer = {
  /** Queues a mail about these notifications in the open transaction. */
  send(message: {
    to: string;
    subject: string;
    text: string;
    recipientId: string;
    about: string[];
  }): Promise<void>;
  /** Address of a page of the web app. */
  page(path: string): string;
  queueNotificationMail(id: string): Promise<void>;
  queueNotificationPush(id: string): Promise<void>;
};
