import type { MessageTransaction } from "@gemeinde/backend/messaging";
import {
  letterDays,
  messageLogDays,
  type DeliveryState,
  type MessagingQuery,
  type SentMessage,
  type SentMessageDetails,
} from "@gemeinde/contracts/messaging";
import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import {
  days,
  pageWindow,
  requireFound,
  slicePage,
  systemClock,
} from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { personWhere, type Actor } from "../../access";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { messageMail } from "../../mail-kinds";

type Query<Name extends MessagingQuery["name"]> = Extract<
  MessagingQuery,
  { name: Name }
>;
type Tx = Prisma.TransactionClient;
const pageSize = 10;
const letterChannel = "LETTER";
const since = (age: number) => new Date(+systemClock.now() - days(age));

export async function logMessage(
  tx: Tx,
  senderId: string,
  {
    recipientIds,
    channel,
    subject,
    text,
  }: Parameters<MessageTransaction["log"]>[0],
) {
  const { id } = await tx.sentMessage.create({
    data: { channel, subject, text, senderId },
  });
  // The audited database adapter has no createMany.
  for (const personId of recipientIds)
    await tx.sentMessageRecipient.create({ data: { messageId: id, personId } });
  return id;
}

/** The state of each mail of the messages by its key. */
async function deliveriesOf(mail: Mail, messageIds: string[]) {
  const states = await mail.deliveries(
    messageIds.map((messageId) => messageMail.prefix + ":" + messageId + ":"),
  );
  return (messageId: string, personId: string): DeliveryState =>
    states.get(messageMail.key({ messageId, personId })) ?? "WAITING";
}

function letterState({
  createdAt,
  letterFile,
  recipients,
}: {
  createdAt: Date;
  letterFile: object | null;
  recipients: object[];
}) {
  if (letterFile) return "READY" as const;
  // Nothing is printed once every recipient was erased.
  return !recipients.length || createdAt < since(letterDays)
    ? ("DELETED" as const)
    : ("WAITING" as const);
}

type LogDeps = { readonly db: Database; readonly mail: Mail };

async function listMessages(
  { db, mail }: LogDeps,
  actor: Actor,
  { filter }: Query<"mail-messages.list.v1">,
) {
  const { offset, limit } = pageWindow(
    ((filter.page ?? 1) - 1) * pageSize,
    pageSize,
  );
  const rows = await db.readClient("messaging").sentMessage.findMany({
    where: { senderId: actor.personId },
    include: {
      recipients: { select: { personId: true } },
      letterFile: { select: { id: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: offset,
    take: limit,
  });
  const { items, hasMore } = slicePage(rows, pageSize);
  const stateOf = await deliveriesOf(
    mail,
    items.map(({ id }) => id),
  );
  const messages = items.map((item): SentMessage => {
    const { id, channel, subject, createdAt, recipients } = item;
    const letters = channel === letterChannel;
    const deliveries: SentMessage["deliveries"] = {};
    for (const { personId } of letters ? [] : recipients) {
      const state = stateOf(id, personId);
      deliveries[state] = (deliveries[state] ?? 0) + 1;
    }
    return {
      id,
      channel,
      subject,
      createdAt: createdAt.toISOString(),
      recipients: recipients.length,
      deliveries,
      letters: letters ? letterState(item) : null,
    };
  });
  return { messages, hasMore };
}

async function getMessage(
  { db, mail }: LogDeps,
  actor: Actor,
  { messageId }: Query<"mail-messages.get.v1">,
): Promise<SentMessageDetails> {
  const client = db.readClient("messaging");
  const { text, channel, recipients } = requireFound(
    await client.sentMessage.findFirst({
      where: { id: messageId, senderId: actor.personId },
      include: { recipients: { select: { personId: true } } },
    }),
  );
  const people = await client.person.findMany({
    where: {
      id: { in: recipients.map(({ personId }) => personId) },
      AND: [personWhere(actor)],
    },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
  });
  const visible = new Set(people.map(({ id }) => id));
  const stateOf = await deliveriesOf(mail, [messageId]);
  const state = (personId: string) =>
    channel === letterChannel ? null : stateOf(messageId, personId);
  return {
    id: messageId,
    text,
    recipients: [
      ...people.map((person) => ({
        person,
        state: state(person.id),
      })),
      ...recipients
        .filter(({ personId }) => !visible.has(personId))
        .map(({ personId }) => ({ person: null, state: state(personId) })),
    ],
  };
}

async function lettersOf(
  { db }: LogDeps,
  actor: Actor,
  { messageId }: Query<"letters.get-file.v1">,
) {
  const { content } = requireFound(
    await db.readClient("messaging").letterFile.findFirst({
      where: { messageId, message: { senderId: actor.personId } },
      select: { content: true },
    }),
  );
  return content;
}

export const createMessageLog = (db: Database, mail: Mail) => {
  const deps = { db, mail };
  return {
    list: (actor: Actor, query: Query<"mail-messages.list.v1">) =>
      listMessages(deps, actor, query),
    get: (actor: Actor, query: Query<"mail-messages.get.v1">) =>
      getMessage(deps, actor, query),
    file: (actor: Actor, query: Query<"letters.get-file.v1">) =>
      lettersOf(deps, actor, query),
  };
};
export type MessageLog = ReturnType<typeof createMessageLog>;

async function removeMessages(tx: Tx, where: Prisma.SentMessageWhereInput) {
  await tx.letterFile.deleteMany({ where: { message: where } });
  await tx.sentMessageRecipient.deleteMany({ where: { message: where } });
  await tx.sentMessage.deleteMany({ where });
}

/** Deletes old files with letters, and old messages with their recipients. */
export const createMessageCleanup = (db: Database) => () =>
  db.writeOwned("messaging", null, async (tx) => {
    await tx.letterFile.deleteMany({
      where: { message: { createdAt: { lt: since(letterDays) } } },
    });
    await removeMessages(tx, { createdAt: { lt: since(messageLogDays) } });
  });

/**
 * Removes what the people sent, and them from the messages of others. Letters
 * that can still be downloaded are printed anew for the others.
 */
export const createMessageErasure =
  (db: Database, mail: Mail) => (personIds: string[]) =>
    db.joinOwnedWrite("messaging", async (tx) => {
      const theirs = { in: personIds };
      await removeMessages(tx, { senderId: theirs });
      // The file has their letter among those of others.
      const printed = await tx.letterFile.findMany({
        where: { message: { recipients: { some: { personId: theirs } } } },
        select: { messageId: true },
      });
      const messageIds = printed.map(({ messageId }) => messageId);
      await tx.letterFile.deleteMany({
        where: { messageId: { in: messageIds } },
      });
      await tx.sentMessageRecipient.deleteMany({ where: { personId: theirs } });
      const others = await tx.sentMessage.findMany({
        where: {
          id: { in: messageIds },
          recipients: { some: {} },
          createdAt: { gte: since(letterDays) },
        },
        select: { id: true },
      });
      for (const { id } of others) await mail.queueLetters(id);
    });

export const createMessageDisclosure =
  (db: Database): DisclosureOf<"messages"> =>
  (personIds) =>
    db.readOwned("messaging", async ({ sentMessage }) => {
      const theirs = { in: personIds };
      const rows = await sentMessage.findMany({
        where: {
          OR: [
            { senderId: theirs },
            { recipients: { some: { personId: theirs } } },
          ],
        },
        select: {
          senderId: true,
          channel: true,
          subject: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
      return {
        messages: rows.map(({ senderId, channel, subject, createdAt }) => ({
          messagePart: personIds.includes(senderId)
            ? ("SENDER" as const)
            : ("RECIPIENT" as const),
          channel,
          subject,
          createdAt: createdAt.toISOString(),
        })),
      };
    });
