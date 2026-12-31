import {
  mailedSubjects,
  mailNotification,
  notify,
  sendDigests,
  type MailPort,
  type MailRuns,
  type NotifyPort,
} from "@gemeinde/backend/notifications";
import type { Notifier } from "@gemeinde/contracts/notifications";
import { systemClock } from "@gemeinde/foundation";
import { Logger } from "@nestjs/common";
import { notificationMessage } from "./mail-text";
import type {
  NotificationDatabase,
  NotificationMailer,
  NotificationPorts,
  Tx,
} from "./ports";
import { chosenChannels, describe, withAccount } from "./records";

const notifyPort = (tx: Tx, mail: NotificationMailer): NotifyPort => ({
  async recipients(category, personIds) {
    const ids = { in: [...personIds] };
    const [people, channelsOf] = await Promise.all([
      tx.person.findMany({
        where: { id: ids, ...withAccount },
        select: { id: true, _count: { select: { pushSubscriptions: true } } },
      }),
      chosenChannels(tx, { personId: ids, category }),
    ]);
    return people.map(({ id, _count }) => {
      const { mail: rhythm, push } = channelsOf(id, category);
      return {
        personId: id,
        mail: rhythm,
        push: push && _count.pushSubscriptions > 0,
      };
    });
  },
  known: (category, subjectId, personIds) =>
    tx.notification.findMany({
      where: { category, subjectId, personId: { in: [...personIds] } },
      select: { id: true, personId: true, version: true },
    }),
  create: (data) => tx.notification.create({ data, select: { id: true } }),
  async renew(id, version) {
    await tx.notification.update({
      where: { id },
      data: { version, createdAt: new Date(), readAt: null, mailedAt: null },
    });
  },
  queueMail: (id) => mail.queueNotificationMail(id),
  queuePush: (id) => mail.queueNotificationPush(id),
});

/** Lets other modules tell people about their records. */
export const createNotifier = (
  db: NotificationDatabase,
  mail: NotificationMailer,
): Notifier => ({
  notify: (notice) =>
    db.joinOwnedWrite("notifications", (tx) =>
      notify(notice, notifyPort(tx, mail)),
    ),
});

const open = (since: Date) => ({
  readAt: null,
  mailedAt: null,
  createdAt: { gte: since },
  person: withAccount,
});

const mailPort = (
  tx: Tx,
  mail: NotificationMailer,
  ports: NotificationPorts,
): MailPort => ({
  describe: describe(ports.sources),
  async pending(personId, since) {
    const [rows, channelsOf] = await Promise.all([
      tx.notification.findMany({
        where: { personId, ...open(since) },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
      chosenChannels(tx, { personId }),
    ]);
    return rows.map((row) => ({
      ...row,
      mail: channelsOf(personId, row.category).mail,
    }));
  },
  async send(personId, notifications) {
    const { email } = await tx.person.findUniqueOrThrow({
      where: { id: personId },
      select: { email: true },
    });
    if (!email) return;
    // The transaction marks the notifications, so nothing goes out twice.
    await mail.send({
      to: email,
      recipientId: personId,
      about: notifications.map(({ id }) => id),
      ...notificationMessage(
        notifications.map(({ subject }) => subject),
        (path) => mail.page(path),
      ),
    });
  },
  async markMailed(ids, mailedAt) {
    for (const id of ids)
      await tx.notification.update({ where: { id }, data: { mailedAt } });
  },
});

/**
 * Looks again at what a queued mail names. Somebody may have left the group
 * or read the record while the mail waited, or the record may be gone.
 */
export const createNotificationMailCheck =
  (
    db: NotificationDatabase,
    mail: Pick<NotificationMailer, "page">,
    ports: NotificationPorts,
  ) =>
  (
    { personId }: { personId: string },
    { to, about = [] }: { to: string; about?: string[] },
  ) =>
    db.readOwned("notifications", async (tx) => {
      const recipient = await tx.person.findFirst({
        where: { id: personId, email: to, ...withAccount },
        select: { id: true },
      });
      if (!recipient) return false;
      const subjects = await mailedSubjects(personId, {
        describe: describe(ports.sources),
        mailed: () =>
          tx.notification.findMany({
            where: { id: { in: about }, personId, readAt: null },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          }),
      });
      return (
        subjects.length > 0 &&
        notificationMessage(subjects, (path) => mail.page(path))
      );
    });

export function createNotificationMails(
  db: NotificationDatabase,
  mail: NotificationMailer,
  ports: NotificationPorts,
) {
  const logger = new Logger("Notifications");
  const runs: MailRuns = {
    ...systemClock,
    inTransaction: (work) =>
      db.writeOwned("notifications", null, (tx) =>
        work(mailPort(tx, mail, ports)),
      ),
  };
  return {
    single: (id: string) =>
      mailNotification(id, {
        ...runs,
        ownerOf: (notificationId) =>
          db.readOwned("notifications", ({ notification }) =>
            notification.findUnique({
              where: { id: notificationId },
              select: { personId: true },
            }),
          ),
      }),
    digests: () =>
      sendDigests({
        ...runs,
        peopleWithPending: async (since) => {
          const people = await db.readOwned(
            "notifications",
            ({ notification }) =>
              notification.findMany({
                where: open(since),
                distinct: ["personId"],
                select: { personId: true },
                orderBy: { personId: "asc" },
              }),
          );
          return people.map(({ personId }) => personId);
        },
        removeBefore: (date) =>
          db.writeOwned("notifications", null, async ({ notification }) => {
            await notification.deleteMany({
              where: { createdAt: { lt: date } },
            });
          }),
        failed: (personId, cause) =>
          logger.error({
            message: "Überblick konnte nicht verschickt werden.",
            personId,
            error: cause instanceof Error ? cause.name : "Unknown",
          }),
      }),
  };
}
export type NotificationMails = ReturnType<typeof createNotificationMails>;
