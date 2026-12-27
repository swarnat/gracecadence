import {
  createGuestsCommand,
  type CreateGuestsCommand,
} from "@gemeinde/contracts/people";
import { parseInput } from "@gemeinde/foundation";

type NewGuest = CreateGuestsCommand["people"][number] & { statusId: string };
interface GuestTransaction {
  /** The status for guests, created if it is missing. */
  guestStatus(): Promise<string>;
  /** Returns the id of the person. */
  create(person: NewGuest): Promise<string>;
}

export async function createGuests(
  command: CreateGuestsCommand,
  tx: GuestTransaction,
) {
  const { people } = parseInput(createGuestsCommand, command);
  const statusId = await tx.guestStatus();
  const ids: string[] = [];
  for (const person of people)
    ids.push(await tx.create({ ...person, statusId }));
  return ids;
}
