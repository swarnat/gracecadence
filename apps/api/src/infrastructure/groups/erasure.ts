import type { Database } from "../../database";

export const createMembershipErasure =
  (db: Database) => (personIds: string[]) =>
    db.joinOwnedWrite("groups", async ({ membership }) => {
      await membership.deleteMany({ where: { personId: { in: personIds } } });
    });
