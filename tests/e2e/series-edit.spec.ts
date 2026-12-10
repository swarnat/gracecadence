import { requireFixture } from "../fixture";
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";
import { ADMIN, PASSWORD } from "../../apps/api/test/environment";
import { berlinDay, addDays, dayIndex } from "../../apps/web/src/date";
const url = () => requireFixture(process.env.GEMEINDE_E2E_URL);

let adminCookies: Awaited<ReturnType<BrowserContext["cookies"]>>;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const response = await context.request.post(url() + "/api/auth/login", {
      data: { email: ADMIN, password: PASSWORD },
    });
    await expect(response).toBeOK();
    adminCookies = await context.cookies();
  } finally {
    await context.close();
  }
});

async function post<T = { id: string }>(
  api: APIRequestContext,
  path: string,
  data: object,
): Promise<T> {
  const response = await api.post(url() + path, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}
for (const scope of ["following", "all", "single"] as const)
  test(`existing series rule editing: ${scope}`, async ({ page }) => {
    await page.context().addCookies(adminCookies);
    const campus = await post(page.request, "/api/admin/directory/campuses", {
      name: `Edit series ${scope}`,
    });
    const venue = await post(page.request, "/api/venues", {
      name: `Edit hall ${scope}`,
      room: "Saal",
      campusId: campus.id,
    });
    const group = await post(page.request, "/api/event-groups", {
      name: `Edit group ${scope}`,
      campusId: campus.id,
    });
    const startDate = addDays(berlinDay(), 7);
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
      page.request,
      "/api/calendar/series",
      {
        title: `Edit series ${scope}`,
        venueId: venue.id,
        eventGroupId: group.id,
        rule,
      },
    );
    const id = requireFixture(series.eventIds[1]);
    const selectedDate = addDays(startDate, 7);
    if (scope === "all") {
      // Cover Calendar's pending rule path as well as EventPage's path.
      await page.goto(url() + "/kalender?eventGroupId=" + group.id);
      await expect(page.locator(".calendar-grid")).toBeVisible();
      for (
        let week = 0;
        week < 3 &&
        !(await page.locator(`[data-date="${selectedDate}"]`).count());
        week++
      )
        await page.getByRole("button", { name: "Nächster Zeitraum" }).click();
      const originalDay = page.locator(`[data-date="${selectedDate}"]`);
      const destinationDate = addDays(
        selectedDate,
        dayIndex(selectedDate) === 6 ? -1 : 1,
      );
      const tile = originalDay
        .locator(".calendar-event")
        .filter({ hasText: `Edit series ${scope}` });
      await tile.dragTo(page.locator(`[data-date="${destinationDate}"]`));
      // Restore the schedule so this is strictly a recurrence-only edit.
      await page
        .getByRole("dialog")
        .getByLabel("Beginn", { exact: true })
        .fill(selectedDate + "T10:00");
      await page
        .getByRole("dialog")
        .getByLabel("Ende", { exact: true })
        .fill(selectedDate + "T11:00");
    } else {
      await page.goto(url() + "/events/" + id);
      await page
        .getByRole("button", { name: "Bearbeiten", exact: true })
        .click();
    }
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Umfang der Änderung").selectOption(scope);
    if (scope !== "single") {
      await expect(dialog.getByLabel("Intervall", { exact: true })).toHaveValue(
        "1",
      );
      await expect(dialog.getByLabel("Anzahl Termine")).toHaveValue("4");
      await dialog.getByLabel("Intervall", { exact: true }).fill("2");
      await dialog.getByLabel("Anzahl Termine").fill("3");
    } else
      await expect(dialog.getByLabel("Intervall", { exact: true })).toHaveCount(
        0,
      );
    const previewRequest = page.waitForRequest(
      (request) =>
        request.url().endsWith(`/api/events/${id}/preview-change`) &&
        request.method() === "POST",
    );
    await dialog
      .getByRole("button", { name: "Speichern", exact: true })
      .click();
    const preview = (await previewRequest).postDataJSON() as {
      scope: string;
      rule?: unknown;
    };
    expect(preview.scope).toBe(scope);
    if (scope === "single") expect(preview).not.toHaveProperty("rule");
    else
      expect(preview.rule).toMatchObject({
        frequency: "weekly",
        interval: 2,
        count: 3,
        weekdays: rule.weekdays,
      });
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
    expect(confirmation.rule).toEqual(preview.rule);
    if (scope === "single") expect(confirmation).not.toHaveProperty("rule");
    await expect(dialog).toHaveCount(0);
    const stored = await page.request.get(url() + "/api/events/" + id);
    // Rule edits can replace this occurrence; inspect the saved series through a surviving occurrence.
    if (scope === "single") {
      const event = (await stored.json()) as {
        appointment: { detached: boolean };
      };
      expect(event.appointment.detached).toBe(true);
    } else {
      const filter = new URLSearchParams({
        from: startDate + "T00:00:00Z",
        to: addDays(startDate, 90) + "T00:00:00Z",
        eventGroupId: group.id,
      });
      const rows = (await (
        await page.request.get(url() + "/api/events?" + filter.toString())
      ).json()) as {
        appointment: { seriesId: string; recurrenceRule: unknown };
      }[];
      const next = rows.filter(
        (row) => scope === "all" || row.appointment.seriesId !== series.id,
      );
      expect(next).toHaveLength(3);
      expect(requireFixture(next[0]).appointment.recurrenceRule).toMatchObject({
        interval: 2,
        count: 3,
      });
    }
  });
