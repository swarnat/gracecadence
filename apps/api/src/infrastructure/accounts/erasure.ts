import type { Database } from "../../database";

/** Deletes the accounts of the people with all sessions, links and codes. */
export const createAccountErasure = (db: Database) => (personIds: string[]) =>
  db.joinOwnedWrite("accounts", async (tx) => {
    const own = { personId: { in: personIds } };
    const ofAccount = { account: { is: own } };
    await tx.session.deleteMany({ where: ofAccount });
    await tx.calendarFeedToken.deleteMany({
      where: { OR: [own, ofAccount] },
    });
    await tx.accountToken.deleteMany({ where: own });
    await tx.recoveryCode.deleteMany({ where: own });
    await tx.userAccount.deleteMany({ where: own });
  });
