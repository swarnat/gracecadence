import { shiftDay } from "@gemeinde/foundation";
import { monthsBetween, shiftMonth } from "./months.js";

type Basis = "FLOW" | "STOCK";

/** How far back months are stored; older ones are counted when needed. */
const closedMonths = 24;
/** Days after a month in which its last day can still be counted. */
const stockGraceDays = 7;

/**
 * The months whose numbers can be stored on the day. What happened in a month
 * stays open for the whole next month, so that late entries still count. What
 * exists is counted right after the last day; once that is missed, nobody can
 * tell it any more, and the month stays without a number.
 */
export function monthsToClose(basis: Basis, today: string) {
  const current = today.slice(0, 7);
  if (basis === "FLOW")
    return monthsBetween(
      shiftMonth(current, -1 - closedMonths),
      shiftMonth(current, -2),
    );
  return today <= shiftDay(current + "-01", stockGraceDays - 1)
    ? [shiftMonth(current, -1)]
    : [];
}

/** Whether the number of an open month can be counted now. */
export function countsNow(basis: Basis, month: string, today: string) {
  return (
    basis === "FLOW" ||
    month === today.slice(0, 7) ||
    monthsToClose(basis, today).includes(month)
  );
}
