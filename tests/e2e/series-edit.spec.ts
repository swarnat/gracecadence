import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect, test, url } from "./fixtures";
import { get, post } from "./support/api";
import { dragTileToDay, showWeekOf } from "./support/calendar";
import { dayAfter } from "../../apps/api/test/support/dates";
import { addDays, dayIndex } from "../../apps/web/src/date";
import { requireFixture } from "../fixture";

type Scope = "following" | "all" | "single";
type Rows = { appointment: { seriesId: string; recurrenceRule: unknown } }[];

/** A weekly series of four occurrences that starts in a week. */
async function createSeries(api: APIRequestContext, scope: Scope) {
  const campus = await post(api, "/api/admin/directory/campuses", {
    name: `Edit series ${scope}`,
  });
  const venue = await post(api, "/api/venues", {
    name: `Edit hall ${scope}`,
    room: "Saal",
    campusId: campus.id,
  });
  const group = await post(api, "/api/event-groups", {
    name: `Edit group ${scope}`,
    campusId: campus.id,
  });
  const startDate = dayAfter(7);
  const rule = {
    frequency: "weekly",
    interval: 1,
    weekdays: [dayIndex(startDate) + 1],
    startDate,
    localTime: "10:00",
    durationMinutes: 60,
    count: 4,
  };
  const series = await post<{ id: string; eventIds: string[] }>(
    api,
    "/api/calendar/series",
    {
      title: `Edit series ${scope}`,
      venueId: venue.id,
      eventGroupId: group.id,
      rule,
    },
  );
  return {
    series,
    rule,
    groupId: group.id,
    startDate,
    // The second occurrence is the one that gets edited.
    id: requireFixture(series.eventIds[1]),
    selectedDate: addDays(startDate, 7),
  };
}

async function editFromEventPage(page: Page, id: string, scope: Scope) {
  await page.goto(url() + "/events/" + id);
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Umfang der Änderung").selectOption(scope);
  return dialog;
}

/** Changes interval and count of a rule that still has its defaults. */
async function changeRecurrence(dialog: Locator) {
  const interval = dialog.getByLabel("Intervall", { exact: true });
  await expect(interval).toHaveValue("1");
  await expect(dialog.getByLabel("Anzahl Termine")).toHaveValue("4");
  await interval.fill("2");
  await dialog.getByLabel("Anzahl Termine").fill("3");
}

/** Saves, confirms the preview and returns both request bodies. */
async function saveAndConfirm(page: Page, dialog: Locator, id: string) {
  const previewRequest = page.waitForRequest(
    (request) =>
      request.url().endsWith(`/api/events/${id}/preview-change`) &&
      request.method() === "POST",
  );
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  const preview = (await previewRequest).postDataJSON() as {
    scope: string;
    rule?: unknown;
  };
  const confirmationRequest = page.waitForRequest(
    (request) =>
      request.url().endsWith(`/api/calendar/series/occurrences/${id}`) &&
      request.method() === "PATCH",
  );
  await dialog
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  const confirmation = (await confirmationRequest).postDataJSON() as {
    rule?: unknown;
  };
  await expect(dialog).toHaveCount(0);
  return { preview, confirmation };
}

/** Occurrences of the event group in the 90 days after the series start. */
function occurrences(
  api: APIRequestContext,
  groupId: string,
  startDate: string,
) {
  const filter = new URLSearchParams({
    from: startDate + "T00:00:00Z",
    to: addDays(startDate, 90) + "T00:00:00Z",
    eventGroupId: groupId,
  });
  return get<Rows>(api, "/api/events?" + filter.toString());
}

const changedRule = { interval: 2, count: 3 };

test("existing series rule editing: following splits off a new series", async ({
  adminPage: page,
}) => {
  const fixture = await createSeries(page.request, "following");
  const dialog = await editFromEventPage(page, fixture.id, "following");
  await changeRecurrence(dialog);
  const { preview, confirmation } = await saveAndConfirm(
    page,
    dialog,
    fixture.id,
  );
  expect(preview.scope).toBe("following");
  expect(preview.rule).toMatchObject({
    frequency: "weekly",
    ...changedRule,
    weekdays: fixture.rule.weekdays,
  });
  expect(confirmation.rule).toEqual(preview.rule);
  // Rule edits replace the occurrence; inspect the series that follows it.
  const rows = await occurrences(
    page.request,
    fixture.groupId,
    fixture.startDate,
  );
  const next = rows.filter(
    (row) => row.appointment.seriesId !== fixture.series.id,
  );
  expect(next).toHaveLength(3);
  expect(requireFixture(next[0]).appointment.recurrenceRule).toMatchObject(
    changedRule,
  );
});

test("existing series rule editing: all applies a calendar drag as a rule-only edit", async ({
  adminPage: page,
}) => {
  const fixture = await createSeries(page.request, "all");
  // Covers the pending rule path of the calendar as well as the event page.
  await page.goto(url() + "/kalender?eventGroupId=" + fixture.groupId);
  await expect(page.locator(".calendar-grid")).toBeVisible();
  await showWeekOf(page, fixture.selectedDate);
  const destinationDate = addDays(
    fixture.selectedDate,
    dayIndex(fixture.selectedDate) === 6 ? -1 : 1,
  );
  await dragTileToDay(
    page
      .locator(`[data-date="${fixture.selectedDate}"]`)
      .locator(".calendar-event")
      .filter({ hasText: "Edit series all" }),
    page,
    destinationDate,
  );
  const dialog = page.getByRole("dialog");
  // Restore the schedule so this is strictly a recurrence-only edit.
  await dialog
    .getByLabel("Beginn", { exact: true })
    .fill(fixture.selectedDate + "T10:00");
  await dialog
    .getByLabel("Ende", { exact: true })
    .fill(fixture.selectedDate + "T11:00");
  await dialog.getByLabel("Umfang der Änderung").selectOption("all");
  await changeRecurrence(dialog);
  const { preview, confirmation } = await saveAndConfirm(
    page,
    dialog,
    fixture.id,
  );
  expect(preview.scope).toBe("all");
  expect(preview.rule).toMatchObject({
    frequency: "weekly",
    ...changedRule,
    weekdays: fixture.rule.weekdays,
  });
  expect(confirmation.rule).toEqual(preview.rule);
  const rows = await occurrences(
    page.request,
    fixture.groupId,
    fixture.startDate,
  );
  expect(rows).toHaveLength(3);
  expect(requireFixture(rows[0]).appointment.recurrenceRule).toMatchObject(
    changedRule,
  );
});

test("existing series rule editing: single detaches the occurrence without a rule", async ({
  adminPage: page,
}) => {
  const fixture = await createSeries(page.request, "single");
  const dialog = await editFromEventPage(page, fixture.id, "single");
  await expect(dialog.getByLabel("Intervall", { exact: true })).toHaveCount(0);
  const { preview, confirmation } = await saveAndConfirm(
    page,
    dialog,
    fixture.id,
  );
  expect(preview.scope).toBe("single");
  expect(preview).not.toHaveProperty("rule");
  expect(confirmation).not.toHaveProperty("rule");
  const event = await get<{ appointment: { detached: boolean } }>(
    page.request,
    "/api/events/" + fixture.id,
  );
  expect(event.appointment.detached).toBe(true);
});
