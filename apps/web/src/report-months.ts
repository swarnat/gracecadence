import { maxReportMonths } from "@gemeinde/contracts/reports";
import { addDays } from "./date";

/** How far the choice of months reaches back and ahead. */
const reach = { back: 36, ahead: 6 } as const;

const firstDay = (month: string) => month + "-01";
const before = (month: string) => addDays(firstDay(month), -1).slice(0, 7);
const after = (month: string) => addDays(firstDay(month), 31).slice(0, 7);

/** The months to choose from, newest first. */
export function monthChoices(today: string) {
  const current = today.slice(0, 7);
  const months = [current];
  let last = current;
  for (let index = 0; index < reach.ahead; index += 1) {
    last = after(last);
    months.unshift(last);
  }
  let first = current;
  for (let index = 0; index < reach.back; index += 1) {
    first = before(first);
    months.push(first);
  }
  return months;
}

/**
 * Keeps the period valid after one end changed: the other one follows when it
 * would lie on the wrong side or too far away.
 */
export function fitPeriod(
  { from, to }: { from: string; to: string },
  changed: "from" | "to",
) {
  const index = (month: string) =>
    Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  const length = index(to) - index(from);
  if (length >= 0 && length < maxReportMonths) return { from, to };
  return changed === "from" ? { from, to: from } : { from: to, to };
}
