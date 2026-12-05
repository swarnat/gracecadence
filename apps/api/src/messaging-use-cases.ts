import type {
  MailTemplateCommand,
  MessagingQuery,
  QueueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import type { MailTemplate } from "@prisma/client";
import type { Actor } from "./access";

export const MESSAGING_USE_CASES = Symbol("messaging use cases");
export interface MessagingUseCases {
  recipients(
    actor: Actor,
    filter: Extract<
      MessagingQuery,
      { name: "mail-recipients.list.v1" }
    >["filter"],
  ): Promise<
    { id: string; firstName: string; lastName: string; email: string }[]
  >;
  deliveryStatus(actor: Actor): Promise<{ failedLast24Hours: number }>;
  templates(actor: Actor): Promise<MailTemplate[]>;
  changeTemplate(
    actor: Actor,
    command: MailTemplateCommand,
  ): Promise<MailTemplate>;
  queue(
    actor: Actor,
    command: QueueMailMessageCommand,
  ): Promise<{ count: number }>;
}
