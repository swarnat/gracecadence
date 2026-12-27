import { guestStatusName } from "@gemeinde/contracts/people";
import type { Database } from "../../database";
import type { GuestStatus } from "../../people-use-cases";

export function createGuestStatus(db: Database): GuestStatus {
  return () =>
    db.joinOwnedWrite("administration", async (tx) => {
      const { id } = await tx.personStatus.upsert({
        where: { name: guestStatusName },
        create: { name: guestStatusName },
        update: {},
        select: { id: true },
      });
      return id;
    });
}
