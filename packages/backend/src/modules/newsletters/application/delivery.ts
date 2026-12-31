/** Mails that one issue hands over per minute, so that others get through. */
const mailsPerMinute = 100;

export type IssueRecipient = {
  subscriptionId: string;
  personId: string | null;
  email: string;
};
export interface DeliveryTransaction {
  /**
   * Takes an issue on its way with the subscription that it reached last;
   * null once it is finished.
   */
  claim(
    issueId: string,
  ): Promise<{ after: string | null; startedAt: Date } | null>;
  /** The next confirmed subscriptions as of the start, in a fixed order. */
  subscriptions(
    issueId: string,
    range: { after: string | null; startedAt: Date; limit: number },
  ): Promise<{ id: string; personId: string | null; email: string | null }[]>;
  /** Queues nothing if the address already got the issue. */
  enqueue(issueId: string, recipient: IssueRecipient): Promise<void>;
  /** Remembers how far it got; without `after` the issue is finished. */
  advance(
    issueId: string,
    progress: { after: string | null; count: number },
  ): Promise<void>;
  continueLater(issueId: string): Promise<void>;
}

/**
 * Hands over the next mails of an issue in one transaction and remembers how
 * far it got, so a job that starts again goes on from there.
 */
export function deliverIssue(
  issueId: string,
  port: {
    inTransaction<T>(work: (tx: DeliveryTransaction) => Promise<T>): Promise<T>;
  },
) {
  return port.inTransaction(async (tx) => {
    const issue = await tx.claim(issueId);
    if (!issue) return;
    const rows = await tx.subscriptions(issueId, {
      ...issue,
      limit: mailsPerMinute,
    });
    let count = 0;
    for (const { id, personId, email } of rows) {
      if (!email) continue;
      await tx.enqueue(issueId, { subscriptionId: id, personId, email });
      count++;
    }
    const last = rows.length === mailsPerMinute ? rows.at(-1) : undefined;
    await tx.advance(issueId, { after: last?.id ?? null, count });
    if (last) await tx.continueLater(issueId);
  });
}
