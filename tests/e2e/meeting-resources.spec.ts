import { fromBerlin } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";
import { fixtures, post } from "./support/api";
import { nextSunday } from "./support/calendar";
import { choose } from "./support/select";

test("bucht einen Raum zusammen mit dem Treffen", async ({
  adminPage: page,
  api,
}) => {
  const campus = await post(api, "/api/admin/directory/campuses", {
    name: "Raumplanung E2E",
  });
  const room = await post(api, "/api/resources", {
    name: "Jugendraum E2E",
    campusId: campus.id,
    kind: "ROOM",
    mode: "DIRECT",
    approvalGroupId: null,
    venueId: null,
  });
  const day = nextSunday();
  await post(api, "/api/resources/bookings", {
    resourceId: room.id,
    purpose: "Kinderfest",
    startsAt: fromBerlin(day + "T18:00"),
    endsAt: fromBerlin(day + "T20:00"),
  });
  await fixtures(api).group("Jugendkreis E2E");
  await page.goto(url() + "/gruppen");
  await choose(page.getByLabel("Gruppe wählen"), "Jugendkreis E2E");
  const meetings = page.getByRole("region", { name: "Treffen" });
  await meetings.getByRole("button", { name: "Treffen anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Beginn").fill(day + "T19:00");
  await dialog.getByLabel("Jugendraum E2E").check();
  // The room is the place as well, as long as nobody entered another one.
  await expect(dialog.getByLabel("Ort")).toHaveValue("Jugendraum E2E");
  await dialog.getByLabel("Jugendraum E2E").uncheck();
  await expect(dialog.getByLabel("Ort")).toHaveValue("");
  await dialog.getByLabel("Jugendraum E2E").check();
  const occupied = dialog.getByText("Belegt:");
  await expect(occupied).toBeVisible();
  await dialog.getByLabel("Beginn").fill(day + "T20:00");
  await expect(dialog.getByLabel("Ende", { exact: true })).toHaveValue(
    day + "T22:00",
  );
  await expect(occupied).toHaveCount(0);

  // A failed check must not look like a free room.
  const checks = "**/api/meetings/check-resources";
  const unchecked = dialog.getByText("Verfügbarkeit nicht geprüft");
  await page.route(checks, (route) => route.abort());
  await dialog.getByLabel("Beginn").fill(day + "T20:30");
  await expect(unchecked).toBeVisible();
  await page.unroute(checks);
  await dialog.getByLabel("Beginn").fill(day + "T20:00");
  await expect(unchecked).toHaveCount(0);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const row = meetings.getByRole("row", { name: "Jugendkreis E2E" });
  await expect(row).toContainText("Bestätigt");

  // Back into the occupied time, the booking becomes a request.
  await row.getByRole("button", { name: "bearbeiten" }).click();
  await expect(dialog.getByLabel("Jugendraum E2E")).toBeChecked();
  await dialog.getByLabel("Beginn").fill(day + "T19:00");
  await expect(occupied).toBeVisible();
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(row).toContainText("Angefragt");
});

test("entscheidet Buchungsanfragen einer Serie auf einmal", async ({
  adminPage: page,
  api,
}) => {
  const campus = await post(api, "/api/admin/directory/campuses", {
    name: "Serienfreigabe E2E",
  });
  const approvers = await fixtures(api).group("Hausteam E2E");
  const addRoom = (name: string) =>
    post(api, "/api/resources", {
      name,
      campusId: campus.id,
      kind: "ROOM",
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
      venueId: null,
    });
  const room = await addRoom("Saal Serienfreigabe E2E");
  const { id } = await fixtures(api).group("Hauskreis Serienfreigabe E2E");
  const day = nextSunday();
  await post(api, `/api/groups/${id}/meetings`, {
    title: "Treffen",
    location: "",
    eventId: null,
    startsAt: fromBerlin(day + "T18:00"),
    endsAt: fromBerlin(day + "T19:00"),
    resourceIds: [room.id],
    rule: {
      frequency: "weekly",
      interval: 1,
      weekdays: [7],
      startDate: day,
      localTime: "18:00",
      durationMinutes: 60,
      count: 3,
    },
  });
  // Stays open, so that the menu still has something to tell at the end.
  await post(api, "/api/resources/bookings", {
    resourceId: (await addRoom("Nebenraum Serienfreigabe E2E")).id,
    purpose: "Vorstandssitzung",
    startsAt: fromBerlin(day + "T18:00"),
    endsAt: fromBerlin(day + "T19:00"),
  });
  // The menu tells about the request, and the list shows it on any day.
  await page.goto(url() + "/kalender");
  const menu = page.getByRole("link", { name: "Ressourcen" });
  const badge = menu.getByRole("img", { name: "offen" });
  await expect(badge).toBeVisible();
  const waiting = Number(await badge.textContent());
  await menu.click();
  await page.getByLabel("Offene Buchungsanfragen").check();
  const requests = page.getByRole("region", {
    name: "Offene Buchungsanfragen",
  });
  const request = requests
    .getByRole("article")
    .filter({ hasText: "Saal Serienfreigabe E2E" });
  await expect(request).toHaveCount(1);
  const whole = request.getByLabel("Ganze Serie: 3 offene Anfragen");
  await expect(whole).toBeChecked();

  // Every request can still be decided on its own.
  await whole.uncheck();
  await expect(
    request.getByRole("button", { name: "Buchung bestätigen" }),
  ).toHaveCount(3);
  await whole.check();
  await request.getByRole("button", { name: "Serie bestätigen" }).click();
  await expect(requests.getByText("Entschiedene Anfragen: 3.")).toBeVisible();
  await expect(request).toHaveCount(0);
  await expect(badge).toHaveText(String(waiting - 1));
});
