import {
  countUnreadNotifications,
  listNotifications,
  listNotificationSettings,
  markNotificationsRead,
  updateNotificationSetting,
  type NotificationReads,
} from "@gemeinde/backend/notifications";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  NotificationsListQuery,
  NotificationsMarkReadCommand,
  NotificationsUpdateSettingCommand,
} from "@gemeinde/contracts/notifications";
import { systemClock, type Clock } from "@gemeinde/foundation";
import type { NotificationDatabase, NotificationPorts, Tx } from "./ports";
import { notificationReads } from "./records";

export function createNotificationUseCases(
  db: NotificationDatabase,
  ports: NotificationPorts,
) {
  const read = <T>(work: (reads: NotificationReads & Clock) => Promise<T>) =>
    db.readOwned("notifications", (tx) =>
      work({ ...systemClock, ...notificationReads(tx, ports) }),
    );
  const write = (actor: AccountActor, work: (tx: Tx) => Promise<unknown>) =>
    db.writeOwned(
      "notifications",
      actor.personId,
      async (tx) => {
        await work(tx);
      },
      ports.verify(actor),
    );
  return {
    list: (actor: AccountActor, query: NotificationsListQuery) =>
      read((reads) => listNotifications(actor, query, reads)),
    countUnread: (actor: AccountActor) =>
      read((reads) => countUnreadNotifications(actor, reads)),
    markRead: (actor: AccountActor, command: NotificationsMarkReadCommand) =>
      markNotificationsRead(actor, command, {
        ...systemClock,
        markRead: (personId, ids, readAt) =>
          write(actor, ({ notification }) => {
            const among = ids && { in: [...ids] };
            return notification.updateMany({
              where: {
                personId,
                readAt: null,
                ...(among && { OR: [{ id: among }, { subjectId: among }] }),
              },
              data: { readAt },
            });
          }),
      }),
    listSettings: (actor: AccountActor) =>
      listNotificationSettings(actor, {
        settings: (personId) =>
          db.readOwned("notifications", ({ notificationPreference }) =>
            notificationPreference.findMany({
              where: { personId },
              select: { category: true, mail: true, push: true },
            }),
          ),
      }),
    updateSetting: (
      actor: AccountActor,
      command: NotificationsUpdateSettingCommand,
    ) =>
      updateNotificationSetting(actor, command, {
        saveSetting: (personId, { category, mail, push }) =>
          write(actor, ({ notificationPreference }) =>
            notificationPreference.upsert({
              where: { personId_category: { personId, category } },
              create: { personId, category, mail, push },
              update: { mail, push },
            }),
          ),
      }),
  };
}
export type NotificationUseCases = ReturnType<
  typeof createNotificationUseCases
>;
