import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { choose, openChoice } from "./support/select";

test("findet Personen in einer langen Auswahl über die Suche", async ({
  adminPage: page,
  api,
}) => {
  const { group, person } = fixtures(api);
  await group("Suchkreis E2E");
  for (const [index, [first, last]] of [
    ["Jörg", "Suchmüller"] as const,
    ["Anna", "Suchmüller"] as const,
    ["Berta", "Suchmaier"] as const,
  ].entries())
    await person(first, last, { email: `suche${index}@example.test` });
  await page.goto(url() + "/gruppen");
  await choose(page.getByLabel("Gruppe wählen"), "Suchkreis E2E");
  await page.getByRole("button", { name: "Mitglied hinzufügen" }).click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByLabel("Person");
  const save = dialog.getByRole("button", { name: "Speichern" });
  // Without a person, the form is not sent.
  await save.click();
  await expect(select).toHaveJSProperty("validity.valid", false);

  // Neither case nor umlauts nor the order of the names matter.
  const options = page.getByRole("listbox").getByRole("option");
  await select.fill("suchmuller");
  await expect(options).toHaveCount(2);
  await select.fill("suchmuller jorg");
  await expect(options).toHaveText(["Jörg Suchmüller"]);
  await select.fill("gibt es nicht");
  await expect(page.getByText("Kein passender Eintrag")).toBeVisible();

  // The keyboard is enough, and opening again offers everybody.
  await select.fill("suchmaier");
  await expect(options).toHaveCount(1);
  await select.press("ArrowDown");
  await select.press("Enter");
  await expect(select).toHaveValue("Berta Suchmaier");
  await openChoice(select);
  await expect(options.nth(1)).toBeVisible();
  await choose(select, "Jörg Suchmüller");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: "Jörg Suchmüller" }),
  ).toBeVisible();
});
