import {
  createGuestsCommand,
  type CreateGuestsCommand,
} from "@gemeinde/contracts/people";
import { parseInput } from "@gemeinde/foundation";
import { relationshipKey } from "../domain/relationship.js";

type NewGuest = Omit<CreateGuestsCommand["people"][number], "child"> & {
  statusId: string;
};
interface GuestTransaction {
  /** The status for guests, created if it is missing. */
  guestStatus(): Promise<string>;
  /** Returns the id of the person. */
  create(person: NewGuest): Promise<string>;
  relate(key: ReturnType<typeof relationshipKey>): Promise<unknown>;
}

export async function createGuests(
  command: CreateGuestsCommand,
  tx: GuestTransaction,
) {
  const { people } = parseInput(createGuestsCommand, command);
  const statusId = await tx.guestStatus();
  const ids: string[] = [];
  for (const { child, ...person } of people) {
    const id = await tx.create({ ...person, statusId });
    ids.push(id);
    const [parentId] = ids;
    if (child && parentId)
      await tx.relate(
        relationshipKey(
          { id, archivedAt: null },
          { id: parentId, archivedAt: null },
          "PARENT",
        ),
      );
  }
  return ids;
}
