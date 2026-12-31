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
import { addressOf } from "./records";

const running = { archivedAt: null } as const;
const shown = { id: true, name: true, description: true } as const;
const byName = [{ name: "asc" }, { id: "asc" }] as const;

const writes = (tx: Tx, ports: NewsletterPorts): SubscriptionTransaction => ({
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
    await tx.newsletterSubscription.deleteMany({
      where: { newsletterId, personId },
    });
  },
  async requestFor(newsletterId, email) {
    const key = { newsletterId, email };
    const { id, confirmedAt } =
      (await tx.newsletterSubscription.findUnique({
        where: { newsletterId_email: key },
        select: { id: true, confirmedAt: true },
      })) ??
      (await tx.newsletterSubscription.create({
        data: { ...key, token: ports.newToken() },
        select: { id: true, confirmedAt: true },
      }));
    return { id, confirmed: !!confirmedAt };
  },
  mailConfirmation: (subscriptionId, to) =>
    ports.mails.confirmation(subscriptionId, { to }),
  async confirm(token) {
    const subscription = await tx.newsletterSubscription.findFirst({
      where: { token, newsletter: running },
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
    await tx.newsletterSubscription.deleteMany({ where: { token } });
  },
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
        const rows = await tx.newsletter.findMany({
          where: running,
          select: {
            ...shown,
            subscriptions: { where: { personId }, select: { id: true } },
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
            where: { token: input.token, newsletter: running },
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
  (db: NewsletterDatabase, ports: NewsletterPorts) =>
  (command: TransferNewslettersCommand) =>
    db.joinOwnedWrite("newsletters", (tx) =>
      transferSubscriptions(command, {
        ...writes(tx, ports),
        async subscribedTo(personId) {
          const rows = await tx.newsletterSubscription.findMany({
            where: { personId },
            select: { newsletterId: true },
          });
          return rows.map(({ newsletterId }) => newsletterId);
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
