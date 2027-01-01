import {
  maxRecipients,
  queueLettersCommand,
  queueMailMessageCommand,
  type MessageChannel,
  type MessagePreview,
  type MessagingQuery,
  type QueueLettersCommand,
  type QueueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import { assertWritable, parseInput, UseCaseError } from "@gemeinde/foundation";
import {
  addressLines,
  recipientFields,
  type Recipient,
} from "../domain/recipient.js";
import { fillTemplate, missingFields } from "../domain/template.js";

type WriteActor = { simulation: boolean };
type Template = { subject: string; text: string };
type Selection = { channel: MessageChannel; groupId?: string };

export interface MessageTransaction {
  loadTemplate(id: string): Promise<Template | null>;
  eligibleRecipients(selection: Selection): Promise<Recipient[]>;
  reserveQuota(count: number): Promise<void>;
  /** Writes the log and returns the id of the message. */
  log(
    message: Template & { channel: MessageChannel; recipientIds: string[] },
  ): Promise<string>;
  enqueue(
    messageId: string,
    message: Template & { to: string; recipientId: string },
  ): Promise<void>;
  /** Calls `writeLetters` after the transaction. */
  queueLetters(messageId: string): Promise<void>;
}
interface MessageWrites {
  inTransaction<T>(work: (tx: MessageTransaction) => Promise<T>): Promise<T>;
}

/** Everybody who was chosen, or everybody eligible if nobody was. */
async function chosenRecipients(
  tx: MessageTransaction,
  selection: Selection,
  personIds: readonly string[] = [],
) {
  const eligible = await tx.eligibleRecipients(selection);
  const ids = new Set(personIds);
  const recipients = ids.size
    ? eligible.filter(({ id }) => ids.has(id))
    : eligible;
  if (!recipients.length || (ids.size && recipients.length !== ids.size))
    throw UseCaseError.forbidden(
      "Die Empfängerauswahl enthält keine oder unzulässige Personen.",
    );
  if (recipients.length > maxRecipients)
    throw UseCaseError.invalid(
      `Maximal ${maxRecipients} Empfänger je Nachricht.`,
    );
  await tx.reserveQuota(recipients.length);
  return recipients;
}
const idsOf = (recipients: readonly Recipient[]) =>
  recipients.map(({ id }) => id);

const filled = ({ subject, text }: Template, recipient: Recipient) => {
  const fields = recipientFields(recipient);
  return {
    subject: fillTemplate(subject, fields),
    text: fillTemplate(text, fields),
  };
};

export function queueMailMessage(
  command: QueueMailMessageCommand,
  actor: WriteActor,
  port: MessageWrites,
) {
  assertWritable(actor);
  const { input } = parseInput(queueMailMessageCommand, command);
  return port.inTransaction(async (tx) => {
    const template = input.templateId
      ? await tx.loadTemplate(input.templateId)
      : null;
    if (input.templateId && !template) throw UseCaseError.notFound();
    const subject = input.subject ?? template?.subject;
    const text = input.text ?? template?.text;
    if (!subject || !text || (!input.groupId && !input.personIds?.length))
      throw UseCaseError.invalid(
        "Empfänger, Betreff und Text werden benötigt.",
      );

    const { groupId, personIds } = input;
    const channel = "EMAIL";
    const recipients = await chosenRecipients(
      tx,
      { channel, groupId },
      personIds,
    );
    const recipientIds = idsOf(recipients);
    const id = await tx.log({ channel, subject, text, recipientIds });
    for (const person of recipients)
      if (person.email)
        await tx.enqueue(id, {
          to: person.email,
          recipientId: person.id,
          ...filled({ subject, text }, person),
        });
    return { count: recipients.length };
  });
}

export function queueLetters(
  command: QueueLettersCommand,
  actor: WriteActor,
  port: MessageWrites,
) {
  assertWritable(actor);
  const { input } = parseInput(queueLettersCommand, command);
  const { personIds, subject, text } = input;
  return port.inTransaction(async (tx) => {
    const channel = "LETTER";
    const recipients = await chosenRecipients(tx, { channel }, personIds);
    const recipientIds = idsOf(recipients);
    const id = await tx.log({ channel, subject, text, recipientIds });
    await tx.queueLetters(id);
    return { id };
  });
}

/** Shows what one person would get, without sending anything. */
export async function previewMessage(
  { input }: Extract<MessagingQuery, { name: "mail-messages.preview.v1" }>,
  eligibleRecipients: MessageTransaction["eligibleRecipients"],
): Promise<MessagePreview> {
  const { channel, personId, ...template } = input;
  const recipient = (await eligibleRecipients({ channel })).find(
    ({ id }) => id === personId,
  );
  if (!recipient) throw UseCaseError.notFound();
  const { email, fields } = recipient;
  return {
    to:
      channel === "EMAIL"
        ? email
        : addressLines(fields.address).join("\n") || null,
    ...filled(template, recipient),
    missing: missingFields(
      [template.subject, template.text],
      recipientFields(recipient),
    ),
  };
}

export type Letter = { address: string[]; subject: string; text: string };

/**
 * Prints the letters of a message into one file. Repeating it changes
 * nothing. The sender's rights apply as of now, so somebody whom the sender
 * may not address any more gets none. A file never outlives the erasure of
 * somebody in it: it is printed anew if a recipient went away meanwhile.
 */
export async function writeLetters(
  messageId: string,
  port: {
    /** Null once the file exists or the message is gone. */
    pending(
      id: string,
    ): Promise<
      (Template & { senderId: string; recipientIds: string[] }) | null
    >;
    eligibleRecipients(senderId: string): Promise<Recipient[]>;
    print(letters: Letter[]): Promise<Uint8Array<ArrayBuffer>>;
    /**
     * Checks in the transaction of the write that the message still has all
     * these recipients. Stores nothing and returns false if it does not.
     */
    store(
      messageId: string,
      file: Uint8Array<ArrayBuffer>,
      recipientIds: string[],
    ): Promise<boolean>;
  },
) {
  const message = await port.pending(messageId);
  if (!message) return;
  const ids = new Set(message.recipientIds);
  const eligible = await port.eligibleRecipients(message.senderId);
  const recipients = eligible.filter(({ id }) => ids.has(id));
  const letters = recipients.map((person): Letter => ({
    address: [
      `${person.firstName} ${person.lastName}`,
      ...addressLines(person.fields.address),
    ],
    ...filled(message, person),
  }));
  const file = await port.print(letters);
  const printed = recipients.map(({ id }) => id);
  if (!(await port.store(messageId, file, printed)))
    await writeLetters(messageId, port);
}
