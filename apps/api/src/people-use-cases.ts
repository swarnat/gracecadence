import type { CreateGuestsCommand } from "@gemeinde/contracts/people";

export const GUEST_STATUS = Symbol("guest status");
/** Returns the id of the status for guests; creates it if it is missing. */
export type GuestStatus = () => Promise<string>;

export const GUEST_CREATION = Symbol("guest creation");
/** Creates people in the caller's transaction and returns their ids. */
export type GuestCreation = (
  people: CreateGuestsCommand["people"],
) => Promise<string[]>;
