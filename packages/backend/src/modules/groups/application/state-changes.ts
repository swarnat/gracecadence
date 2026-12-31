import type { MembershipStateChanged } from "@gemeinde/contracts/routines";
import { parishDay, shiftDay } from "@gemeinde/foundation";
import { stateOn, type MemberPeriod } from "../domain/membership.js";

export type MembershipStateChange = Pick<
  MembershipStateChanged,
  "groupId" | "personId" | "from" | "to" | "effectiveOn"
>;

const dateOf = (day: string) => new Date(day + "T00:00:00.000Z");
type Transition = Pick<MembershipStateChange, "from" | "to" | "effectiveOn">;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** The changes of the state that these periods bring after a day. */
function upcoming(periods: MemberPeriod[], today: Date): Transition[] {
  const limits = periods.flatMap(({ validFrom, validTo }) =>
    validTo ? [validFrom, validTo] : [validFrom],
  );
  const later = limits.filter((day) => day > today).map(dayOf);
  const days = [...new Set(later)].sort();
  return days
    .map((day) => ({
      from: stateOn(periods, dateOf(shiftDay(day, -1))),
      to: stateOn(periods, dateOf(day)),
      effectiveOn: day,
    }))
    .filter(({ from, to }) => from !== to);
}

const same = (one: Transition, other: Transition) =>
  one.from === other.from &&
  one.to === other.to &&
  one.effectiveOn === other.effectiveOn;

/**
 * Runs `work` and announces every change of the state that it brings today or
 * later. Saving the same state again announces nothing, and neither do entries
 * for the past that leave the state of today as it is.
 */
export async function announcingState<Result>(
  tx: {
    periods(groupId: string, personId: string): Promise<MemberPeriod[]>;
    announceState(change: MembershipStateChange): Promise<void>;
  },
  { groupId, personId, now }: { groupId: string; personId: string; now: Date },
  work: () => Promise<Result>,
) {
  const today = dateOf(parishDay(now));
  const before = await tx.periods(groupId, personId);
  const result = await work();
  const after = await tx.periods(groupId, personId);
  const current = {
    from: stateOn(before, today),
    to: stateOn(after, today),
    effectiveOn: dayOf(today),
  };
  const known = upcoming(before, today);
  const added = upcoming(after, today).filter(
    (change) => !known.some((other) => same(change, other)),
  );
  if (current.from !== current.to) added.unshift(current);
  for (const change of added)
    await tx.announceState({ groupId, personId, ...change });
  return result;
}
