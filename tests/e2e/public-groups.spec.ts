import { expect, test, url } from "./fixtures";
import { fixtures, get, invite, post } from "./support/api";
import { choose } from "./support/select";

test("veröffentlicht eine Gruppe und leitet eine Anfrage weiter", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const leader = await fixtures(api).person("Lea", "Kreisleitung");
  const leaderPage = await browser.newPage();
  await invite(api, leaderPage, leader);
  await leaderPage.close();
  const type = await post(api, "/api/group-types", {
    name: "Hauskreis",
    purpose: "TEAM",
    roles: ["Mitglied"],
  });
  await post(api, "/api/groups", {
    name: "Hauskreis Mitte",
    typeId: type.id,
    state: "ACTIVE",
  });
  await page.goto(url() + "/verwaltung/kontakt");
  await page.getByLabel("Öffentliches Kontaktformular einschalten").check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert")).toBeVisible();

  await page.goto(url() + "/gruppen");
  await choose(
    page.getByRole("combobox", { name: "Gruppe wählen" }),
    "Hauskreis Mitte",
  );
  const panel = page.getByRole("region", { name: "Öffentlichkeit" });
  await expect(panel).toContainText("keine Kontaktperson");
  await panel.getByRole("button", { name: "Veröffentlichen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Beschreibung für die Öffentlichkeit")
    .fill("Wir lesen gemeinsam und kochen.");
  await dialog.getByLabel("Treffzeiten").fill("mittwochs um 20 Uhr");
  await choose(
    dialog.getByRole("combobox", { name: "Kontaktperson" }),
    "Lea Kreisleitung",
  );
  await expect(
    dialog.getByRole("region", { name: "Das wird öffentlich" }),
  ).toContainText("mittwochs um 20 Uhr");
  await dialog.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(panel).toContainText("Alle können diese Gruppe ohne Konto");

  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await guest.goto(url() + "/oeffentlich/angebote");
  await guest.getByRole("link", { name: "Hauskreis Mitte" }).click();
  await expect(guest.getByText("Wir lesen gemeinsam")).toBeVisible();
  await expect(guest.getByText("Ansprechperson")).toBeHidden();
  await guest.getByRole("link", { name: "Kontakt aufnehmen" }).click();
  await expect(guest.getByText("betrifft: Hauskreis Mitte")).toBeVisible();
  await guest.getByLabel("Vorname").fill("Ina");
  await guest.getByLabel("Nachname").fill("Interesse");
  await guest.getByLabel("E-Mail").fill("ina@example.test");
  await guest.getByLabel("Nachricht").fill("Darf ich dazukommen?");
  await guest.getByRole("checkbox").check();
  await guest.getByRole("button", { name: "Absenden" }).click();
  await expect(guest.getByRole("status")).toBeVisible();
  await guest.close();

  const { followUps } = await get<{ followUps: { title: string }[] }>(
    api,
    "/api/follow-ups?view=ALL",
  );
  expect(
    followUps.filter(({ title }) => title.endsWith("Hauskreis Mitte")),
  ).toHaveLength(1);

  await panel.getByRole("button", { name: "Zurückziehen" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Zurückziehen" })
    .click();
  await expect(panel).toContainText("Nur Personen mit Zugang");
});
