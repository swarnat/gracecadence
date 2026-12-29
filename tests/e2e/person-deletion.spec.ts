import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";

test("archiviert eine Person und löscht sie endgültig", async ({
  adminPage: page,
  api,
}) => {
  const { person } = fixtures(api);
  const { id } = await person("Wilma", "Abgang");
  await page.goto(url() + "/personen/" + id);
  const heading = page.getByRole("heading", { name: "Wilma Abgang" });
  await expect(heading).toBeVisible();
  const erase = page.getByRole("button", { name: "Endgültig löschen" });
  await expect(erase).toBeHidden();

  const question = page.getByRole("alertdialog");
  await page.getByRole("button", { name: "Archivieren" }).click();
  await question.getByRole("button", { name: "Archivieren" }).click();
  await erase.click();
  await expect(question).toContainText("Wilma Abgang wird mit Konto");
  await question.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL(/\/personen$/);
  const answer = await api.get(url() + "/api/people/" + id);
  expect(answer.status()).toBe(404);
});
