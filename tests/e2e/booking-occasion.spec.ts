import { expect, test, url } from "./fixtures";
import { fixtures, post } from "./support/api";
import { nextSunday } from "./support/calendar";
import { choose } from "./support/select";

test("zeigt bei Buchungen und Anfragen, wofür und von wem gebucht wird", async ({
  adminPage: page,
  api,
}) => {
  const campus = await post(api, "/api/admin/directory/campuses", {
    name: "Buchungszweck E2E",
  });
  const approvers = await fixtures(api).group("Fuhrpark Zweck E2E");
  await post(api, "/api/resources", {
    name: "Bus Zweck E2E",
    campusId: campus.id,
    kind: "VEHICLE",
    mode: "APPROVAL",
    approvalGroupId: approvers.id,
    venueId: null,
  });
  await page.goto(url() + "/ressourcen");
  await page
    .getByLabel("Tag", { exact: true })
    .and(page.locator("input[type=date]"))
    .fill(nextSunday());
  const bus = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Bus Zweck E2E" }) });
  await bus.getByRole("button", { name: "Ressource buchen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Zweck" })
    .fill("Ausflug der Senioren");
  await dialog.getByRole("button", { name: "Buchung absenden" }).click();
  await expect(bus).toContainText("Ausflug der Senioren");
  await expect(bus).toContainText("Gebucht von");

  // The note can follow later, together with a person.
  await fixtures(api).person("Gerda", "Buchungsgast");
  await bus.getByRole("button", { name: "Angaben ändern" }).click();
  await dialog
    .getByRole("textbox", { name: "Zweck" })
    .fill("Ausflug der Senioren mit Kaffee");
  await choose(dialog.getByLabel("Gebucht für"), "Gerda Buchungsgast");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(bus).toContainText("Senioren mit Kaffee");
  await expect(bus).toContainText("Gebucht für Gerda Buchungsgast");
  await page.getByRole("button", { name: "Woche" }).click();
  await expect(bus).toContainText("Ausflug der Senioren");

  await page.getByLabel("Offene Buchungsanfragen").check();
  const request = page
    .getByRole("article")
    .filter({ hasText: "Bus Zweck E2E" });
  await expect(request).toContainText("Ausflug der Senioren");
  await expect(request).toContainText("Gebucht von");
});
