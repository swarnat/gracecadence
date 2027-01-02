import type { Page } from "@playwright/test";
import {
  addDays,
  berlinDay,
  dayIndex,
  fromBerlin,
} from "../../apps/web/src/date";
import { requireFixture } from "../fixture";
import { expect, test, url } from "./fixtures";
import { post } from "./support/api";

type Api = Parameters<typeof post>[0];

const origin = "https://www.abnahme.example";
const startTime = "10:00";
const movedTime = "11:30";

/** A weekly service that starts tomorrow, and an event nobody publishes. */
async function planServices(api: Api) {
  const { id: campusId } = await post(api, "/api/admin/directory/campuses", {
    name: "Abnahmeort",
  });
  const group = await post(api, "/api/event-groups", {
    name: "Abnahmegottesdienste",
    campusId,
  });
  const venue = await post(api, "/api/venues", {
    name: "Abnahmekirche",
    campusId,
    room: "Saal",
  });
  const day = addDays(berlinDay(), 1);
  const series = await post<{ eventIds: string[] }>(
    api,
    "/api/calendar/series",
    {
      title: "Abnahmegottesdienst",
      venueId: venue.id,
      eventGroupId: group.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [dayIndex(day) + 1],
        startDate: day,
        localTime: startTime,
        durationMinutes: 60,
        count: 3,
      },
    },
  );
  const at = (time: string) => ({
    venueId: venue.id,
    startsAt: fromBerlin(`${day}T${time}`),
    endsAt: fromBerlin(day + "T12:30"),
  });
  await post(api, "/api/events", {
    ...at(startTime),
    title: "Interne Abnahmeprobe",
    eventGroupId: group.id,
  });
  return { id: requireFixture(series.eventIds[0]), at };
}

/** Every place where a visitor can see the published events. */
async function publicViews(api: Api, page: Page) {
  const origins = await api.post(url() + "/api/admin/embed-origins", {
    data: { website: origin },
  });
  expect(origins.ok(), await origins.text()).toBe(true);
  await page.goto(url() + "/verwaltung/bildschirme");
  await page.getByLabel("Name").fill("Abnahme");
  await page.getByLabel("Standort").selectOption({ label: "Abnahmeort" });
  await page.getByRole("button", { name: "Anlegen" }).click();
  const screen = await page
    .getByRole("link", { name: "Öffentliche Seite öffnen" })
    .getAttribute("href");
  return {
    list: url() + "/oeffentlich/termine",
    embedded: url() + "/einbetten/termine",
    screen: url() + requireFixture(screen),
  };
}

test("zeigt eine verlegte Gottesdienstserie überall mit neuer Zeit", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const service = await planServices(api);
  await page.goto(url() + "/events/" + service.id);
  const panel = page.getByRole("region", { name: "Öffentlichkeit" });
  await panel.getByRole("button", { name: "Veröffentlichen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Gilt für").selectOption({ label: "Alle Termine" });
  await dialog.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(panel).toContainText("Alle können diesen Termin ohne Konto");
  const views = await publicViews(api, page);

  /** Opens all views like a new visitor, whose browser cached nothing. */
  async function seeEverywhere(time: string) {
    const context = await browser.newContext();
    await context.route(origin + "/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><title>Website</title><iframe src="${views.embedded}"></iframe>`,
      }),
    );
    const visitor = await context.newPage();
    await visitor.goto(views.list);
    const entries = visitor
      .getByRole("listitem")
      .filter({ hasText: "Abnahmegottesdienst" });
    await expect(entries).toHaveCount(3);
    await expect(entries.first()).toContainText(time);
    await expect(visitor.getByText("Interne Abnahmeprobe")).toHaveCount(0);

    await visitor.goto(origin + "/");
    const frame = visitor.frameLocator("iframe");
    await expect(
      frame
        .getByRole("listitem")
        .filter({ hasText: "Abnahmegottesdienst" })
        .first(),
    ).toContainText(time);
    await expect(frame.getByText("Interne Abnahmeprobe")).toHaveCount(0);

    await visitor.goto(views.screen);
    await expect(visitor.getByText("Morgen, " + time)).toBeVisible();
    await expect(visitor.getByText("Interne Abnahmeprobe")).toHaveCount(0);
    await context.close();
  }

  await seeEverywhere(startTime);
  const current = await api.get(`${url()}/api/events/${service.id}`);
  const { appointment } = (await current.json()) as {
    appointment: { revision: number };
  };
  const moved = await api.patch(
    `${url()}/api/calendar/series/occurrences/${service.id}`,
    {
      data: {
        scope: "single",
        schedule: { title: "Abnahmegottesdienst", ...service.at(movedTime) },
        expectedRevision: appointment.revision,
      },
    },
  );
  expect(moved.ok(), await moved.text()).toBe(true);
  await seeEverywhere(movedTime);
});
