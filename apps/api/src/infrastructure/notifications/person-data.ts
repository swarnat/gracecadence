import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { NotificationDatabase } from "./ports";

export const createNotificationErasure =
  (db: NotificationDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("notifications", async (tx) => {
      const where = { personId: { in: personIds } };
      await tx.notification.deleteMany({ where });
      await tx.notificationPreference.deleteMany({ where });
    });

export const createNotificationDisclosure =
  (
    db: NotificationDatabase,
  ): DisclosureOf<"notifications" | "notificationSettings"> =>
  (personIds) =>
    db.readOwned("notifications", async (tx) => {
      const where = { personId: { in: personIds } };
      const [notifications, settings] = await Promise.all([
        tx.notification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
        tx.notificationPreference.findMany({
          where,
          orderBy: { category: "asc" },
        }),
      ]);
      return {
        notifications: notifications.map(({ category, createdAt, readAt }) => ({
          category,
          createdAt: createdAt.toISOString(),
          readAt: readAt?.toISOString() ?? null,
        })),
        notificationSettings: settings.map(({ category, mail }) => ({
          category,
          mail,
        })),
      };
    });
