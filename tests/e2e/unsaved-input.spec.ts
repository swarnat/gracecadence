import { dayAfter } from "../../apps/api/test/support/dates";
import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { choose } from "./support/select";

test("fragt nach, bevor Eingaben in einem Dialog verloren gehen", async ({
  adminPage: page,
  api,
}) => {
  await fixtures(api).group("Ungespeichert E2E");
  await page.goto(url() + "/gruppen");
  await choose(page.getByLabel("Gruppe wählen"), "Ungespeichert E2E");
  const add = page
    .getByRole("region", { name: "Treffen" })
    .getByRole("button", { name: "Treffen anlegen" });
  const title = page.getByRole("dialog").getByLabel("Titel");
  const question = page.getByRole("alertdialog", {
    name: "Eingaben verwerfen?",
  });
  const clickBeside = () => page.mouse.click(5, 300);

  // Nothing entered, nothing to ask.
  await add.click();
  await expect(title).toBeVisible();
  await clickBeside();
  await expect(title).toBeHidden();

  await add.click();
  await title.fill("Sommerfest");
  await clickBeside();
  await question.getByRole("button", { name: "Weiter bearbeiten" }).click();
  await expect(question).toBeHidden();
  await expect(title).toHaveValue("Sommerfest");
  await title.press("Escape");
  await question.getByRole("button", { name: "Verwerfen" }).click();
  await expect(title).toBeHidden();
});

test("löscht eine Abwesenheit erst nach einer Rückfrage", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/meine-dienste");
  await page.getByRole("button", { name: "Abwesenheit eintragen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Von").fill(dayAfter(40));
  await dialog.getByLabel("Bis einschließlich").fill(dayAfter(41));
  await dialog.getByLabel("Grund").fill("Urlaub Rückfrage E2E");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const entry = page
    .getByRole("article")
    .filter({ hasText: "Urlaub Rückfrage E2E" });
  const remove = entry.getByRole("button", { name: "Abwesenheit löschen" });
  const question = page.getByRole("alertdialog");
  await remove.click();
  await question.getByRole("button", { name: "Abbrechen" }).click();
  await expect(question).toBeHidden();
  await expect(entry).toBeVisible();
  await remove.click();
  await question.getByRole("button", { name: "Löschen" }).click();
  await expect(entry).toHaveCount(0);
});
