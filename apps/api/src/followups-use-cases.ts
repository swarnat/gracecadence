import type {
  CreateRoutineFollowUpCommand,
  TransferFollowUpsCommand,
} from "@gemeinde/contracts/followups";

export const FOLLOW_UP_TRANSFERS = Symbol("follow-up transfers");
/** Moves follow-ups when people are merged. */
export type FollowUpTransfers = (
  command: TransferFollowUpsCommand,
) => Promise<void>;

export const ROUTINE_FOLLOW_UPS = Symbol("routine follow-ups");
/** Creates the follow-up of a routine in its transaction. */
export type RoutineFollowUps = (
  command: CreateRoutineFollowUpCommand,
) => Promise<void>;
