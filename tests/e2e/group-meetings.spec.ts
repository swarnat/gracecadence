import { dayAfter } from "../../apps/api/test/support/dates";
import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";

test("plant Gruppentreffen einzeln und als Serie", async ({
  adminPage: page,
  api,
}) => {
  const group = await fixtures(api).group("Hauskreis E2E");
  await page.goto(url() + "/gruppen");
  await page.getByLabel("Gruppe wählen").selectOption(group.id);
  const meetings = page.getByRole("region", { name: "Treffen" });
  await expect(meetings).toContainText("Es sind keine Treffen geplant.");

  // The group name is the usual title of a meeting.
  await meetings.getByRole("button", { name: "Treffen anlegen" }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog.getByLabel("Titel")).toHaveValue("Hauskreis E2E");
  await dialog.getByLabel("Beginn").fill(dayAfter(3) + "T19:00");
  // The end moves along with the start.
  await expect(dialog.getByLabel("Ende", { exact: true })).toHaveValue(
    dayAfter(3) + "T21:00",
  );
  await dialog.getByLabel("Ort").fill("Bei Familie Beispiel");
  await dialog.getByLabel("Wiederholen").check();
  await dialog.getByLabel("Serienende").selectOption("count");
  await dialog.getByLabel("Anzahl Termine").fill("3");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const rows = meetings.getByRole("row", { name: "Hauskreis E2E" });
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("19:00–21:00");
  await expect(rows.first()).toContainText("Bei Familie Beispiel");

  // A change of one meeting leaves the others alone.
  await rows.nth(1).getByRole("button", { name: "bearbeiten" }).click();
  await dialog.getByLabel("Titel").fill("Grillabend");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(rows).toHaveCount(2);
  const barbecue = meetings.getByRole("row", { name: "Grillabend" });
  await expect(barbecue).toContainText("Einzeln geändert");

  await rows.first().getByRole("button", { name: "bearbeiten" }).click();
  await dialog
    .getByLabel("Umfang der Änderung")
    .selectOption("Alle kommenden Treffen der Serie");
  await dialog.getByLabel("Ort").fill("Gemeindehaus");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(rows.nth(1)).toContainText("Gemeindehaus");
  await expect(barbecue).toContainText("Bei Familie Beispiel");

  await barbecue.getByRole("button", { name: "entfernen" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Entfernen", exact: true })
    .click();
  await expect(barbecue).toHaveCount(0);
  await expect(rows).toHaveCount(2);

  await rows.first().getByRole("button", { name: "bearbeiten" }).click();
  await dialog.getByRole("button", { name: "Serie beenden" }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Serie beenden" })
    .click();
  await expect(meetings).toContainText("Es sind keine Treffen geplant.");
});
