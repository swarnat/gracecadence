import { createGuests } from "@gemeinde/backend/people";
import type { Database } from "../../database";
import type { GuestCreation, GuestStatus } from "../../people-use-cases";
import { dateObject } from "../../primitives";
import { relationships } from "./transactions";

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
