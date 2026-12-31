import {
  deliverIssue,
  issueMail,
  type DeliveryTransaction,
} from "@gemeinde/backend/newsletters";
import { newsletterConfirmDays } from "@gemeinde/contracts/newsletters";
import { richText } from "@gemeinde/contracts/rich-text";
import { days, minutes, systemClock } from "@gemeinde/foundation";
import type { NewsletterDatabase, NewsletterPorts, Tx } from "./ports";
import { receiving } from "./records";

const sending = { state: "SENDING", newsletter: { archivedAt: null } } as const;

const transaction = (tx: Tx, ports: NewsletterPorts): DeliveryTransaction => ({
  async claim(id) {
    // Writing first makes a second worker wait for the end of this one.
    const { count } = await tx.newsletterIssue.updateMany({
      where: { id, ...sending },
      data: { state: "SENDING" },
    });
    if (!count) return null;
    const { reachedId, sentAt } = await tx.newsletterIssue.findUniqueOrThrow({
      where: { id },
      select: { reachedId: true, sentAt: true },
    });
    return { after: reachedId, startedAt: sentAt ?? systemClock.now() };
  },
  async subscriptions(issueId, { after, startedAt, limit }) {
    const rows = await tx.newsletterSubscription.findMany({
      where: {
        ...receiving,
        newsletter: { issues: { some: { id: issueId } } },
        confirmedAt: { lte: startedAt },
        id: after ? { gt: after } : undefined,
      },
      select: {
        id: true,
        personId: true,
        email: true,
        person: { select: { email: true } },
      },
      orderBy: { id: "asc" },
      take: limit,
    });
    return rows.map(({ person, email, ...row }) => ({
      ...row,
      email: email ?? person?.email ?? null,
    }));
  },
  enqueue: (issueId, { subscriptionId, personId, email }) =>
    ports.mails.issue(issueId, {
      subscriptionId,
      to: email,
      recipientId: personId ?? undefined,
    }),
  async advance(id, { after, count }) {
    await tx.newsletterIssue.update({
      where: { id },
      data: {
        recipients: { increment: count },
        reachedId: after,
        state: after ? "SENDING" : "SENT",
      },
    });
  },
  continueLater: (issueId) =>
    ports.queueIssue(issueId, new Date(+systemClock.now() + minutes(1))),
});

/** Hands over the next mails of an issue. */
export const createIssueDelivery =
  (db: NewsletterDatabase, ports: NewsletterPorts) => (issueId: string) =>
    deliverIssue(issueId, {
      inTransaction: (work) =>
        db.writeOwned("newsletters", null, (tx) =>
          work(transaction(tx, ports)),
        ),
    });

/** Forgets requests that nobody confirmed and takes up what got stuck. */
export const createNewsletterUpkeep =
  (db: NewsletterDatabase, ports: NewsletterPorts) => () =>
    db.writeOwned("newsletters", null, async (tx) => {
      const before = new Date(+systemClock.now() - days(newsletterConfirmDays));
      await tx.newsletterSubscription.deleteMany({
        where: { confirmedAt: null, createdAt: { lt: before } },
      });
      const stuck = await tx.newsletterIssue.findMany({
        where: sending,
        select: { id: true },
      });
      for (const { id } of stuck) await ports.queueIssue(id);
    });

type Recipient = { to: string; about?: string[] };

/**
 * Writes the mails when they go out, so that whoever unsubscribed in the
 * meantime gets none and no link waits in the queue.
 */
export function createNewsletterMails(
  db: NewsletterDatabase,
  { urls }: NewsletterPorts,
) {
  const issueOf = (tx: Tx, id: string) =>
    tx.newsletterIssue.findUnique({
      where: { id },
      select: {
        subject: true,
        text: true,
        newsletterId: true,
        newsletter: { select: { name: true } },
      },
    });
  const write = (
    issueId: string,
    issue: NonNullable<Awaited<ReturnType<typeof issueOf>>>,
    token: string | null,
  ) => ({
    ...issueMail(
      { subject: issue.subject, text: richText.parse(issue.text) },
      {
        newsletter: issue.newsletter.name,
        unsubscribeUrl: token && urls.subscription(token),
        imageUrl: (imageId) => urls.image(issueId, imageId),
      },
    ),
    unsubscribeUrl: token ? urls.oneClick(token) : undefined,
  });
  return {
    issue: ({ issueId }: { issueId: string }, { to, about }: Recipient) =>
      db.readOwned("newsletters", async (tx) => {
        const issue = await issueOf(tx, issueId);
        const subscription = await tx.newsletterSubscription.findFirst({
          where: {
            ...receiving,
            id: about?.[0] ?? "",
            newsletter: { archivedAt: null },
          },
          select: {
            token: true,
            email: true,
            newsletterId: true,
            person: { select: { email: true } },
          },
        });
        if (!issue || subscription?.newsletterId !== issue.newsletterId)
          return false;
        const { token, email, person } = subscription;
        return (email ?? person?.email) === to && write(issueId, issue, token);
      }),
    test: ({ issueId }: { issueId: string }) =>
      db.readOwned("newsletters", async (tx) => {
        const issue = await issueOf(tx, issueId);
        return !!issue && write(issueId, issue, null);
      }),
    confirmation: ({ subscriptionId }: { subscriptionId: string }) =>
      db.readOwned("newsletters", async (tx) => {
        const request = await tx.newsletterSubscription.findFirst({
          where: {
            id: subscriptionId,
            confirmedAt: null,
            newsletter: { archivedAt: null },
          },
          select: { token: true, newsletter: { select: { name: true } } },
        });
        if (!request) return false;
        const { token, newsletter } = request;
        return {
          subject: `Newsletter „${newsletter.name}“ bestätigen`,
          text: [
            `Jemand möchte „${newsletter.name}“ an diese Adresse bekommen.`,
            `Warst du das? Dann bestätige es hier:\n${urls.subscription(token)}`,
            `Sonst musst du nichts tun. Ohne Bestätigung wird deine Adresse nach ${newsletterConfirmDays} Tagen gelöscht.`,
          ].join("\n\n"),
        };
      }),
  };
}
