import { z } from "zod";
import { personLabel } from "./people.js";
import { id, instant, longText, name } from "./scalars.js";

const archiveDate = instant.nullable();

export const mailTemplateInput = z.object({
  name,
  subject: name,
  text: longText.min(1),
});
export const mailTemplate = mailTemplateInput.extend({
  id,
  archivedAt: archiveDate,
});
export const messageInput = z.object({
  personIds: z.array(id).max(500).optional(),
  groupId: id.optional(),
  subject: name.optional(),
  text: longText.min(1).optional(),
  templateId: id.optional(),
});
export const recipient = personLabel.extend({ email: z.string() });
export const recipientsQuery = z.object({
  groupId: id.optional(),
  q: z.string().max(200).optional(),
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
export const messagingQueries = z.discriminatedUnion("name", [
  mailTemplatesListQuery,
  mailRecipientsListQuery,
  mailDeliveryGetStatusQuery,
]);

export type MailTemplateCommand = z.infer<typeof mailTemplateCommand>;
export type MailTemplateInput = z.infer<typeof mailTemplateInput>;
export type QueueMailMessageCommand = z.infer<typeof queueMailMessageCommand>;
export type MessagingQuery = z.infer<typeof messagingQueries>;
