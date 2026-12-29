import {
  shortenGuestsCommand,
  type ShortenGuestsCommand,
} from "@gemeinde/contracts/people";
import { parseInput } from "@gemeinde/foundation";
import { withDuplicates, type DuplicateLookup } from "./duplicates.js";
import { initial } from "../domain/initial.js";

interface GuestReductionTransaction extends DuplicateLookup {
  /** Those of the people who are nothing but guests. */
  findGuests(personIds: string[]): Promise<string[]>;
  lastName(personId: string): Promise<string>;
  /** Stores the name and removes everything else that identifies the person. */
  reduce(personId: string, lastName: string): Promise<void>;
}

export async function shortenGuests(
  command: ShortenGuestsCommand,
  tx: GuestReductionTransaction,
) {
  const { personIds } = parseInput(shortenGuestsCommand, command);
  for (const guest of await tx.findGuests([...new Set(personIds)]))
    for (const id of await withDuplicates(tx, guest))
      await tx.reduce(id, initial(await tx.lastName(id)));
}
