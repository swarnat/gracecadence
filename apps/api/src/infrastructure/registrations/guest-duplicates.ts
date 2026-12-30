import { possibleDuplicates } from "@gemeinde/backend/registrations";
import { guestStatusName, personFields } from "@gemeinde/contracts/people";
import { personWhere, type Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import { personLabel } from "../../primitives";

/**
 * The people of registrations without an account who may be known already, by
 * their submission. Only those who still have the status for guests count, so
 * the hint ends once the staff has merged them or changed their status. A
 * match counts only if the actor may see the other person, by mail address
 * only if they may see the address.
 */
export async function guestDuplicates(
  db: DatabaseReadClient,
  actor: Actor,
  offerId: string,
) {
  const guest = { is: { offerId, guest: { isNot: null } } };
  const created = await db.person.findMany({
    where: {
      archivedAt: null,
      status: { is: { name: guestStatusName } },
      OR: [
        { registrations: { some: { bundle: guest } } },
        { submittedRegistrations: { some: guest.is } },
      ],
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      registrations: { where: { bundle: guest }, select: { bundleId: true } },
      submittedRegistrations: { where: guest.is, select: { id: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
  });
  const result = new Map<string, ReturnType<typeof personLabel>[]>();
  if (!created.length) return result;
  const text = (value: string) =>
    ({ equals: value, mode: "insensitive" }) as const;
  const name = { id: true, firstName: true, lastName: true } as const;
  const namesakes = await db.person.findMany({
    where: {
      archivedAt: null,
      AND: [personWhere(actor)],
      OR: created.map(({ firstName, lastName }) => ({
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
      OR: created.flatMap(({ email }) =>
        email ? [{ email: text(email) }] : [],
      ),
    },
    select: { ...name, email: true },
  });
  const known = [
    ...namesakes.map((person) => ({ ...person, email: null })),
    ...sameAddress,
  ];
  for (const person of possibleDuplicates(created, known)) {
    const bundles = new Set([
      ...person.registrations.map(({ bundleId }) => bundleId),
      ...person.submittedRegistrations.map(({ id }) => id),
    ]);
    for (const id of bundles)
      result.set(id, [...(result.get(id) ?? []), personLabel(person)]);
  }
  return result;
}
