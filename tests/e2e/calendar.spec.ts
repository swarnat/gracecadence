import { expect, test, url } from "./fixtures";
import { post, get } from "./support/api";
import { nextSunday } from "./support/calendar";
import { addDays, fromBerlin } from "../../apps/web/src/date";
import { requireFixture } from "../fixture";

test("legt Sonntagstermine mobil an und verschiebt einen einzelnen Termin", async ({
  adminPage: page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url() + "/kalender");
  const campus = await post(page.request, "/api/admin/directory/campuses", {
    name: "Mobiler Serienstandort",
  });
  const eventGroup = await post(page.request, "/api/event-groups", {
    name: "Mobile Sonntage",
    campusId: campus.id,
  });
  await post(page.request, "/api/venues", {
    name: "Mobiler Saal",
    campusId: campus.id,
    room: "Saal",
  });
  const sunday = nextSunday();
  await page.goto(url() + "/kalender?eventGroupId=" + eventGroup.id);
  await page.getByRole("button", { name: "Event anlegen" }).click();
  await page.getByLabel("Titel", { exact: true }).fill("Mobile Sonntagsserie");
  await page.getByLabel("Beginn", { exact: true }).fill(sunday + "T10:00");
  await page.getByLabel("Ende", { exact: true }).fill(sunday + "T11:00");
  await page.getByLabel("Wiederholen", { exact: true }).check();
  await page.getByLabel("Serienende").selectOption("count");
  await page.getByLabel("Anzahl Termine").fill("4");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    page.getByText("Serientermin", { exact: true }).first(),
  ).toBeVisible();
  const events = await get<
    { id: string; appointment: { startsAt: string; seriesId: string } }[]
  >(
    page.request,
    "/api/events?" +
      new URLSearchParams({
        eventGroupId: eventGroup.id,
        from: requireFixture(fromBerlin(sunday + "T00:00")),
        to: requireFixture(fromBerlin(addDays(sunday, 28) + "T00:00")),
      }).toString(),
  );
  expect(events).toHaveLength(4);
  const third = requireFixture(events[2]);
  await page.goto(url() + "/events/" + third.id);
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page
    .getByLabel("Beginn", { exact: true })
    .fill(addDays(sunday, 14) + "T11:00");
  await page
    .getByLabel("Ende", { exact: true })
    .fill(addDays(sunday, 14) + "T12:00");
  await page.getByLabel("Umfang der Änderung").selectOption("single");
  const request = page.waitForRequest(
    (req) =>
      req.method() === "PATCH" &&
      req.url().endsWith("/api/calendar/series/occurrences/" + third.id),
  );
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  expect((await request).postDataJSON() as unknown).toMatchObject({
    scope: "single",
  });
  await expect(page.getByText(/11:00/).first()).toBeVisible();
});

test("führt beim Anlegen eines Events ohne Ort zur Ortsverwaltung des Standorts", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/kalender");
  const office = page.request;
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "Ortloser Campus",
  });
  const group = await post(office, "/api/event-groups", {
    name: "Ortlose Gottesdienste",
    campusId: campus.id,
  });
  await page.reload();
  await page.getByRole("button", { name: "Event anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Eventgruppe").selectOption(group.id);
  await expect(
    dialog.getByText(
      "Am Standort dieser Eventgruppe ist noch kein Ort angelegt.",
    ),
  ).toBeVisible();
  await dialog
    .getByRole("link", { name: "Ort in der Verwaltung anlegen" })
    .click();
  await expect(page).toHaveURL(/\/verwaltung\?bereich=orte&standort=/);
  await expect(page.getByLabel("Standort")).toHaveValue(campus.id);
});
