import { shiftDay } from "@gemeinde/foundation";

/**
 * Deletes all answers to the questions of offers that ended longer ago than
 * the parish keeps them. Registrations and memberships stay. The nightly job
 * runs it; there is no actor.
 */
export async function deleteExpiredAnswers(port: {
  today(): string;
  /** Full days that answers stay after the last day of an offer. */
  retentionDays(): Promise<number>;
  /** Offers with answers that ended before the day. */
  findEndedBefore(day: string): Promise<string[]>;
  /** Does nothing if the offer has been extended meanwhile. */
  deleteAnswers(offerId: string, endedBefore: string): Promise<void>;
}) {
  const firstKept = shiftDay(port.today(), -(await port.retentionDays()));
  for (const offerId of await port.findEndedBefore(firstKept))
    await port.deleteAnswers(offerId, firstKept);
}
