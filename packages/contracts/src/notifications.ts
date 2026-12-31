import { z } from "zod";
import { archiveDate, id, instant, revision } from "./scalars.js";

/** What a notification is about. */
export const notificationCategory = z.enum(["POST"]);
/** When a person gets a mail about it; the app shows it at once in any case. */
export const notificationMail = z.enum([
  "IMMEDIATE",
  "DAILY",
  "WEEKLY",
  "NEVER",
]);
/** What holds until somebody chooses something else. */
export const defaultNotificationMail: Record<
  NotificationCategory,
  NotificationMail
> = { POST: "DAILY" };

/** A record as its reader may see it right now. */
export const notificationSubject = z.object({
  id,
  title: z.string(),
  /** Where it belongs, for example the name of the group. */
  detail: z.string(),
  /** Page of the web app that shows it. */
  path: z.string(),
});
export const notification = notificationSubject.extend({
  category: notificationCategory,
  createdAt: instant,
  readAt: archiveDate,
});
export const notificationPage = z.object({
  notifications: notification.array(),
  hasMore: z.boolean(),
});
export const notificationsFilter = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const notificationSetting = z.object({
  category: notificationCategory,
  mail: notificationMail,
});
export const notificationsReadInput = z.object({
  /** Notifications or the records they are about; all without a list. */
  ids: id.array().min(1).max(100).optional(),
});

/**
 * Marks own notifications as read, also by the records they are about. Unknown
 * ids are ignored. Needs only an account. One transaction.
 */
export const notificationsMarkReadCommand = z.object({
  name: z.literal("notifications.mark-read.v1"),
  input: notificationsReadInput,
});
/** Chooses when mails about a category arrive. Needs only an account. */
export const notificationsUpdateSettingCommand = z.object({
  name: z.literal("notifications.update-setting.v1"),
  input: notificationSetting,
});
/**
 * Own notifications, latest first. The rights are checked again: whoever may
 * not read the record any more sees neither the notification nor its title.
 */
export const notificationsListQuery = z.object({
  name: z.literal("notifications.list.v1"),
  filter: notificationsFilter,
});
/** Number of own unread notifications under the rules of the list. */
export const notificationsCountUnreadQuery = z.object({
  name: z.literal("notifications.count-unread.v1"),
});
/** The own setting of every category. */
export const notificationsListSettingsQuery = z.object({
  name: z.literal("notifications.list-settings.v1"),
});

/** Tells people about a record of another module. */
export const notice = z.object({
  category: notificationCategory,
  subjectId: id,
  /** A higher version tells them again; the same one never does. */
  version: revision,
  personIds: id.array(),
});
/** Offered to other modules; joins their transaction. */
export type Notifier = { notify(notice: Notice): Promise<void> };
/** The module of a category says what a person may see of its records. */
export type NotificationSource = {
  describe(
    personId: string,
    subjectIds: readonly string[],
  ): Promise<NotificationSubject[]>;
};

export type Notice = z.infer<typeof notice>;
export type Notification = z.infer<typeof notification>;
export type NotificationCategory = z.infer<typeof notificationCategory>;
export type NotificationMail = z.infer<typeof notificationMail>;
export type NotificationPage = z.infer<typeof notificationPage>;
export type NotificationSetting = z.infer<typeof notificationSetting>;
export type NotificationSubject = z.infer<typeof notificationSubject>;
export type NotificationsListQuery = z.infer<typeof notificationsListQuery>;
export type NotificationsMarkReadCommand = z.infer<
  typeof notificationsMarkReadCommand
>;
export type NotificationsUpdateSettingCommand = z.infer<
  typeof notificationsUpdateSettingCommand
>;
