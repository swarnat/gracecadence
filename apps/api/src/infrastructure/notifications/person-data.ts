import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { NotificationDatabase } from "./ports";

export const createNotificationErasure =
  (db: NotificationDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("notifications", async (tx) => {
      const where = { personId: { in: personIds } };
      await tx.notification.deleteMany({ where });
      await tx.notificationPreference.deleteMany({ where });
      await tx.pushSubscription.deleteMany({ where });
    });

export const createNotificationDisclosure =
  (
    db: NotificationDatabase,
  ): DisclosureOf<"notifications" | "notificationSettings" | "pushDevices"> =>
  (personIds) =>
    db.readOwned("notifications", async (tx) => {
      const where = { personId: { in: personIds } };
      const [notifications, settings, devices] = await Promise.all([
        tx.notification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
        tx.notificationPreference.findMany({
          where,
          orderBy: { category: "asc" },
        }),
        tx.pushSubscription.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
      ]);
      return {
        notifications: notifications.map(({ category, createdAt, readAt }) => ({
          category,
          createdAt: createdAt.toISOString(),
          readAt: readAt?.toISOString() ?? null,
        })),
        notificationSettings: settings.map(({ category, mail, push }) => ({
          category,
          mail,
          push,
        })),
        pushDevices: devices.map(({ createdAt }) => ({
          createdAt: createdAt.toISOString(),
        })),
      };
    });
