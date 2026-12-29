import {
  shortenGuestsCommand,
  type ShortenGuestsCommand,
} from "@gemeinde/contracts/people";
import { parseInput } from "@gemeinde/foundation";
import { initial } from "../domain/initial.js";

interface GuestReductionTransaction {
  /** Those of the people who are nothing but guests, with their duplicates. */
  findGuests(personIds: string[]): Promise<{ id: string; lastName: string }[]>;
  /** Stores the name and removes everything else that identifies the person. */
  reduce(personId: string, lastName: string): Promise<void>;
}

export async function shortenGuests(
  command: ShortenGuestsCommand,
  tx: GuestReductionTransaction,
) {
  const { personIds } = parseInput(shortenGuestsCommand, command);
  for (const { id, lastName } of await tx.findGuests([...new Set(personIds)]))
    await tx.reduce(id, initial(lastName));
}
