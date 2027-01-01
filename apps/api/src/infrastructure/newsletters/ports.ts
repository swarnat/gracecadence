import type { NewsletterActor } from "@gemeinde/backend/newsletters";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

export type NewsletterDatabase = {
  readOwned<T>(owner: "newsletters", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "newsletters",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
  joinOwnedWrite<T>(
    owner: "newsletters",
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};

/** A mail without contents; they are written when it goes out. */
type EmptyMail = { to: string; recipientId?: string };

/** What the composition root wires in for the newsletters. */
export type NewsletterPorts = {
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): NewsletterActor;
  newToken(): string;
  /** Filter that finds an address in any spelling. */
  sameText: (value: string) => { equals: string; mode: "insensitive" };
  /** Fails once an address got too many mails. */
  limitMails(email: string): Promise<void>;
  /** These queue in the open transaction. */
  mails: {
    /** Does nothing if it was queued before. */
    issue(
      issueId: string,
      mail: EmptyMail & { subscriptionId: string },
    ): Promise<void>;
    /** Whether mails of the issue still wait for their delivery. */
    areWaiting(issueId: string): Promise<boolean>;
    /** Those that still wait never go out. */
    cancel(issueId: string): Promise<void>;
    test(issueId: string, mail: EmptyMail): Promise<void>;
    confirmation(subscriptionId: string, mail: EmptyMail): Promise<void>;
  };
  queueIssue(issueId: string, startAfter?: Date): Promise<void>;
  /** An image as mail programs show it; null without its file. */
  readImage: (imageId: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  urls: {
    /** Page to confirm or end a subscription. */
    subscription(token: string): string;
    /** Ends a subscription with one request. */
    oneClick(token: string): string;
    image(issueId: string, imageId: string): string;
  };
};
