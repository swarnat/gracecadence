import {
  notice,
  type Notice,
  type NotificationCategory,
  type NotificationMail,
  type NotificationSubject,
} from "@gemeinde/contracts/notifications";
import { parseInput, type Clock } from "@gemeinde/foundation";
import { isDigestDue, mailWindow, retention } from "../domain/digest-rules.js";
import {
  withSubjects,
  type StoredNotification,
  type SubjectReads,
} from "./subjects.js";

type Known = { id: string; personId: string; version: number };
type NewNotification = Omit<Notice, "personIds"> & { personId: string };
export type Recipient = {
  personId: string;
  mail: NotificationMail | null;
  /** Whether a device of the person shows a hint. */
  push: boolean;
};

/** Writes of one transaction, which may belong to another module. */
export interface NotifyPort {
  /** The people among them with an account, and what they want to get. */
  recipients(
    category: NotificationCategory,
    personIds: readonly string[],
  ): Promise<Recipient[]>;
  known(
    category: NotificationCategory,
    subjectId: string,
    personIds: readonly string[],
  ): Promise<Known[]>;
  create(notification: NewNotification): Promise<{ id: string }>;
  /** Makes a notification new again. */
  renew(id: string, version: number): Promise<void>;
  /** Has the mail sent after the transaction. */
  queueMail(id: string): Promise<void>;
  /** Has the hint sent to the devices after the transaction. */
  queuePush(id: string): Promise<void>;
}

/** Tells each person once about a version of a record. */
export async function notify(input: Notice, port: NotifyPort) {
  const { personIds, ...subject } = parseInput(notice, input);
  const { category, subjectId, version } = subject;
  const known = await port.known(category, subjectId, personIds);
  const recipients = await port.recipients(category, personIds);
  for (const { personId, mail, push } of recipients) {
    const earlier = known.find((entry) => entry.personId === personId);
    if (earlier && earlier.version >= version) continue;
    if (earlier) await port.renew(earlier.id, version);
    const { id } = earlier ?? (await port.create({ ...subject, personId }));
    if (mail === "IMMEDIATE") await port.queueMail(id);
    if (push) await port.queuePush(id);
  }
}

type Pending = StoredNotification & { mail: NotificationMail | null };
/** Reads and writes for the mails of one person in one transaction. */
export interface MailPort extends SubjectReads {
  /** Unread notifications since then that no mail has covered yet. */
  pending(personId: string, since: Date): Promise<Pending[]>;
  /** Queues one mail for the person. */
  send(
    personId: string,
    notifications: readonly {
      id: string;
      subject: NotificationSubject;
    }[],
  ): Promise<void>;
  markMailed(ids: readonly string[], at: Date): Promise<void>;
}
export interface MailRuns extends Clock {
  inTransaction<T>(work: (tx: MailPort) => Promise<T>): Promise<T>;
}

async function mailPending(
  personId: string,
  port: MailRuns,
  covers: (item: Pending) => boolean,
) {
  const now = port.now();
  await port.inTransaction(async (tx) => {
    const pending = await tx.pending(personId, new Date(+now - mailWindow));
    const shown = await withSubjects(personId, pending.filter(covers), tx);
    if (!shown.length) return;
    await tx.send(personId, shown);
    await tx.markMailed(
      shown.map(({ id }) => id),
      now,
    );
  });
}

/** What a queued mail may still name when it goes out. */
export async function mailedSubjects(
  personId: string,
  port: SubjectReads & { mailed(): Promise<StoredNotification[]> },
) {
  const shown = await withSubjects(personId, await port.mailed(), port);
  return shown.map(({ subject }) => subject);
}

/** Mails a single notification at once, unless it was read or withdrawn. */
export async function mailNotification(
  id: string,
  port: MailRuns & {
    ownerOf(id: string): Promise<{ personId: string } | null>;
  },
) {
  const known = await port.ownerOf(id);
  if (!known) return;
  await mailPending(
    known.personId,
    port,
    (item) => item.id === id && item.mail === "IMMEDIATE",
  );
}

/** Mails everybody one overview of what is new, and forgets old notifications. */
export async function sendDigests(
  port: MailRuns & {
    peopleWithPending(since: Date): Promise<string[]>;
    removeBefore(date: Date): Promise<void>;
    /** Hears of a failure; the others still get their mail. */
    failed(personId: string, cause: unknown): void;
  },
) {
  const now = port.now();
  await port.removeBefore(new Date(+now - retention));
  const people = await port.peopleWithPending(new Date(+now - mailWindow));
  for (const personId of people)
    try {
      await mailPending(personId, port, ({ mail }) => isDigestDue(mail, now));
    } catch (error) {
      port.failed(personId, error);
    }
}
