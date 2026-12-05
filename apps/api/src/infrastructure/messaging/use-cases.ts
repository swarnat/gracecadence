import { randomUUID } from "node:crypto";
import {
  changeMailTemplate,
  getMailDeliveryStatus,
  listEligibleRecipients,
  listMailTemplates,
  queueMailMessage,
  type TemplateTransaction,
  type MessageTransaction,
} from "@gemeinde/backend/messaging";
import type { MailTemplate, Prisma } from "@prisma/client";
import { allows, scopesFor, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import type { MessagingUseCases } from "../../messaging-use-cases";
import type { PeopleQueries } from "../../people-query";
import { verifyWriteActor } from "../../security";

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

export function createMessagingUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  people: PeopleQueries,
  mail: Mail,
): MessagingUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      now: () => new Date(),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "messaging",
          actor.personId,
          (tx) => work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  return {
    recipients(actor, filter) {
      return listEligibleRecipients(
        { name: "mail-recipients.list.v1", filter },
        ({ groupId, q }) => people.recipients(actor, groupId, q),
      );
    },
    deliveryStatus(actor) {
      return getMailDeliveryStatus(
        { name: "mail-delivery.get-status.v1" },
        allows(actor.rights, "settings.manage"),
        (since) => mail.countFailures(since),
        new Date(),
      );
    },
    templates(actor) {
      const mayList =
        scopesFor(actor, "mail.send").length > 0 ||
        allows(actor.rights, "mail.template.manage");
      return listMailTemplates(
        { name: "mail-templates.list.v1" },
        mayList,
        () =>
          db.readClient("messaging").mailTemplate.findMany({
            where: { archivedAt: null },
            orderBy: { name: "asc" },
          }),
      );
    },
    changeTemplate(actor, command) {
      return changeMailTemplate<MailTemplate>(
        command,
        {
          simulation: actor.simulation,
          canManageTemplates: allows(actor.rights, "mail.template.manage"),
        },
        port(actor, templates),
      );
    },
    queue(actor, command) {
      const operation = randomUUID();
      return queueMailMessage(
        command,
        actor,
        port<MessageTransaction>(actor, (tx) => ({
          loadTemplate: (id) =>
            tx.mailTemplate.findFirst({
              where: { id, archivedAt: null },
              select: { subject: true, text: true },
            }),
          eligibleRecipients: (groupId) => people.recipients(actor, groupId),
          reserveQuota: (count) =>
            auth.rateLimit(
              "mail-recipients:" + actor.personId,
              1000,
              3600000,
              count,
            ),
          enqueue: (message) =>
            mail.enqueue(
              "message:" + operation + ":" + message.recipientId,
              message,
            ),
        })),
      );
    },
  };
}
