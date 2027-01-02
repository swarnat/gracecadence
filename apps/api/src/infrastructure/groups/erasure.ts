import type { Database } from "../../database";

export const createMembershipErasure =
  (db: Database) => (personIds: string[]) =>
    db.joinOwnedWrite("groups", async ({ membership, groupContact }) => {
      const where = { personId: { in: personIds } };
      await membership.deleteMany({ where });
      await groupContact.deleteMany({ where });
    });
