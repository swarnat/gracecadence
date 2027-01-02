import { monthsBetween, shiftMonth } from "./months.js";

type Basis = "FLOW" | "STOCK";

/** How far back months are stored; older ones are counted when needed. */
const closedMonths = 24;

/**
 * The months whose numbers can be stored on the day. What happened in a month
 * stays open for the whole next month, so that late entries still count. What
 * exists is counted on the next day; once that is missed, nobody can tell it
 * any more, and the month stays without a number.
 */
export function monthsToClose(basis: Basis, today: string) {
  const current = today.slice(0, 7);
  if (basis === "FLOW")
    return monthsBetween(
      shiftMonth(current, -1 - closedMonths),
      shiftMonth(current, -2),
    );
  return today === current + "-01" ? [shiftMonth(current, -1)] : [];
}

/** Whether the number of an open month can be counted now. */
export function countsNow(basis: Basis, month: string, today: string) {
  return (
    basis === "FLOW" ||
    month === today.slice(0, 7) ||
    monthsToClose(basis, today).includes(month)
  );
}
