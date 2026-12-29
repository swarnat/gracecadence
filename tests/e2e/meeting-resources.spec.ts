import { fromBerlin } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";
import { fixtures, post } from "./support/api";
import { nextSunday } from "./support/calendar";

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
    startsAt: fromBerlin(day + "T18:00"),
    endsAt: fromBerlin(day + "T20:00"),
  });
  const { id } = await fixtures(api).group("Jugendkreis E2E");
  await page.goto(url() + "/gruppen");
  await page.getByLabel("Gruppe wählen").selectOption(id);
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
