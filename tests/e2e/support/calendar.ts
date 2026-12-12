import type { Page } from "@playwright/test";
import { addDays, dayIndex } from "../../../apps/web/src/date";
import { today } from "../../../apps/api/test/support/dates";

/** The first Sunday after today, never today itself. */
export function nextSunday() {
  return addDays(today, 7 - ((dayIndex(today) + 1) % 7));
}

/** Monday of the calendar week that contains the day. */
function weekStart(day: string) {
  return addDays(day, -dayIndex(day));
}

/**
 * Pages the week view of the calendar from the current week to the week of
 * the day. The number of clicks follows from the dates alone.
 */
export async function showWeekOf(page: Page, day: string) {
  const weeks =
    (Date.parse(weekStart(day)) - Date.parse(weekStart(today))) /
    (7 * 86400000);
  for (let week = 0; week < weeks; week++)
    await page.getByRole("button", { name: "Nächster Zeitraum" }).click();
}
