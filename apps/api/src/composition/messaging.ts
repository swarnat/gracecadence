import {
  mailDeliveryGetStatusQuery,
  mailRecipientsListQuery,
  mailTemplatesArchiveCommand,
  mailTemplatesCreateCommand,
  mailTemplatesListQuery,
  mailTemplatesRestoreCommand,
  mailTemplatesUpdateCommand,
  queueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createMessagingUseCases,
  type MessagingUseCases,
} from "../infrastructure/messaging/use-cases";
import { Mail } from "../mail";
import { recordProvider } from "./record-provider";
import { PEOPLE_QUERIES } from "./tokens";

const MESSAGING_USE_CASES = Symbol("messaging use cases");
export const MESSAGING_OPERATIONS = Symbol("messaging operations");

function messagingOperations({ messaging }: { messaging: MessagingUseCases }) {
  return {
    commands: [
      operation(mailTemplatesCreateCommand, messaging.changeTemplate),
      operation(mailTemplatesUpdateCommand, messaging.changeTemplate),
      operation(mailTemplatesArchiveCommand, messaging.changeTemplate),
      operation(mailTemplatesRestoreCommand, messaging.changeTemplate),
      operation(queueMailMessageCommand, messaging.queue),
    ],
    queries: [
      operation(mailTemplatesListQuery, messaging.templates),
      operation(mailRecipientsListQuery, messaging.recipients),
      operation(mailDeliveryGetStatusQuery, messaging.deliveryStatus),
    ],
  };
}
export type MessagingOperations = ReturnType<typeof messagingOperations>;

export const messagingProviders: Provider[] = [
  {
    provide: MESSAGING_USE_CASES,
    inject: [Database, Auth, Access, PEOPLE_QUERIES, Mail],
    useFactory: createMessagingUseCases,
  },
  recordProvider(
    MESSAGING_OPERATIONS,
    { messaging: MESSAGING_USE_CASES },
    messagingOperations,
  ),
];
