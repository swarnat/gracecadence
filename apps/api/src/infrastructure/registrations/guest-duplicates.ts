import { possibleDuplicates } from "@gemeinde/backend/registrations";
import { guestStatusName } from "@gemeinde/contracts/people";
import type { DatabaseReadClient } from "../../database";
import { personLabel } from "../../primitives";

/**
 * The people of registrations without an account who may be known already, by
 * their submission. Only those who still have the status for guests count, so
 * the hint ends once the staff has merged them or changed their status.
 */
export async function guestDuplicates(db: DatabaseReadClient, offerId: string) {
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
  const known = await db.person.findMany({
    where: {
      archivedAt: null,
      OR: created.flatMap(({ firstName, lastName, email }) => [
        { firstName: text(firstName), lastName: text(lastName) },
        ...(email ? [{ email: text(email) }] : []),
      ]),
    },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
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
