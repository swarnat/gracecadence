import {
  confirmSubscription,
  endSubscription,
  requestSubscription,
  subscribe,
  transferSubscriptions,
  unsubscribe,
  type SubscriptionTransaction,
} from "@gemeinde/backend/newsletters";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type {
  NewslettersConfirmCommand,
  NewslettersEndCommand,
  NewslettersPreviewLinkQuery,
  NewslettersRequestCommand,
  NewslettersSubscribeCommand,
  NewslettersUnsubscribeCommand,
  NewsletterSubscription,
  OwnNewsletter,
  PublicNewsletters,
  TransferNewslettersCommand,
} from "@gemeinde/contracts/newsletters";
import { requireFound, systemClock } from "@gemeinde/foundation";
import type { NewsletterDatabase, NewsletterPorts, Tx } from "./ports";
import { addressOf, deliveringTo } from "./records";

const running = { archivedAt: null } as const;
const shown = { id: true, name: true, description: true } as const;
/** Guests confirm only what is still public. */
const confirmable = {
  OR: [{ confirmedAt: { not: null } }, { newsletter: { isPublic: true } }],
};
const byName = [{ name: "asc" }, { id: "asc" }] as const;

const accountWrites = (tx: Tx, ports: NewsletterPorts) =>
  ({
    running: (id) =>
      tx.newsletter.findFirst({
        where: { id, ...running },
        select: { isPublic: true },
      }),
    addressOf: (personId) => addressOf(tx, personId),
    async subscribe(newsletterId, personId) {
      const key = { newsletterId, personId };
      const known = await tx.newsletterSubscription.findUnique({
        where: { newsletterId_personId: key },
        select: { id: true },
      });
      if (!known)
        await tx.newsletterSubscription.create({
          data: {
            ...key,
            token: ports.newToken(),
            confirmedAt: systemClock.now(),
          },
        });
    },
    async unsubscribe(newsletterId, personId) {
      const address = await addressOf(tx, personId);
      await tx.newsletterSubscription.deleteMany({
        where: {
          newsletterId,
          OR: [
            { personId },
            ...(address ? [deliveringTo(ports, address)] : []),
          ],
        },
      });
    },
  }) satisfies Partial<SubscriptionTransaction>;

/** What people without an account do with the links from the mails. */
const linkWrites = (tx: Tx, ports: NewsletterPorts) =>
  ({
    async requestFor(newsletterId, email) {
      const key = { newsletterId, email };
      const known = await tx.newsletterSubscription.findUnique({
        where: { newsletterId_email: key },
        select: { id: true, confirmedAt: true },
      });
      if (known?.confirmedAt) return { id: known.id, confirmed: true };
      // The days to confirm start again with every request.
      const { id } = known
        ? await tx.newsletterSubscription.update({
            where: { id: known.id },
            data: { createdAt: systemClock.now() },
            select: { id: true },
          })
        : await tx.newsletterSubscription.create({
            data: { ...key, token: ports.newToken() },
            select: { id: true },
          });
      return { id, confirmed: false };
    },
    mailConfirmation: (subscriptionId, to) =>
      ports.mails.confirmation(subscriptionId, { to }),
    async confirm(token) {
      const subscription = await tx.newsletterSubscription.findFirst({
        where: { token, newsletter: running, ...confirmable },
        select: { id: true, confirmedAt: true },
      });
      if (!subscription) return false;
      if (!subscription.confirmedAt)
        await tx.newsletterSubscription.update({
          where: { id: subscription.id },
          data: { confirmedAt: systemClock.now() },
        });
      return true;
    },
    async end(token) {
      const subscription = await tx.newsletterSubscription.findUnique({
        where: { token },
        select: {
          id: true,
          newsletterId: true,
          email: true,
          person: { select: { email: true } },
        },
      });
      if (!subscription) return;
      const { id, newsletterId, email, person } = subscription;
      const address = email ?? person?.email;
      // The address may be subscribed twice, but it gets one mail.
      await tx.newsletterSubscription.deleteMany({
        where: {
          newsletterId,
          OR: [{ id }, ...(address ? [deliveringTo(ports, address)] : [])],
        },
      });
    },
  }) satisfies Partial<SubscriptionTransaction>;

const writes = (tx: Tx, ports: NewsletterPorts): SubscriptionTransaction => ({
  ...accountWrites(tx, ports),
  ...linkWrites(tx, ports),
});

export function createSubscriptionUseCases(
  db: NewsletterDatabase,
  ports: NewsletterPorts,
) {
  const port = (actor: AccountActor | null) => ({
    limitMails: (email: string) => ports.limitMails(email),
    inTransaction: <T>(work: (tx: SubscriptionTransaction) => Promise<T>) =>
      db.writeOwned(
        "newsletters",
        actor?.personId ?? null,
        (tx) => work(writes(tx, ports)),
        actor ? ports.verify(actor) : undefined,
      ),
  });
  return {
    subscribe: (actor: AccountActor, command: NewslettersSubscribeCommand) =>
      subscribe(ports.principal(actor), command, port(actor)),
    unsubscribe: (
      actor: AccountActor,
      command: NewslettersUnsubscribeCommand,
    ) => unsubscribe(ports.principal(actor), command, port(actor)),
    request: (command: NewslettersRequestCommand) =>
      requestSubscription(command, port(null)),
    confirm: (command: NewslettersConfirmCommand) =>
      confirmSubscription(command, port(null)),
    end: (command: NewslettersEndCommand) =>
      endSubscription(command, port(null)),
    listOwn: ({ personId }: AccountActor): Promise<OwnNewsletter[]> =>
      db.readOwned("newsletters", async (tx) => {
        const address = await addressOf(tx, personId);
        const mine = {
          confirmedAt: { not: null },
          OR: [
            { personId },
            ...(address ? [deliveringTo(ports, address)] : []),
          ],
        };
        const rows = await tx.newsletter.findMany({
          // Whoever is subscribed can end that for an ended one, too.
          where: { OR: [running, { subscriptions: { some: mine } }] },
          select: {
            ...shown,
            subscriptions: { where: mine, select: { id: true }, take: 1 },
          },
          orderBy: [...byName],
        });
        return rows.map(({ subscriptions, ...newsletter }) => ({
          ...newsletter,
          subscribed: subscriptions.length > 0,
        }));
      }),
    listPublic: (): Promise<PublicNewsletters> =>
      db.readOwned("newsletters", async (tx) => ({
        parish:
          (await tx.settings.findFirst({ select: { name: true } }))?.name ?? "",
        newsletters: await tx.newsletter.findMany({
          where: { ...running, isPublic: true },
          select: shown,
          orderBy: [...byName],
        }),
      })),
    previewLink: ({
      input,
    }: NewslettersPreviewLinkQuery): Promise<NewsletterSubscription> =>
      db.readOwned("newsletters", async (tx) => {
        const { newsletter, confirmedAt } = requireFound(
          await tx.newsletterSubscription.findFirst({
            where: {
              token: input.token,
              OR: [
                { confirmedAt: { not: null } },
                { newsletter: { ...running, isPublic: true } },
              ],
            },
            select: { confirmedAt: true, newsletter: { select: shown } },
          }),
        );
        return { newsletter: newsletter.name, confirmed: !!confirmedAt };
      }),
  };
}
export type SubscriptionUseCases = ReturnType<
  typeof createSubscriptionUseCases
>;

export const createNewsletterTransfers =
  (db: NewsletterDatabase) => (command: TransferNewslettersCommand) =>
    db.joinOwnedWrite("newsletters", (tx) =>
      transferSubscriptions(command, {
        async subscriptionsOf(personId) {
          return tx.newsletterSubscription.findMany({
            where: { personId },
            select: { id: true, newsletterId: true },
          });
        },
        async move(id, personId) {
          await tx.newsletterSubscription.update({
            where: { id },
            data: { personId },
          });
        },
        async remove(id) {
          await tx.newsletterSubscription.delete({ where: { id } });
        },
      }),
    );

/**
 * Also removes subscriptions that somebody ordered as a guest with the
 * address of the profile.
 */
export const createNewsletterErasure =
  (db: NewsletterDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("newsletters", async (tx) => {
      const emails = await addressesOf(tx, personIds);
      await tx.newsletterSubscription.deleteMany({
        where: {
          OR: [{ personId: { in: personIds } }, { email: { in: emails } }],
        },
      });
    });

async function addressesOf(tx: Tx, personIds: string[]) {
  const people = await tx.person.findMany({
    where: { id: { in: personIds } },
    select: { email: true },
  });
  return people.flatMap(({ email }) => email?.toLowerCase() ?? []);
}

export const createNewsletterDisclosure =
  (db: NewsletterDatabase): DisclosureOf<"newsletters"> =>
  (personIds) =>
    db.readOwned("newsletters", async (tx) => {
      const emails = await addressesOf(tx, personIds);
      const rows = await tx.newsletterSubscription.findMany({
        where: {
          OR: [{ personId: { in: personIds } }, { email: { in: emails } }],
        },
        select: { createdAt: true, newsletter: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      });
      return {
        newsletters: rows.map(({ createdAt, newsletter }) => ({
          name: newsletter.name,
          createdAt: createdAt.toISOString(),
        })),
      };
    });
