import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { openChoice } from "./support/select";

test("trennt Benutzergruppen von den Gruppen der Gemeinde", async ({
  adminPage: page,
  api,
}) => {
  const team = "Team Begrüßung E2E";
  await fixtures(api).group(team);

  await page.goto(url() + "/verwaltung/benutzergruppen");
  const area = page.getByRole("region", { name: "Benutzergruppen" });
  const choice = area.getByLabel("Gruppe wählen");
  await expect(await openChoice(choice)).not.toContainText([team]);
  await page.keyboard.press("Escape");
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
  // Searching, because a long list only holds the entries in view.
  const listed = await openChoice(groups);
  await groups.fill(team);
  await expect(listed).toHaveText([team]);
  await groups.fill("Gemeindebüro E2E");
  await expect(listed).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(dialog.getByLabel("Gruppentyp")).toContainText("Team");
  await expect(dialog.getByLabel("Gruppentyp")).not.toContainText(
    "Benutzergruppe",
  );
});
