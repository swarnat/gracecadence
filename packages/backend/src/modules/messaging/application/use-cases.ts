import {
  mailTemplateCommand,
  type MailTemplateCommand,
  type MailTemplateInput,
  type MessagingQuery,
} from "@gemeinde/contracts/messaging";
import {
  assertWritable,
  days,
  parseInput,
  requireAllowed,
} from "@gemeinde/foundation";
import type { Recipient } from "../domain/recipient.js";

type Query<Name extends MessagingQuery["name"]> = Extract<
  MessagingQuery,
  { name: Name }
>;
type WriteActor = { simulation: boolean };
type Transaction<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
export interface TemplateTransaction<View> {
  create(input: MailTemplateInput): Promise<View>;
  update(id: string, input: MailTemplateInput): Promise<View>;
  setArchivedAt(id: string, at: Date | null): Promise<View>;
}
export async function changeMailTemplate<View>(
  command: MailTemplateCommand,
  actor: WriteActor & { canManageTemplates: boolean },
  port: Transaction<TemplateTransaction<View>> & { now(): Date },
) {
  assertWritable(actor);
  requireAllowed(actor.canManageTemplates);
  const request = parseInput(mailTemplateCommand, command);
  return port.inTransaction((tx) => {
    switch (request.name) {
      case "mail-templates.create.v1":
        return tx.create(request.input);
      case "mail-templates.update.v1":
        return tx.update(request.templateId, request.input);
      case "mail-templates.archive.v1":
        return tx.setArchivedAt(request.templateId, port.now());
      case "mail-templates.restore.v1":
        return tx.setArchivedAt(request.templateId, null);
    }
  });
}

export async function getMailDeliveryStatus(
  _query: Query<"mail-delivery.get-status.v1">,
  canManage: boolean,
  countFailures: (since: Date) => Promise<number>,
  now: Date,
) {
  requireAllowed(canManage);
  return {
    failedLast24Hours: await countFailures(new Date(+now - days(1))),
  };
}

export function listMailTemplates<View>(
  _query: Query<"mail-templates.list.v1">,
  mayList: boolean,
  list: () => Promise<View[]>,
) {
  requireAllowed(mayList);
  return list();
}

export async function listEligibleRecipients(
  query: Query<"mail-recipients.list.v1">,
  find: (filter: typeof query.filter) => Promise<Recipient[]>,
) {
  return (await find(query.filter)).map(
    ({ id, firstName, lastName, email, fields }) => ({
      id,
      firstName,
      lastName,
      email,
      hasAddress: !!fields.address,
    }),
  );
}
