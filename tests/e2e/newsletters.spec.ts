import { expect, signIn, test, url } from "./fixtures";
import { emailLink, fixtures, get, invite, role } from "./support/api";

test("verschickt einen Newsletter und beendet nur das Abo, nicht die Mitgliedschaft", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { person, group, member } = fixtures(api);
  const choir = await group("Newsletterchor");
  const reader = await person("Nele", "Newsletter");
  await member(choir.id, reader.id, role(choir));
  const readerPage = await browser.newPage();
  await invite(api, readerPage, reader);

  await page.goto(url() + "/verwaltung/newsletter");
  await page.getByRole("button", { name: "Newsletter anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Gemeindebrief");
  await dialog.getByLabel("Worum geht es?").fill("Einmal im Monat.");
  await dialog.getByLabel("Auch ohne Konto abonnierbar").check();
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();

  await signIn(readerPage, reader.email, "/konto");
  await readerPage.getByLabel("Gemeindebrief").check();
  await expect(readerPage.getByText("Gespeichert")).toBeVisible();

  // A guest without an account, on a phone.
  const phone = await browser.newPage({
    viewport: { width: 375, height: 740 },
  });
  const guest = "newsletter-gast@example.test";
  await phone.goto(url() + "/oeffentlich/newsletter");
  await phone.getByLabel("Gemeindebrief").check();
  await phone.getByLabel("E-Mail-Adresse", { exact: true }).fill(guest);
  await phone.getByLabel(/Ich bin einverstanden/u).check();
  await phone.getByRole("button", { name: "Abonnieren" }).click();
  await expect(phone.getByRole("status")).toContainText("bestätige");
  expect(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await phone.goto(
    await emailLink(guest, "Newsletter „Gemeindebrief“ bestätigen"),
  );
  await phone.getByRole("button", { name: "Ja, abonnieren" }).click();
  await expect(phone.getByRole("status")).toContainText("Du bekommst jetzt");

  await page.reload();
  const newsletter = page.getByRole("article", { name: "Gemeindebrief" });
  await expect(newsletter).toContainText("1 mit Profil, 1 ohne Profil");
  await newsletter.getByRole("button", { name: "Ausgaben" }).click();
  await newsletter.getByRole("button", { name: "Ausgabe schreiben" }).click();
  await dialog.getByLabel("Betreff").fill("Neues im Januar");
  await dialog.getByRole("textbox", { name: "Text" }).fill("Willkommen!");
  await dialog.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(dialog).toBeHidden();
  const issue = newsletter.getByRole("article", { name: "Neues im Januar" });
  await expect(issue).toContainText("Entwurf");
  await issue.getByRole("button", { name: "Verschicken" }).click();
  await expect(dialog).toContainText("1 mit Profil, 1 ohne Profil");
  await dialog.getByRole("button", { name: "Verschicken" }).click();
  await expect(page.getByText("Die Ausgabe wird verschickt.")).toBeVisible();

  // Works without signing in.
  await phone.goto(await emailLink(reader.email, "Neues im Januar"));
  await phone.getByRole("button", { name: "Abbestellen" }).click();
  await expect(phone.getByRole("status")).toContainText("nicht mehr");
  await phone.close();

  await readerPage.reload();
  await expect(readerPage.getByLabel("Gemeindebrief")).not.toBeChecked();
  await readerPage.close();

  const members = await get<{ person: { id: string } }[]>(
    api,
    `/api/groups/${choir.id}/members`,
  );
  expect(members.map((entry) => entry.person.id)).toContain(reader.id);

  await page.reload();
  await expect(newsletter).toContainText("0 mit Profil, 1 ohne Profil");
});
