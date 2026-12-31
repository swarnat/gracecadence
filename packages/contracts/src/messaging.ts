import { z } from "zod";
import { personLabel } from "./people.js";
import { archiveDate, id, instant, longText, name } from "./scalars.js";

export const mailTemplateInput = z.object({
  name,
  subject: name,
  text: longText.min(1),
});
export const mailTemplate = mailTemplateInput.extend({
  id,
  archivedAt: archiveDate,
});
/** The most recipients of one message or batch of letters. */
export const maxRecipients = 500;
export const messageInput = z.object({
  personIds: z.array(id).max(maxRecipients).optional(),
  groupId: id.optional(),
  subject: name.optional(),
  text: longText.min(1).optional(),
  templateId: id.optional(),
});
/** Letters are printed, everything else is mailed. */
export const messageChannel = z.enum(["EMAIL", "LETTER"]);
export const recipient = personLabel.extend({
  email: z.string().nullable(),
  hasAddress: z.boolean(),
});
export const recipientsQuery = z.object({
  groupId: id.optional(),
  /** Name of a role in the group or in any visible one. */
  role: z.string().trim().max(150).optional(),
  /** An own saved view of the people list; applies in addition. */
  viewId: id.optional(),
  q: z.string().max(200).optional(),
  channel: messageChannel.optional(),
});

export const lettersInput = z.object({
  personIds: id.array().min(1).max(maxRecipients),
  subject: name,
  text: longText.min(1),
});
export const messagePreviewInput = z.object({
  channel: messageChannel,
  personId: id,
  subject: z.string().max(150),
  text: longText,
});
export const messagePreview = z.object({
  /** Mail address or postal address; null if the person has none. */
  to: z.string().nullable(),
  subject: z.string(),
  text: z.string(),
  /** Placeholders that stay empty, also because of the actor's rights. */
  missing: z.string().array(),
});

/** Days until the file with the letters is deleted. */
export const letterDays = 7;
/** Days until the log forgets a message. */
export const messageLogDays = 365;
export const deliveryState = z.enum(["WAITING", "SENT", "FAILED", "CANCELED"]);
export const sentMessage = z.object({
  id,
  channel: messageChannel,
  subject: z.string(),
  createdAt: instant,
  recipients: z.number().int(),
  /** Mails by the state of their delivery; empty for letters. */
  deliveries: z.partialRecord(deliveryState, z.number().int()),
  /** Whether the file with the letters can be downloaded; null for mails. */
  letters: z.enum(["WAITING", "READY", "DELETED"]).nullable(),
});
export const sentMessageDetails = z.object({
  id,
  text: z.string(),
  recipients: z
    .object({
      /** Null for people whom the actor may not see any more. */
      person: personLabel.nullable(),
      state: deliveryState.nullable(),
    })
    .array(),
});
export const sentMessagesQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional(),
});
export const sentMessageList = z.object({
  messages: sentMessage.array(),
  hasMore: z.boolean(),
});

export const mailTemplatesCreateCommand = z.object({
  name: z.literal("mail-templates.create.v1"),
  input: mailTemplateInput,
});
export const mailTemplatesUpdateCommand = z.object({
  name: z.literal("mail-templates.update.v1"),
  templateId: id,
  input: mailTemplateInput,
});
export const mailTemplatesArchiveCommand = z.object({
  name: z.literal("mail-templates.archive.v1"),
  templateId: id,
});
export const mailTemplatesRestoreCommand = z.object({
  name: z.literal("mail-templates.restore.v1"),
  templateId: id,
});
export const mailTemplateCommand = z.discriminatedUnion("name", [
  mailTemplatesCreateCommand,
  mailTemplatesUpdateCommand,
  mailTemplatesArchiveCommand,
  mailTemplatesRestoreCommand,
]);

export const queueMailMessageCommand = z.object({
  name: z.literal("mail-messages.queue.v1"),
  input: messageInput,
});

/**
 * Has letters printed into one PDF file by a job. Needs `mail.send` for every
 * recipient. Placeholders are filled with what the actor may see when the job
 * runs. Errors: `forbidden` for people who may not be addressed. One
 * transaction for the log and the job.
 */
export const queueLettersCommand = z.object({
  name: z.literal("letters.queue.v1"),
  input: lettersInput,
});

export const deliveryStatus = z.object({
  failedLast24Hours: z.number().int().min(0),
});

export const mailTemplatesListQuery = z.object({
  name: z.literal("mail-templates.list.v1"),
});
export const mailRecipientsListQuery = z.object({
  name: z.literal("mail-recipients.list.v1"),
  filter: recipientsQuery,
});
export const mailDeliveryGetStatusQuery = z.object({
  name: z.literal("mail-delivery.get-status.v1"),
});
/** Fills the placeholders for one person whom the actor may address. */
export const mailMessagesPreviewQuery = z.object({
  name: z.literal("mail-messages.preview.v1"),
  input: messagePreviewInput,
});
/** The messages and letters that the actor sent, the newest first. */
export const mailMessagesListQuery = z.object({
  name: z.literal("mail-messages.list.v1"),
  filter: sentMessagesQuery,
});
export const mailMessagesGetQuery = z.object({
  name: z.literal("mail-messages.get.v1"),
  messageId: id,
});
/** The file with letters of the actor; `not_found` once it is deleted. */
export const lettersGetFileQuery = z.object({
  name: z.literal("letters.get-file.v1"),
  messageId: id,
});
export const messagingQueries = z.discriminatedUnion("name", [
  mailTemplatesListQuery,
  mailRecipientsListQuery,
  mailDeliveryGetStatusQuery,
  mailMessagesPreviewQuery,
  mailMessagesListQuery,
  mailMessagesGetQuery,
  lettersGetFileQuery,
]);

export type MailTemplateCommand = z.infer<typeof mailTemplateCommand>;
export type MailTemplateInput = z.infer<typeof mailTemplateInput>;
export type QueueMailMessageCommand = z.infer<typeof queueMailMessageCommand>;
export type MessagingQuery = z.infer<typeof messagingQueries>;
export type QueueLettersCommand = z.infer<typeof queueLettersCommand>;
export type MessageChannel = z.infer<typeof messageChannel>;
export type DeliveryState = z.infer<typeof deliveryState>;
export type MessagePreview = z.infer<typeof messagePreview>;
export type SentMessage = z.infer<typeof sentMessage>;
export type SentMessageDetails = z.infer<typeof sentMessageDetails>;
