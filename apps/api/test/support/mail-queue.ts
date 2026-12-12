import type { PrismaClient } from "@prisma/client";

/**
 * Cancels undelivered mails with the given keys and removes their queued jobs.
 *
 * The API delivers one mail per polling second. A case that queues many
 * notifications it does not inspect would otherwise delay the mails that
 * later cases wait for, because every file shares the same queue.
 */
export async function discardQueuedMail(db: PrismaClient, keys: string[]) {
  const queued = await db.outboundMail.findMany({
    where: { key: { in: keys }, sentAt: null, canceledAt: null },
    select: { id: true },
  });
  const ids = queued.map(({ id }) => id);
  await db.outboundMail.updateMany({
    where: { id: { in: ids } },
    data: { canceledAt: new Date(), encrypted: "" },
  });
  await db.$executeRaw`
    DELETE FROM pgboss.job
    WHERE name = 'gemeinde-mail' AND state IN ('created', 'retry')
      AND data->>'id' = ANY(${ids})`;
}
