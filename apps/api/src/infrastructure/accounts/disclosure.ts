import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { Database } from "../../database";
import { instantLabel } from "../../primitives";

type AccountSections =
  "accounts" | "sessions" | "accountLinks" | "calendarFeeds";

/** Accounts of the people without any credentials. */
export const createAccountDisclosure =
  (database: Database): DisclosureOf<AccountSections> =>
  async (personIds) => {
    const db = database.readClient("accounts");
    const own = { personId: { in: personIds } };
    const ofAccount = { account: { is: own } };
    const accounts = await db.userAccount.findMany({
      where: own,
      select: {
        personId: true,
        email: true,
        totpSecret: true,
        archivedAt: true,
      },
    });
    const codes = await db.recoveryCode.count({ where: own });
    const sessions = await db.session.findMany({
      where: ofAccount,
      select: { lastUsedAt: true, expiresAt: true, revokedAt: true },
      orderBy: { expiresAt: "desc" },
    });
    const links = await db.accountToken.findMany({
      where: own,
      select: {
        kind: true,
        email: true,
        createdAt: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    const feeds = await db.calendarFeedToken.findMany({
      where: { OR: [own, ofAccount] },
      select: {
        eventGroup: { select: { name: true } },
        createdAt: true,
        revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return {
      accounts: accounts.map(({ email, totpSecret, archivedAt }) => ({
        email,
        secondFactor: !!totpSecret,
        recoveryCodes: codes,
        archivedAt: instantLabel(archivedAt),
      })),
      sessions: sessions.map(({ lastUsedAt, expiresAt, revokedAt }) => ({
        lastUsedAt: lastUsedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        revokedAt: instantLabel(revokedAt),
      })),
      accountLinks: links.map((link) => ({
        ...link,
        createdAt: link.createdAt.toISOString(),
        expiresAt: link.expiresAt.toISOString(),
        usedAt: instantLabel(link.usedAt),
        revokedAt: instantLabel(link.revokedAt),
      })),
      calendarFeeds: feeds.map(({ eventGroup, createdAt, revokedAt }) => ({
        eventGroup: eventGroup?.name ?? null,
        createdAt: createdAt.toISOString(),
        revokedAt: instantLabel(revokedAt),
      })),
    };
  };
