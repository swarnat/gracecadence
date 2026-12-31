import { possibleDuplicates } from "@gemeinde/backend/registrations";
import {
  guestStatusName,
  personFields,
  type PersonLabel,
} from "@gemeinde/contracts/people";
import type { Prisma } from "@prisma/client";
import { personWhere, type Actor } from "./access";
import type { DatabaseReadClient } from "./database";
import { personLabel } from "./primitives";

/**
 * Guests found by `where`, each with the people who may be the same. Only
 * those who still have the status for guests count, so the hint ends once the
 * staff has merged them or changed their status. A match counts only if the
 * actor may see the other person, by mail address only if they may see the
 * address. Guests without a match are left out.
 */
export async function guestsKnownAlready(
  db: DatabaseReadClient,
  actor: Actor,
  where: Prisma.PersonWhereInput,
) {
  const guests = await db.person.findMany({
    where: {
      archivedAt: null,
      status: { is: { name: guestStatusName } },
      AND: [where],
    },
    select: { id: true, firstName: true, lastName: true, email: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
  });
  if (!guests.length) return [];
  const text = (value: string) =>
    ({ equals: value, mode: "insensitive" }) as const;
  const name = { id: true, firstName: true, lastName: true } as const;
  const namesakes = await db.person.findMany({
    where: {
      archivedAt: null,
      AND: [personWhere(actor)],
      OR: guests.map(({ firstName, lastName }) => ({
        firstName: text(firstName),
        lastName: text(lastName),
      })),
    },
    select: name,
  });
  const sameAddress = await db.person.findMany({
    where: {
      archivedAt: null,
      AND: [personWhere(actor, "person.read", personFields.email)],
      OR: guests.flatMap(({ email }) =>
        email ? [{ email: text(email) }] : [],
      ),
    },
    select: { ...name, email: true },
  });
  const known = [
    ...namesakes.map((person) => ({ ...person, email: null })),
    ...sameAddress,
  ];
  return guests.flatMap((guest) => {
    const matches = known.filter(
      (other) => possibleDuplicates([guest], [other]).length,
    );
    const unique = new Map(matches.map((match) => [match.id, match]));
    return unique.size
      ? [{ guest, matches: [...unique.values()].map(personLabel) }]
      : [];
  });
}

/** The people who may be the same as these guests, by the id of the guest. */
export async function possibleGuestDuplicates(
  db: DatabaseReadClient,
  actor: Actor,
  personIds: string[],
): Promise<Map<string, PersonLabel[]>> {
  if (!personIds.length) return new Map();
  const found = await guestsKnownAlready(db, actor, { id: { in: personIds } });
  return new Map(found.map(({ guest, matches }) => [guest.id, matches]));
}
