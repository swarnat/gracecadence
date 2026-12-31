import { type Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import { guestsKnownAlready } from "../../known-people";
import { personLabel } from "../../primitives";

/**
 * The people of registrations without an account who may be known already, by
 * their submission.
 */
export async function guestDuplicates(
  db: DatabaseReadClient,
  actor: Actor,
  offerId: string,
) {
  const guest = { is: { offerId, guest: { isNot: null } } };
  const found = await guestsKnownAlready(db, actor, {
    OR: [
      { registrations: { some: { bundle: guest } } },
      { submittedRegistrations: { some: guest.is } },
    ],
  });
  const result = new Map<string, ReturnType<typeof personLabel>[]>();
  if (!found.length) return result;
  const ids = { in: found.map(({ guest: { id } }) => id) };
  const bundles = await db.registrationBundle.findMany({
    where: {
      ...guest.is,
      OR: [
        { submittedById: ids },
        { registrations: { some: { personId: ids } } },
      ],
    },
    select: {
      id: true,
      submittedById: true,
      registrations: { select: { personId: true } },
    },
  });
  for (const { id, submittedById, registrations } of bundles) {
    const people = new Set([
      submittedById,
      ...registrations.map(({ personId }) => personId),
    ]);
    result.set(
      id,
      found
        .filter(({ guest: { id: guestId } }) => people.has(guestId))
        .map(({ guest: person }) => personLabel(person)),
    );
  }
  return result;
}
