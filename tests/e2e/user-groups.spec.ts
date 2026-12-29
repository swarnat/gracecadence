import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";

test("trennt Benutzergruppen von den Gruppen der Gemeinde", async ({
  adminPage: page,
  api,
}) => {
  const team = "Team Begrüßung E2E";
  await fixtures(api).group(team);

  await page.goto(url() + "/verwaltung/benutzergruppen");
  const area = page.getByRole("region", { name: "Benutzergruppen" });
  const choice = area.getByLabel("Gruppe wählen");
  // The groups have loaded once the administrators of the seed appear.
  await expect(choice.getByRole("option")).not.toHaveCount(1);
  await expect(choice).not.toContainText(team);
  await area.getByRole("button", { name: "Benutzergruppe anlegen" }).click();
  const dialog = page.getByRole("dialog");
  // Only types that grant rights are offered here.
  await expect(dialog.getByLabel("Gruppentyp")).not.toContainText("Team");
  await dialog.getByLabel("Name").fill("Gemeindebüro E2E");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(
    area.getByRole("heading", { name: "Gemeindebüro E2E" }),
  ).toBeVisible();
  await expect(area.getByRole("heading", { name: "Treffen" })).toHaveCount(0);
  await area.getByRole("button", { name: "Mitglied hinzufügen" }).click();
  await expect(dialog.getByLabel("Person")).toBeVisible();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();

  await page.goto(url() + "/gruppen");
  const groups = page.getByLabel("Gruppe wählen");
  await expect(groups).toContainText(team);
  await expect(groups).not.toContainText("Gemeindebüro E2E");
  await page.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(dialog.getByLabel("Gruppentyp")).toContainText("Team");
  await expect(dialog.getByLabel("Gruppentyp")).not.toContainText(
    "Benutzergruppe",
  );
});
