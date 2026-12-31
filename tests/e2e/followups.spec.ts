import { expect, signIn, test, url } from "./fixtures";
import { fixtures, invite } from "./support/api";
import { choose } from "./support/select";

test("nimmt eine Kontaktanfrage an, erledigt sie und zeigt sie im Verlauf", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { person } = fixtures(api);
  const helper = await person("Tanja", "Taufteam");
  const helperPage = await browser.newPage();
  await invite(api, helperPage, helper);

  await page.goto(url() + "/verwaltung/kontakt");
  await page.getByLabel("Öffentliches Kontaktformular einschalten").check();
  await page.getByRole("button", { name: "Anlass hinzufügen" }).click();
  await page.getByLabel("Anlass 1", { exact: true }).fill("Taufe");
  await page.getByRole("button", { name: "Regel hinzufügen" }).click();
  const rule = page.getByRole("group", { name: "Regel 1" });
  await rule.getByLabel("Anlässe").selectOption({ label: "Taufe" });
  await choose(rule.getByLabel("Zuständig"), "Tanja Taufteam");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert")).toBeVisible();

  // A guest without an account, on a phone.
  const phone = await browser.newPage({
    viewport: { width: 375, height: 740 },
  });
  await phone.goto(url() + "/oeffentlich/kontakt");
  await phone.getByLabel("Vorname").fill("Gina");
  await phone.getByLabel("Nachname").fill("Gastfrau");
  await phone.getByLabel("Telefon").fill("030 123");
  await phone.getByLabel("Worum geht es?").selectOption({ label: "Taufe" });
  await phone.getByLabel("Nachricht").fill("Wie melde ich mein Kind an?");
  await phone.getByLabel(/Ich bin einverstanden/u).check();
  await phone.getByRole("button", { name: "Absenden" }).click();
  await expect(phone.getByRole("status")).toContainText("Danke");
  const fits = await phone.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
  await phone.close();

  await signIn(helperPage, helper.email, "/aufgaben");
  const task = helperPage.getByRole("article", {
    name: "Kontaktanfrage: Taufe",
  });
  await expect(task).toContainText("Wie melde ich mein Kind an?");
  await expect(task).toContainText("030 123");
  await task.getByRole("button", { name: "Verschieben" }).click();
  const dialog = helperPage.getByRole("dialog");
  await dialog.getByRole("button", { name: "Verschieben" }).click();
  await expect(dialog).toBeHidden();
  await task.getByRole("button", { name: "Erledigen" }).click();
  await dialog.getByLabel("Ergebnis").fill("Taufgespräch vereinbart");
  await dialog.getByRole("button", { name: "Erledigen" }).click();
  await expect(helperPage.getByText("Die Aufgabe ist erledigt.")).toBeVisible();
  await expect(
    helperPage.getByText("Hier gibt es keine Aufgaben."),
  ).toBeVisible();
  await helperPage.close();

  await page.goto(url() + "/personen");
  await page.getByRole("link", { name: /Gastfrau/u }).click();
  const history = page.getByRole("region", { name: "Begleitung" });
  await expect(history).toContainText("Taufgespräch vereinbart");

  // The office adds another task on the same page.
  await history.getByRole("button", { name: "Aufgabe anlegen" }).click();
  const added = page.getByRole("dialog");
  await added.getByLabel("Aufgabe", { exact: true }).fill("Nachfragen");
  await choose(added.getByLabel("Zuständig"), "Niemand");
  await added.getByRole("button", { name: "Speichern" }).click();
  await expect(
    history.getByRole("article", { name: "Nachfragen" }),
  ).toBeVisible();

  // Notifications about tasks without a responsible person link here.
  await page.goto(url() + "/aufgaben?ansicht=offen");
  await expect(page.getByRole("article", { name: "Nachfragen" })).toBeVisible();
});
