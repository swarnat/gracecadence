import type { MembershipStateChanged } from "@gemeinde/contracts/routines";
import { parishDay } from "@gemeinde/foundation";
import { stateOn, type MemberPeriod } from "../domain/membership.js";

export type MembershipStateChange = Pick<
  MembershipStateChanged,
  "groupId" | "personId" | "from" | "to" | "effectiveOn"
>;

/**
 * Runs `work` and announces a change of the state from a day on. Saving the
 * same state again announces nothing, and neither do entries for the past
 * that leave the state of today as it is.
 */
export async function announcingState<Result>(
  tx: {
    periods(groupId: string, personId: string): Promise<MemberPeriod[]>;
    announceState(change: MembershipStateChange): Promise<void>;
  },
  {
    groupId,
    personId,
    from: start,
    now,
  }: { groupId: string; personId: string; from: Date; now: Date },
  work: () => Promise<Result>,
) {
  const today = new Date(parishDay(now) + "T00:00:00.000Z");
  const day = start > today ? start : today;
  const state = async () => stateOn(await tx.periods(groupId, personId), day);
  const from = await state();
  const result = await work();
  const to = await state();
  if (from !== to)
    await tx.announceState({
      groupId,
      personId,
      from,
      to,
      effectiveOn: day.toISOString().slice(0, 10),
    });
  return result;
}
