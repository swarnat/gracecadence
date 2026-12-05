import {
  mailTemplateCommand,
  queueMailMessageCommand,
  type MailTemplateCommand,
  type MailTemplateInput,
  type MessagingQuery,
  type QueueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import { UseCaseError } from "@gemeinde/foundation";
import { fillTemplate } from "../domain/template.js";

type Query<Name extends MessagingQuery["name"]> = Extract<
  MessagingQuery,
  { name: Name }
>;
type WriteActor = { simulation: boolean };
type Template = { subject: string; text: string };
type Transaction<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
type Recipient = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};
type RecipientWithFields = Recipient & {
  fields: Record<string, string | null | undefined>;
};

export interface TemplateTransaction<View> {
  create(input: MailTemplateInput): Promise<View>;
  update(id: string, input: MailTemplateInput): Promise<View>;
  setArchivedAt(id: string, at: Date | null): Promise<View>;
}
export interface MessageTransaction {
  loadTemplate(id: string): Promise<Template | null>;
  eligibleRecipients(groupId?: string): Promise<RecipientWithFields[]>;
  reserveQuota(count: number): Promise<void>;
  enqueue(
    message: Template & { to: string; recipientId: string },
  ): Promise<void>;
}

function assertWrite(actor: WriteActor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}

export async function changeMailTemplate<View>(
  command: MailTemplateCommand,
  actor: WriteActor & { canManageTemplates: boolean },
  port: Transaction<TemplateTransaction<View>> & { now(): Date },
) {
  assertWrite(actor);
  if (!actor.canManageTemplates)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  const parsed = mailTemplateCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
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

export async function queueMailMessage(
  command: QueueMailMessageCommand,
  actor: WriteActor,
  port: Transaction<MessageTransaction>,
) {
  assertWrite(actor);
  const parsed = queueMailMessageCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const input = parsed.data.input;
  return port.inTransaction(async (tx) => {
    const template = input.templateId
      ? await tx.loadTemplate(input.templateId)
      : null;
    if (input.templateId && !template)
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    const subject = input.subject ?? template?.subject;
    const text = input.text ?? template?.text;
    if (!subject || !text || (!input.groupId && !input.personIds?.length))
      throw new UseCaseError(
        "invalid",
        "Empfänger, Betreff und Text werden benötigt.",
      );

    const eligible = await tx.eligibleRecipients(input.groupId);
    const ids = new Set(input.personIds);
    const recipients = ids.size
      ? eligible.filter(({ id }) => ids.has(id))
      : eligible;
    if (!recipients.length || (ids.size && recipients.length !== ids.size))
      throw new UseCaseError(
        "forbidden",
        "Die Empfängerauswahl enthält keine oder unzulässige Personen.",
      );
    if (recipients.length > 500)
      throw new UseCaseError("invalid", "Maximal 500 Empfänger je Nachricht.");

    await tx.reserveQuota(recipients.length);
    for (const person of recipients) {
      const fields = {
        ...person.fields,
        Vorname: person.firstName,
        Nachname: person.lastName,
        Email: person.email,
      };
      await tx.enqueue({
        to: person.email,
        recipientId: person.id,
        subject: fillTemplate(subject, fields),
        text: fillTemplate(text, fields),
      });
    }
    return { count: recipients.length };
  });
}

export async function getMailDeliveryStatus(
  _query: Query<"mail-delivery.get-status.v1">,
  canManage: boolean,
  countFailures: (since: Date) => Promise<number>,
  now: Date,
) {
  if (!canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return {
    failedLast24Hours: await countFailures(new Date(+now - 86_400_000)),
  };
}

export function listMailTemplates<View>(
  _query: Query<"mail-templates.list.v1">,
  mayList: boolean,
  list: () => Promise<View[]>,
) {
  if (!mayList) throw new UseCaseError("forbidden", "Forbidden");
  return list();
}

export async function listEligibleRecipients(
  query: Query<"mail-recipients.list.v1">,
  find: (filter: typeof query.filter) => Promise<Recipient[]>,
) {
  return (await find(query.filter)).map(
    ({ id, firstName, lastName, email }) => ({
      id,
      firstName,
      lastName,
      email,
    }),
  );
}
