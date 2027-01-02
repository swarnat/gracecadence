import type { Page } from "@playwright/test";
import { addDays, berlinDay, fromBerlin } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";
import { post } from "./support/api";

type Api = Parameters<typeof post>[0];

async function plannedEvent(api: Api, name: string) {
  const { id: campusId } = await post(api, "/api/admin/directory/campuses", {
    name,
  });
  const group = await post(api, "/api/event-groups", { name, campusId });
  const venue = await post(api, "/api/venues", {
    name,
    campusId,
    room: "Saal",
  });
  const day = berlinDay();
  await post(api, "/api/events", {
    title: "Treff " + name,
    venueId: venue.id,
    startsAt: fromBerlin(day + "T20:00"),
    endsAt: fromBerlin(addDays(day, 1) + "T01:00"),
    eventGroupId: group.id,
  });
  return group.id;
}

const campus = (page: Page) =>
  page.getByRole("combobox", { name: "Standort", exact: true });

test("schränkt Kalender und Dienstplan auf einen Standort ein", async ({
  adminPage: page,
  api,
}) => {
  await plannedEvent(api, "Filterstadt");
  const village = await plannedEvent(api, "Filterdorf");
  const calendarEntry = (name: string) =>
    page.getByText("Treff " + name).first();

  await page.goto(url() + "/kalender");
  await expect(calendarEntry("Filterdorf")).toBeVisible();
  await campus(page).selectOption({ label: "Filterstadt" });
  await expect(calendarEntry("Filterstadt")).toBeVisible();
  await expect(calendarEntry("Filterdorf")).toHaveCount(0);

  // The choice holds on other pages and after a reload.
  await page.goto(url() + "/dienstplan");
  await expect(
    page.getByRole("link", { name: "Treff Filterstadt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Treff Filterdorf" }),
  ).toHaveCount(0);

  // A link to an event group shows it whatever the campus.
  await page.goto(url() + "/dienstplan?eventGroupId=" + village);
  await expect(
    page.getByRole("link", { name: "Treff Filterdorf" }),
  ).toBeVisible();
  await expect(campus(page)).toBeHidden();

  await page.goto(url() + "/kalender");
  await campus(page).selectOption({ label: "Alle Standorte" });
  await expect(calendarEntry("Filterdorf")).toBeVisible();
});
