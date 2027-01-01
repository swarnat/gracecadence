import {
  changeMailTemplate,
  getMailDeliveryStatus,
  listEligibleRecipients,
  listMailTemplates,
  messagingActor,
  previewMessage,
  queueLetters,
  queueMailMessage,
  type MessageTransaction,
  type TemplateTransaction,
  writeLetters,
} from "@gemeinde/backend/messaging";
import type {
  MailTemplateCommand,
  QueueLettersCommand,
  QueueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import { hour, parishTimeZone, systemClock } from "@gemeinde/foundation";
import type { MailTemplate, Prisma } from "@prisma/client";
import { principal, scopesFor, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import type { MailRecipientSource, RecipientReader } from "../../people-query";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import { messageMail } from "../../mail-kinds";
import { printLetters } from "./letter-pdf";
import { logMessage } from "./log";
import { messagingWrite } from "./write";

interface MessagingDeps extends WriteDeps {
  readonly people: MailRecipientSource;
  readonly mail: Mail;
}
type MessagingInjections = [
  db: Database,
  auth: Auth,
  access: Access,
  people: MailRecipientSource,
  mail: Mail,
];
/** Mails one person may queue per hour. */
const recipientQuota = 1000;

const listRecipients = "people.list-mail-recipients.v1";

const letterDate = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "long",
  timeZone: parishTimeZone,
});

/** People the actor may address by this channel. */
const eligible =
  (
    people: MailRecipientSource,
    actor: RecipientReader,
  ): MessageTransaction["eligibleRecipients"] =>
  ({ channel, groupId }) =>
    people.recipients(actor, {
      name: listRecipients,
      filter: { groupId },
      letters: channel === "LETTER",
    });

const capabilities = (actor: Actor) =>
  messagingActor(principal(actor), scopesFor(actor, "mail.send").length > 0);

function templates(
  tx: Prisma.TransactionClient,
): TemplateTransaction<MailTemplate> {
  return {
    create: (data) => tx.mailTemplate.create({ data }),
    update: (id, data) => tx.mailTemplate.update({ where: { id }, data }),
    setArchivedAt: (id, archivedAt) =>
      tx.mailTemplate.update({ where: { id }, data: { archivedAt } }),
  };
}

function messages(
  deps: MessagingDeps,
  actor: Actor,
  tx: Prisma.TransactionClient,
): MessageTransaction {
  return {
    loadTemplate: (id) =>
      tx.mailTemplate.findFirst({
        where: { id, archivedAt: null },
        select: { subject: true, text: true },
      }),
    eligibleRecipients: eligible(deps.people, actor),
    reserveQuota: (count) =>
      deps.auth.rateLimit(
        "mail-recipients:" + actor.personId,
        recipientQuota,
        hour,
        count,
      ),
    log: (message) => logMessage(tx, actor.personId, message),
    enqueue: (messageId, message) =>
      deps.mail.enqueue(
        messageMail.key({ messageId, personId: message.recipientId }),
        message,
      ),
    queueLetters: (messageId) => deps.mail.queueLetters(messageId),
  };
}

/** The port of a messaging write: its clock and transaction. */
function port<Tx>(
  deps: MessagingDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
) {
  return {
    now: () => new Date(),
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      messagingWrite(deps, actor, (tx) => work(transaction(tx))),
  };
}

function listTemplates(
  deps: MessagingDeps,
  actor: Actor,
  query: UseCaseInput<typeof listMailTemplates>,
) {
  return listMailTemplates(query, capabilities(actor).canListTemplates, () =>
    deps.db.readClient("messaging").mailTemplate.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
    }),
  );
}

function changeTemplate(
  deps: MessagingDeps,
  actor: Actor,
  command: MailTemplateCommand,
) {
  return changeMailTemplate<MailTemplate>(
    command,
    capabilities(actor),
    port(deps, actor, templates),
  );
}

function queue(
  deps: MessagingDeps,
  actor: Actor,
  command: QueueMailMessageCommand,
) {
  return queueMailMessage(
    command,
    actor,
    port(deps, actor, (tx) => messages(deps, actor, tx)),
  );
}

/** The job that prints the letters of a message. */
export const createLetterWriter =
  (db: Database, access: Access, people: MailRecipientSource) =>
  (messageId: string) =>
    writeLetters(messageId, {
      async pending(id) {
        const message = await db.readOwned("messaging", (tx) =>
          tx.sentMessage.findFirst({
            where: { id, letterFile: null },
            include: { recipients: { select: { personId: true } } },
          }),
        );
        return (
          message && {
            ...message,
            recipientIds: message.recipients.map(({ personId }) => personId),
          }
        );
      },
      eligibleRecipients: async (senderId) =>
        people.recipients(
          {
            personId: senderId,
            rights: await access.resolve(senderId),
            simulation: false,
          },
          {
            name: listRecipients,
            filter: {},
            letters: true,
          },
        ),
      async print(letters) {
        const { name } = await db
          .readClient("messaging")
          .settings.findFirstOrThrow({ select: { name: true } });
        const date = letterDate.format(systemClock.now());
        return printLetters(letters, { parish: name, date });
      },
      store: (messageId, content, recipientIds) =>
        db.writeOwned("messaging", null, async (tx) => {
          const left = await tx.sentMessageRecipient.count({
            where: { messageId, personId: { in: recipientIds } },
          });
          const message = await tx.sentMessage.findUnique({
            where: { id: messageId },
            select: { id: true },
          });
          if (!message || left < recipientIds.length) return false;
          await tx.letterFile.create({ data: { messageId, content } });
          return true;
        }),
    });

export function createMessagingUseCases(
  ...[db, auth, access, people, mail]: MessagingInjections
) {
  const deps: MessagingDeps = { db, auth, access, people, mail };
  return {
    recipients: (
      actor: Actor,
      query: UseCaseInput<typeof listEligibleRecipients>,
    ) =>
      listEligibleRecipients(query, ({ viewId, channel, ...filter }) =>
        people.recipients(actor, {
          name: listRecipients,
          filter,
          viewId,
          letters: channel === "LETTER",
        }),
      ),
    preview: (actor: Actor, query: UseCaseInput<typeof previewMessage>) =>
      previewMessage(query, eligible(people, actor)),
    deliveryStatus: (
      actor: Actor,
      query: UseCaseInput<typeof getMailDeliveryStatus>,
    ) =>
      getMailDeliveryStatus(
        query,
        capabilities(actor).canSeeDeliveryStatus,
        (since) => mail.countFailures(since),
        new Date(),
      ),
    templates: (actor: Actor, query: UseCaseInput<typeof listMailTemplates>) =>
      listTemplates(deps, actor, query),
    changeTemplate: (actor: Actor, command: MailTemplateCommand) =>
      changeTemplate(deps, actor, command),
    queue: (actor: Actor, command: QueueMailMessageCommand) =>
      queue(deps, actor, command),
    letters: (actor: Actor, command: QueueLettersCommand) =>
      queueLetters(
        command,
        actor,
        port(deps, actor, (tx) => messages(deps, actor, tx)),
      ),
  };
}
export type MessagingUseCases = ReturnType<typeof createMessagingUseCases>;
