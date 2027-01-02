import { expect, type Locator, type Page } from "@playwright/test";
import { addDays, dayIndex } from "../../../apps/web/src/date";
import { requireFixture } from "../../fixture";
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

/**
 * Drags a calendar tile to another day of the same week.
 *
 * The loading bar above the grid disappears after the tiles render and shifts
 * the grid upwards. Dragging before that grabs whatever sits at the old
 * position, often another test's event on the same day. So the drag waits for
 * the tile and for the end of loading. The whole day takes the drop, also
 * where another event lies.
 */
export async function dragTileToDay(tile: Locator, page: Page, day: string) {
  await expect(tile).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await tile.scrollIntoViewIfNeeded();
  const target = page.locator(`[data-date="${day}"]`);
  const [from, to] = [await tile.boundingBox(), await target.boundingBox()];
  // At the height of the tile; scrolling to the heading would end the drag.
  await tile.dragTo(target, {
    targetPosition: {
      x: 10,
      y: requireFixture(from).y - requireFixture(to).y + 10,
    },
  });
}
