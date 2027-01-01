import {
  deliverIssue,
  issueMail,
  type DeliveryTransaction,
} from "@gemeinde/backend/newsletters";
import { newsletterConfirmDays } from "@gemeinde/contracts/newsletters";
import { richText, richTextImages } from "@gemeinde/contracts/rich-text";
import { days, hours, minutes, systemClock } from "@gemeinde/foundation";
import type { NewsletterDatabase, NewsletterPorts, Tx } from "./ports";
import { addressOf, deliveringTo, receiving } from "./records";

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
  async enqueue(issueId, { subscriptionId, personId, email }, startedAt) {
    // An address that is subscribed twice gets the mail of the first one.
    const earlier = await tx.newsletterSubscription.findFirst({
      where: {
        AND: [receiving, deliveringTo(ports, email)],
        newsletter: { issues: { some: { id: issueId } } },
        confirmedAt: { lte: startedAt },
        id: { lt: subscriptionId },
      },
      select: { id: true },
    });
    if (earlier) return false;
    await ports.mails.issue(issueId, {
      subscriptionId,
      to: email,
      recipientId: personId ?? undefined,
    });
    return true;
  },
  async advance(id, { after, count }) {
    await tx.newsletterIssue.update({
      where: { id },
      data: {
        recipients: { increment: count },
        reachedId: after,
        updatedAt: systemClock.now(),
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
      const stuckSince = new Date(+systemClock.now() - hours(1));
      const stuck = await tx.newsletterIssue.findMany({
        // The others have a job that goes on in a minute.
        where: { ...sending, updatedAt: { lt: stuckSince } },
        select: { id: true },
      });
      for (const { id } of stuck) await ports.queueIssue(id);
    });

type Recipient = { to: string; recipientId?: string };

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
  issue: NonNullable<Awaited<ReturnType<typeof issueOf>>>,
  imageUrl: (imageId: string) => string,
  /** Where it ends; a test has no subscription. */
  wayOut?: { page: string; oneClick: string },
) => ({
  ...issueMail(
    { subject: issue.subject, text: richText.parse(issue.text) },
    {
      newsletter: issue.newsletter.name,
      unsubscribeUrl: wayOut?.page ?? null,
      imageUrl,
    },
  ),
  unsubscribeUrl: wayOut?.oneClick,
});

const issueMails = (
  db: NewsletterDatabase,
  { urls, readImage }: NewsletterPorts,
) => {
  return {
    issue: (
      { issueId, subscriptionId }: { issueId: string; subscriptionId: string },
      { to }: Recipient,
    ) =>
      db.readOwned("newsletters", async (tx) => {
        const issue = await issueOf(tx, issueId);
        const subscription = await tx.newsletterSubscription.findFirst({
          where: {
            ...receiving,
            id: subscriptionId,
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
        return (
          (email ?? person?.email) === to &&
          write(issue, (id) => urls.image(issueId, id), {
            page: urls.subscription(token),
            oneClick: urls.oneClick(token),
          })
        );
      }),
    /**
     * Only for whoever asked for it, as long as the address is still theirs.
     * Carries its images, because those of a draft are not public.
     */
    test: async (
      { issueId }: { issueId: string },
      { to, recipientId }: Recipient,
    ) => {
      const issue = await db.readOwned("newsletters", async (tx) => {
        const isTheirs =
          !!recipientId && (await addressOf(tx, recipientId)) === to;
        return isTheirs ? issueOf(tx, issueId) : null;
      });
      if (!issue) return false;
      const images = [];
      for (const id of richTextImages(richText.parse(issue.text))) {
        const content = await readImage(id);
        if (content) images.push({ id, content });
      }
      return { ...write(issue, (id) => "cid:" + id), images };
    },
  };
};

const confirmationMail = (
  db: NewsletterDatabase,
  { urls }: NewsletterPorts,
) => ({
  confirmation: ({ subscriptionId }: { subscriptionId: string }) =>
    db.readOwned("newsletters", async (tx) => {
      const request = await tx.newsletterSubscription.findFirst({
        where: {
          id: subscriptionId,
          confirmedAt: null,
          newsletter: { archivedAt: null, isPublic: true },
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
});

/**
 * Writes the mails when they go out, so that whoever unsubscribed in the
 * meantime gets none and no link waits in the queue.
 */
export const createNewsletterMails = (
  db: NewsletterDatabase,
  ports: NewsletterPorts,
) => ({ ...issueMails(db, ports), ...confirmationMail(db, ports) });
