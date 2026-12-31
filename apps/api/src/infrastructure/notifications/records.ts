import type { NotificationReads } from "@gemeinde/backend/notifications";
import {
  defaultNotificationMail,
  type NotificationSource,
} from "@gemeinde/contracts/notifications";
import type { Prisma } from "@prisma/client";
import type { NotificationPorts, Tx } from "./ports";

/** People who can sign in; nobody else could open what they are told about. */
export const withAccount = {
  archivedAt: null,
  account: { is: { archivedAt: null } },
} satisfies Prisma.PersonWhereInput;

export const describe =
  (sources: NotificationPorts["sources"]): NotificationReads["describe"] =>
  (category, ...subjects: Parameters<NotificationSource["describe"]>) =>
    sources[category].describe(...subjects);

/** When each person wants mails about a category. */
export async function chosenMail(
  tx: Tx,
  where: Prisma.NotificationPreferenceWhereInput,
) {
  const rows = await tx.notificationPreference.findMany({ where });
  const chosen = new Map(
    rows.map(({ personId, category, mail }) => [category + personId, mail]),
  );
  return (personId: string, category: keyof typeof defaultNotificationMail) =>
    chosen.get(category + personId) ?? defaultNotificationMail[category];
}

export const notificationReads = (
  tx: Tx,
  { sources }: NotificationPorts,
): NotificationReads => ({
  describe: describe(sources),
  list: (personId, { unread, since, offset, limit }) =>
    tx.notification.findMany({
      where: {
        personId,
        createdAt: { gte: since },
        ...(unread && { readAt: null }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: offset,
      take: limit,
    }),
});
