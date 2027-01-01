import {
  lettersGetFileQuery,
  mailDeliveryGetStatusQuery,
  mailMessagesGetQuery,
  mailMessagesListQuery,
  mailMessagesPreviewQuery,
  queueLettersCommand,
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
  createMessageCleanup,
  createMessageDisclosure,
  createMessageErasure,
  createMessageLog,
  type MessageLog,
} from "../infrastructure/messaging/log";
import {
  createLetterWriter,
  createMessagingUseCases,
  type MessagingUseCases,
} from "../infrastructure/messaging/use-cases";
import { Mail } from "../mail";
import { recordProvider } from "./record-provider";
import type { MailRecipientSource } from "../people-query";
import { PEOPLE_QUERIES, PERSON_DISCLOSURE, PERSON_ERASURE } from "./tokens";

const MESSAGE_LOG = Symbol("message log");
const MESSAGING_USE_CASES = Symbol("messaging use cases");
export const MESSAGING_OPERATIONS = Symbol("messaging operations");

function messagingOperations({
  messaging,
  log,
}: {
  messaging: MessagingUseCases;
  log: MessageLog;
}) {
  return {
    commands: [
      operation(mailTemplatesCreateCommand, messaging.changeTemplate),
      operation(mailTemplatesUpdateCommand, messaging.changeTemplate),
      operation(mailTemplatesArchiveCommand, messaging.changeTemplate),
      operation(mailTemplatesRestoreCommand, messaging.changeTemplate),
      operation(queueMailMessageCommand, messaging.queue),
      operation(queueLettersCommand, messaging.letters),
    ],
    queries: [
      operation(mailTemplatesListQuery, messaging.templates),
      operation(mailRecipientsListQuery, messaging.recipients),
      operation(mailDeliveryGetStatusQuery, messaging.deliveryStatus),
      operation(mailMessagesPreviewQuery, messaging.preview),
      operation(mailMessagesListQuery, log.list),
      operation(mailMessagesGetQuery, log.get),
      operation(lettersGetFileQuery, log.file),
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
  {
    provide: MESSAGE_LOG,
    inject: [Database, Mail],
    useFactory: createMessageLog,
  },
  {
    provide: PERSON_ERASURE.messages,
    inject: [Database, Mail],
    useFactory: createMessageErasure,
  },
  {
    provide: PERSON_DISCLOSURE.messages,
    inject: [Database],
    useFactory: createMessageDisclosure,
  },
  {
    provide: Symbol("message jobs"),
    inject: [Database, Access, PEOPLE_QUERIES, Mail],
    useFactory: (
      db: Database,
      access: Access,
      people: MailRecipientSource,
      mail: Mail,
    ) => ({
      async onApplicationBootstrap() {
        await mail.letters(createLetterWriter(db, access, people));
        await mail.dailyMessageCleanup(createMessageCleanup(db));
      },
    }),
  },
  recordProvider(
    MESSAGING_OPERATIONS,
    { messaging: MESSAGING_USE_CASES, log: MESSAGE_LOG },
    messagingOperations,
  ),
];
