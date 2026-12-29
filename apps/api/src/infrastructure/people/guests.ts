import { createGuests, shortenGuests } from "@gemeinde/backend/people";
import { guestStatusName } from "@gemeinde/contracts/people";
import type { AccountReads } from "../../account-reads";
import type { Database } from "../../database";
import type {
  GuestCreation,
  GuestReduction,
  GuestStatus,
} from "../../people-use-cases";
import { dateObject } from "../../primitives";
import { mergedInto, relationships } from "./transactions";

export function createGuestCreation(
  db: Database,
  guestStatus: GuestStatus,
): GuestCreation {
  return (people) =>
    db.joinOwnedWrite("people", (tx) =>
      createGuests(
        { name: "people.create-guests.v1", people },
        {
          guestStatus,
          async create({ birthDate, ...person }) {
            const { id } = await tx.person.create({
              data: {
                ...person,
                birthDate: birthDate && dateObject(birthDate),
              },
              select: { id: true },
            });
            return id;
          },
          relate: (key) => relationships(tx).save(key),
        },
      ),
    );
}

const reduced = {
  email: null,
  phone: null,
  address: null,
  birthDate: null,
  leaderNote: null,
  officeNote: null,
} as const;

export function createGuestReduction(
  db: Database,
  { accountReference }: Pick<AccountReads, "accountReference">,
): GuestReduction {
  return (personIds) =>
    db.joinOwnedWrite("people", (tx) =>
      shortenGuests(
        { name: "people.shorten-guests.v1", personIds },
        {
          async findGuests(ids) {
            const guests = await tx.person.findMany({
              where: {
                id: { in: ids },
                status: { is: { name: guestStatusName } },
                attempts: { none: {} },
              },
              select: { id: true },
            });
            const found: string[] = [];
            for (const { id } of guests)
              if (!(await accountReference(id))) found.push(id);
            return found;
          },
          mergedInto: (ids) => mergedInto(tx, ids),
          async lastName(id) {
            const { lastName } = await tx.person.findUniqueOrThrow({
              where: { id },
              select: { lastName: true },
            });
            return lastName;
          },
          async reduce(id, lastName) {
            await tx.relationship.deleteMany({
              where: { OR: [{ sourceId: id }, { targetId: id }] },
            });
            await tx.person.update({
              where: { id },
              data: { ...reduced, lastName },
            });
            await db.forgetHistory("Person", [id]);
          },
        },
      ),
    );
}
