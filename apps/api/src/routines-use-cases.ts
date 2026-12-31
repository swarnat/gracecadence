import type {
  RoutineEvent,
  TransferRoutinesCommand,
} from "@gemeinde/contracts/routines";

export const ROUTINE_EVENTS = Symbol("routine events");
/** Starts routines from the transaction that changes a state. */
export type RoutineEvents = (event: RoutineEvent) => Promise<void>;

export const ROUTINE_TRANSFERS = Symbol("routine transfers");
/** Moves runs and tasks of routines when people are merged. */
export type RoutineTransfers = (
  command: TransferRoutinesCommand,
) => Promise<void>;
