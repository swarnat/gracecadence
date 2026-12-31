import type { TransferNewslettersCommand } from "@gemeinde/contracts/newsletters";

export const NEWSLETTER_TRANSFERS = Symbol("newsletter transfers");
/** Moves subscriptions when people are merged. */
export type NewsletterTransfers = (
  command: TransferNewslettersCommand,
) => Promise<void>;
