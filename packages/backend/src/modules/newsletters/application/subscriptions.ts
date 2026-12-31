import {
  newslettersConfirmCommand,
  newslettersEndCommand,
  newslettersRequestCommand,
  newslettersSubscribeCommand,
  newslettersUnsubscribeCommand,
  transferNewslettersCommand,
  type NewslettersConfirmCommand,
  type NewslettersEndCommand,
  type NewslettersRequestCommand,
  type NewslettersSubscribeCommand,
  type NewslettersUnsubscribeCommand,
  type TransferNewslettersCommand,
} from "@gemeinde/contracts/newsletters";
import {
  assertWritable,
  parseInput,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import type { NewsletterActor } from "./capabilities.js";
import { done } from "./newsletters.js";

/** Reads and writes of one transaction. */
export interface SubscriptionTransaction {
  /** A newsletter that has not ended. */
  running(id: string): Promise<{ isPublic: boolean } | null>;
  addressOf(personId: string): Promise<string | null>;
  /** Changes nothing for somebody who is subscribed. */
  subscribe(newsletterId: string, personId: string): Promise<void>;
  /** Also ends what the person ordered as a guest. */
  unsubscribe(newsletterId: string, personId: string): Promise<void>;
  /** The subscription of an address, new and unconfirmed if there is none. */
  requestFor(
    newsletterId: string,
    email: string,
  ): Promise<{ id: string; confirmed: boolean }>;
  mailConfirmation(subscriptionId: string, email: string): Promise<void>;
  /** False for an unknown link or an ended newsletter. */
  confirm(token: string): Promise<boolean>;
  /** Ends every subscription that serves the address of the link. */
  end(token: string): Promise<void>;
}
interface SubscriptionWrites {
  inTransaction<T>(
    work: (tx: SubscriptionTransaction) => Promise<T>,
  ): Promise<T>;
}

export function subscribe(
  actor: NewsletterActor,
  command: NewslettersSubscribeCommand,
  port: SubscriptionWrites,
) {
  const { newsletterId } = parseInput(newslettersSubscribeCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    requireFound(await tx.running(newsletterId));
    if (!(await tx.addressOf(actor.personId)))
      throw UseCaseError.invalid("In deinem Profil fehlt eine E-Mail-Adresse.");
    await tx.subscribe(newsletterId, actor.personId);
    return done;
  });
}

export function unsubscribe(
  actor: NewsletterActor,
  command: NewslettersUnsubscribeCommand,
  port: SubscriptionWrites,
) {
  const { newsletterId } = parseInput(newslettersUnsubscribeCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await tx.unsubscribe(newsletterId, actor.personId);
    return done;
  });
}

export function requestSubscription(
  command: NewslettersRequestCommand,
  port: SubscriptionWrites & {
    /** Fails once an address got too many mails. */
    limitMails(email: string): Promise<void>;
  },
) {
  const { input } = parseInput(newslettersRequestCommand, command);
  const { newsletterId, email, website } = input;
  if (website) return Promise.resolve(done);
  return port.inTransaction(async (tx) => {
    const { isPublic } = requireFound(await tx.running(newsletterId));
    if (!isPublic) throw UseCaseError.notFound();
    await port.limitMails(email);
    const { id, confirmed } = await tx.requestFor(newsletterId, email);
    // The answer stays the same, so it does not tell who is subscribed.
    if (!confirmed) await tx.mailConfirmation(id, email);
    return done;
  });
}

export function confirmSubscription(
  command: NewslettersConfirmCommand,
  port: SubscriptionWrites,
) {
  const { input } = parseInput(newslettersConfirmCommand, command);
  return port.inTransaction(async (tx) => {
    if (!(await tx.confirm(input.token))) throw UseCaseError.notFound();
    return done;
  });
}

export function endSubscription(
  command: NewslettersEndCommand,
  port: SubscriptionWrites,
) {
  const { input } = parseInput(newslettersEndCommand, command);
  return port.inTransaction(async (tx) => {
    await tx.end(input.token);
    return done;
  });
}

/** Part of merging people: both had what the remaining person keeps. */
/** Keeps each subscription with its links, unless the other one has it too. */
export async function transferSubscriptions(
  command: TransferNewslettersCommand,
  tx: {
    subscriptionsOf(
      personId: string,
    ): Promise<{ id: string; newsletterId: string }[]>;
    move(id: string, personId: string): Promise<void>;
    remove(id: string): Promise<void>;
  },
) {
  const { fromPersonId, toPersonId } = parseInput(
    transferNewslettersCommand,
    command,
  );
  const present = new Set(
    (await tx.subscriptionsOf(toPersonId)).map(
      ({ newsletterId }) => newsletterId,
    ),
  );
  for (const { id, newsletterId } of await tx.subscriptionsOf(fromPersonId))
    await (present.has(newsletterId) ? tx.remove(id) : tx.move(id, toPersonId));
}
