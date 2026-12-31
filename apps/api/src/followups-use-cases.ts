import type { TransferFollowUpsCommand } from "@gemeinde/contracts/followups";

export const FOLLOW_UP_TRANSFERS = Symbol("follow-up transfers");
/** Moves follow-ups when people are merged. */
export type FollowUpTransfers = (
  command: TransferFollowUpsCommand,
) => Promise<void>;
