import type { MoveSlot } from "@gemeinde/foundation";

type Exception = { date: string; detached: boolean };

/**
 * Finds the new slots of occurrences that somebody changed or removed on
 * their own. The slot is null if the changed series has none for it, or if
 * another exception holds it. Changed occurrences come before removed ones.
 */
export function exceptionSlots<T extends Exception>(
  exceptions: readonly T[],
  moveSlot: MoveSlot,
) {
  const taken = new Set<string>();
  return [...exceptions]
    .sort((a, b) => Number(b.detached) - Number(a.detached))
    .map((occurrence) => {
      const slot = moveSlot(occurrence.date);
      const date = slot !== null && !taken.has(slot) ? slot : null;
      if (date) taken.add(date);
      return { occurrence, date };
    });
}

/**
 * Orders the moves of omitted dates so that each destination is free. A date
 * without a destination, or with one that is omitted already, stays.
 */
export function skipMoves(
  dates: readonly string[],
  moveSlot: MoveSlot,
  intoNewSeries: boolean,
) {
  const occupied = new Set(intoNewSeries ? [] : dates);
  const moves: { from: string; to: string }[] = [];
  let waiting = [...dates];
  for (let progress = true; progress;) {
    const blocked = waiting.filter((from) => {
      const to = moveSlot(from);
      if (!to || (occupied.has(to) && to !== from)) return true;
      if (!intoNewSeries) occupied.delete(from);
      occupied.add(to);
      if (intoNewSeries || to !== from) moves.push({ from, to });
      return false;
    });
    progress = blocked.length < waiting.length;
    waiting = blocked;
  }
  return moves;
}
