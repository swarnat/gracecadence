import { randomUUID } from "node:crypto";
import {
  changeMailTemplate,
  getMailDeliveryStatus,
  listEligibleRecipients,
  listMailTemplates,
  messagingActor,
  queueMailMessage,
  type MessageTransaction,
  type TemplateTransaction,
} from "@gemeinde/backend/messaging";
import type {
  MailTemplateCommand,
  QueueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import { hour } from "@gemeinde/foundation";
import type { MailTemplate, Prisma } from "@prisma/client";
import { principal, scopesFor, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import type { MessagingUseCases } from "../../messaging-use-cases";
import type { PeopleQueries } from "../../people-query";
import type { WriteDeps } from "../write-transaction";
import { messagingWrite } from "./write";

interface MessagingDeps extends WriteDeps {
  readonly people: PeopleQueries;
  readonly mail: Mail;
}
type MessagingInjections = [
  db: Database,
  auth: Auth,
  access: Access,
  people: PeopleQueries,
  mail: Mail,
];
/** Mails one person may queue per hour. */
const recipientQuota = 1000;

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
  const operation = randomUUID();
  return {
    loadTemplate: (id) =>
      tx.mailTemplate.findFirst({
        where: { id, archivedAt: null },
        select: { subject: true, text: true },
      }),
    eligibleRecipients: (groupId) => deps.people.recipients(actor, groupId),
    reserveQuota: (count) =>
      deps.auth.rateLimit(
        "mail-recipients:" + actor.personId,
        recipientQuota,
        hour,
        count,
      ),
    enqueue: (message) =>
      deps.mail.enqueue(
        "message:" + operation + ":" + message.recipientId,
        message,
      ),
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

function listTemplates(deps: MessagingDeps, actor: Actor) {
  return listMailTemplates(
    { name: "mail-templates.list.v1" },
    capabilities(actor).canListTemplates,
    () =>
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

export function createMessagingUseCases(
  ...[db, auth, access, people, mail]: MessagingInjections
): MessagingUseCases {
  const deps: MessagingDeps = { db, auth, access, people, mail };
  return {
    recipients: (actor, filter) =>
      listEligibleRecipients(
        { name: "mail-recipients.list.v1", filter },
        ({ groupId, q }) => people.recipients(actor, groupId, q),
      ),
    deliveryStatus: (actor) =>
      getMailDeliveryStatus(
        { name: "mail-delivery.get-status.v1" },
        capabilities(actor).canSeeDeliveryStatus,
        (since) => mail.countFailures(since),
        new Date(),
      ),
    templates: (actor) => listTemplates(deps, actor),
    changeTemplate: (actor, command) => changeTemplate(deps, actor, command),
    queue: (actor, command) => queue(deps, actor, command),
  };
}
