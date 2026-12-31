import {
  notificationsCountUnreadQuery,
  notificationsListDevicesQuery,
  notificationsListQuery,
  notificationsListSettingsQuery,
  notificationsMarkReadCommand,
  notificationsSubscribePushCommand,
  notificationsUnsubscribePushCommand,
  notificationsUpdateSettingCommand,
} from "@gemeinde/contracts/notifications";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import {
  createNotificationMails,
  createNotifier,
  type NotificationMails,
} from "../infrastructure/notifications/delivery";
import {
  createPushUseCases,
  type PushUseCases,
} from "../infrastructure/notifications/devices";
import { createPushService } from "../infrastructure/notifications/push-service";
import {
  createNotificationUseCases,
  type NotificationUseCases,
} from "../infrastructure/notifications/notifications";
import {
  createNotificationDisclosure,
  createNotificationErasure,
} from "../infrastructure/notifications/person-data";
import type { NotificationPorts } from "../infrastructure/notifications/ports";
import { Mail } from "../mail";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import {
  NOTIFICATION_SOURCES,
  NOTIFIER,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";

const NOTIFICATION_SOURCE_LIST = Symbol("notification source list");
const NOTIFICATION_PORTS = Symbol("notification ports");
const NOTIFICATION_MAILS = Symbol("notification mails");
const PUSH_SERVICE = Symbol("push service");
const PUSH_USE_CASES = Symbol("push use cases");
const NOTIFICATION_USE_CASES = Symbol("notification use cases");
export const NOTIFICATION_OPERATIONS = Symbol("notification operations");

function notificationOperations({
  notifications,
  push,
}: {
  notifications: NotificationUseCases;
  push: PushUseCases;
}) {
  return {
    commands: [
      operation(notificationsMarkReadCommand, notifications.markRead),
      operation(notificationsUpdateSettingCommand, notifications.updateSetting),
      operation(notificationsSubscribePushCommand, push.subscribe),
      operation(notificationsUnsubscribePushCommand, push.unsubscribe),
    ],
    queries: [
      operation(notificationsListQuery, notifications.list),
      operation(notificationsCountUnreadQuery, notifications.countUnread),
      operation(notificationsListSettingsQuery, notifications.listSettings),
      operation(notificationsListDevicesQuery, push.list),
    ],
  };
}
export type NotificationOperations = ReturnType<typeof notificationOperations>;

export const notificationProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.notifications,
    inject: [Database],
    useFactory: createNotificationDisclosure,
  },
  {
    provide: PERSON_ERASURE.notifications,
    inject: [Database],
    useFactory: createNotificationErasure,
  },
  { provide: NOTIFIER, inject: [Database, Mail], useFactory: createNotifier },
  recordProvider(
    NOTIFICATION_SOURCE_LIST,
    NOTIFICATION_SOURCES,
    (sources: NotificationPorts["sources"]) => sources,
  ),
  {
    provide: NOTIFICATION_PORTS,
    inject: [NOTIFICATION_SOURCE_LIST, Auth, Access],
    useFactory: (
      sources: NotificationPorts["sources"],
      auth: Auth,
      access: Access,
    ): NotificationPorts => ({
      sources,
      verify: (actor) => verifyWriteActor(auth, access, actor),
    }),
  },
  {
    provide: NOTIFICATION_MAILS,
    inject: [Database, Mail, NOTIFICATION_PORTS],
    useFactory: createNotificationMails,
  },
  {
    provide: Symbol("notification jobs"),
    inject: [Mail, NOTIFICATION_MAILS, PUSH_USE_CASES],
    useFactory: (mail: Mail, mails: NotificationMails, push: PushUseCases) => ({
      async onApplicationBootstrap() {
        await mail.notificationMails(mails.single);
        await mail.notificationPushes(push.push);
        await mail.dailyNotificationDigest(mails.digests);
      },
    }),
  },
  {
    provide: PUSH_SERVICE,
    inject: [AppConfig],
    useFactory: (config: AppConfig) =>
      createPushService(() => {
        const { PUSH_PRIVATE_KEY, APP_URL, MAIL_FROM } = config.env;
        return {
          privateKey: PUSH_PRIVATE_KEY,
          // Push services accept no local address as a contact.
          subject: APP_URL.startsWith("https:")
            ? APP_URL
            : "mailto:" + MAIL_FROM,
        };
      }),
  },
  {
    provide: PUSH_USE_CASES,
    inject: [Database, NOTIFICATION_PORTS, PUSH_SERVICE],
    useFactory: createPushUseCases,
  },
  {
    provide: NOTIFICATION_USE_CASES,
    inject: [Database, NOTIFICATION_PORTS],
    useFactory: createNotificationUseCases,
  },
  recordProvider(
    NOTIFICATION_OPERATIONS,
    { notifications: NOTIFICATION_USE_CASES, push: PUSH_USE_CASES },
    notificationOperations,
  ),
];
