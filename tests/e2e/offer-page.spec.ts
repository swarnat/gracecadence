import { expect, test, url, signIn } from "./fixtures";
import {
  emailLink,
  fixtures,
  post,
  role,
  type Group,
  invite,
} from "./support/api";
import { choose, openChoice } from "./support/select";

/** An offer of a new type with one place; returns its group. */
async function offerFixture(
  api: Parameters<typeof post>[0],
  typeName: string,
  name: string,
) {
  const type = await post<Group>(api, "/api/group-types", {
    name: typeName,
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const group = await post<Group>(api, "/api/groups", {
    name,
    typeId: type.id,
    state: "ACTIVE",
  });
  await post(api, "/api/offers", {
    groupId: group.id,
    startsOn: "2027-07-10",
    endsOn: "2027-07-17",
    deadline: "2027-05-31",
    capacity: 1,
    occupyingRoleIds: [role(type, "Teilnehmer")],
    approval: "AUTOMATIC",
    strictOrder: false,
    minAge: null,
    maxAge: null,
  });
  return { id: group.id, type };
}

test("verwaltet Teilnehmer und Mitarbeitende eines Angebots", async ({
  adminPage: page,
  api,
}) => {
  const name = "Sommerfestival E2E";
  const { id, type } = await offerFixture(api, "Festival E2E", name);
  const { person, member } = fixtures(api);
  await person("Tina", "Festivalgast");
  await person("Mia", "Festivalteam");
  const second = await person("Tom", "Festivalgast");

  await page.goto(url() + "/angebote");
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const overview = page.getByRole("region", { name: "Übersicht" });
  await expect(overview).toContainText("0 von 1");

  const guests = page.getByRole("region", { name: "Teilnehmer" });
  const staff = page.getByRole("region", { name: "Mitarbeit" });
  const dialog = page.getByRole("dialog");
  // Whoever takes a place is registered; there is no second way beside it.
  await expect(
    guests.getByRole("button", { name: "Teilnehmer hinzufügen" }),
  ).toHaveCount(0);
  await guests.getByRole("button", { name: "Person anmelden" }).click();
  await choose(dialog.getByLabel("Kontaktperson"), "Tina Festivalgast");
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(dialog).toBeHidden();
  await expect(guests).toContainText("Tina Festivalgast");
  await staff.getByRole("button", { name: "Mitarbeit hinzufügen" }).click();
  await choose(dialog.getByLabel("Person"), "Mia Festivalteam");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();
  await expect(staff).toContainText("Mia Festivalteam");
  // Staff takes no place.
  await expect(overview).toContainText("1 von 1");
  await expect(overview.getByRole("alert")).toBeHidden();

  await member(id, second.id, role(type, "Teilnehmer"));
  await page.reload();
  await expect(overview).toContainText("2 von 1");
  await expect(overview.getByRole("alert")).toContainText("mehr Plätze");

  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "Plätze" }).fill("5");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(overview).toContainText("2 von 5");
});

test("trägt jemanden aus, dessen Mitgliedschaft erst zum Angebot beginnt", async ({
  adminPage: page,
  api,
}) => {
  const { id, type } = await offerFixture(
    api,
    "Rüstzeit E2E",
    "Familienrüstzeit E2E",
  );
  const { person, member } = fixtures(api);
  const guest = await person("Rita", "Gastfamilie");
  await member(id, guest.id, role(type, "Teilnehmer"), "2027-07-10");

  await page.goto(url() + "/angebote/" + id);
  const guests = page.getByRole("region", { name: "Teilnehmer" });
  await expect(guests).toContainText("Rita Gastfamilie");
  await guests.getByRole("button", { name: "Austritt erfassen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Gültig ab")).toHaveValue("2027-07-10");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();
  await expect(guests).toContainText("Noch niemand eingetragen.");
});

test("filtert Angebote und Gruppen nach Gruppentyp", async ({
  adminPage: page,
  api,
}) => {
  await offerFixture(api, "Lager E2E", "Zeltlager E2E");
  await offerFixture(api, "Seminar E2E", "Glaubensseminar E2E");

  await page.goto(url() + "/angebote");
  const camp = page.getByRole("link", { name: "Zeltlager E2E" });
  const seminar = page.getByRole("link", { name: "Glaubensseminar E2E" });
  await expect(camp).toBeVisible();
  await page.getByLabel("Gruppentyp").selectOption({ label: "Seminar E2E" });
  await expect(seminar).toBeVisible();
  await expect(camp).toBeHidden();

  await page.goto(url() + "/gruppen");
  await page.getByLabel("Gruppentyp").selectOption({ label: "Lager E2E" });
  await expect(
    page.getByRole("heading", { name: "Zeltlager E2E" }),
  ).toBeVisible();
  await expect(await openChoice(page.getByLabel("Gruppe wählen"))).toHaveText([
    "Zeltlager E2E",
  ]);
});

test("legt Formularfelder an und blendet eines wieder aus", async ({
  adminPage: page,
  api,
}) => {
  const { id } = await offerFixture(api, "Kinderlager E2E", "Kinderlager 2027");
  await page.goto(url() + "/angebote/" + id);
  const fields = page.getByRole("region", { name: "Formularfelder" });
  await expect(fields).toContainText("keine zusätzlichen Angaben");
  const dialog = page.getByRole("dialog");
  const save = async () => {
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(dialog).toBeHidden();
  };

  await fields.getByRole("button", { name: "Felder bearbeiten" }).click();
  await dialog.getByRole("button", { name: "Feld hinzufügen" }).click();
  await dialog.getByLabel("Feldname").fill("Essen");
  await dialog.getByLabel("Feldtyp").selectOption({ label: "Auswahlliste" });
  await dialog
    .getByLabel("Auswahloptionen (eine pro Zeile)")
    .fill("normal\nvegetarisch");
  await dialog.getByLabel("Vorbelegung").selectOption("vegetarisch");
  await dialog.getByLabel("Pflichtfeld").check();
  await dialog.getByRole("button", { name: "Feld hinzufügen" }).click();
  await dialog.getByLabel("Feldname").nth(1).fill("Allergien");
  await dialog
    .getByLabel("Antworten sichtbar ab")
    .nth(1)
    .selectOption({ label: "Leiterdetails" });
  await save();

  const rows = fields.getByRole("row");
  await expect(rows.nth(1)).toContainText("Essen");
  await expect(rows.nth(1)).toContainText("normal, vegetarisch");
  await expect(rows.nth(1).getByRole("cell").nth(3)).toHaveText("vegetarisch");
  await expect(rows.nth(2)).toContainText("Allergien");
  await expect(rows.nth(2)).toContainText("Leiterdetails");

  // Changing the terms raises the revision the fields are saved with.
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "Plätze" }).fill("7");
  await save();
  await expect(page.getByRole("region", { name: "Übersicht" })).toContainText(
    "0 von 7",
  );
  // The form starts with the default value.
  await page.getByRole("button", { name: "Person anmelden" }).first().click();
  await dialog.getByRole("radio", { name: "Für einen Gast" }).check();
  await expect(dialog.getByLabel("Essen")).toHaveValue("vegetarisch");
  await dialog.getByRole("button", { name: "Abbrechen" }).click();

  await fields.getByRole("button", { name: "Felder bearbeiten" }).click();
  await dialog.getByRole("button", { name: "Ausblenden" }).first().click();
  // A change by button alone must not get lost either.
  await page.mouse.click(5, 300);
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Weiter bearbeiten" }).click();
  await expect(question).toBeHidden();
  await save();
  await expect(fields).not.toContainText("Essen");
  await expect(fields).toContainText("Allergien");
});

test("meldet ein unbekanntes Angebot", async ({ adminPage: page }) => {
  await page.goto(url() + "/angebote/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("alert")).toContainText("gibt es nicht");
});

test("zeigt mit reinem Leserecht keine Schaltflächen zum Bearbeiten", async ({
  api,
  page,
}) => {
  const name = "Leselager E2E";
  const { id } = await offerFixture(api, "Lesetyp E2E", name);
  const { person, group, member, grant } = fixtures(api);
  const reader = await person("Lena", "Leserecht");
  const users = await group("Leserechte E2E", "USER");
  await member(users.id, reader.id, role(users, users.roles[0]?.name));
  await grant(users.id, "registration.read");
  await invite(api, page, reader);
  await signIn(page, reader.email, "/angebote");
  await expect(page.getByRole("region", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: /bearbeiten/i })).toHaveCount(
    0,
  );
  await page.goto(url() + "/angebote/" + id);
  await expect(page.getByRole("region", { name: "Anmeldungen" })).toBeVisible();
  await expect(page.getByRole("button", { name: /bearbeiten/i })).toHaveCount(
    0,
  );
});

test("veröffentlicht ein Angebot auf einer Seite ohne Anmeldung", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const name = "Strandlager E2E";
  const { id } = await offerFixture(api, "Öffentlicher Typ E2E", name);
  await page.goto(url() + "/angebote/" + id);
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Beschreibung").fill("Eine Woche\nam Strand");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();
  const publication = page.getByRole("region", { name: "Öffentliche Seite" });
  await publication.getByRole("button", { name: "Veröffentlichen" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Veröffentlichen" })
    .click();
  const link = publication.getByRole("link", {
    name: "Öffentliche Seite öffnen",
  });
  await expect(link).toBeVisible();
  const path = (await link.getAttribute("href")) ?? "";

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const visitor = await context.newPage();
  await visitor.goto(url() + "/oeffentlich/angebote");
  await visitor.getByRole("link", { name }).click();
  await expect(visitor).toHaveURL(url() + path);
  await expect(visitor.getByRole("heading", { name, level: 1 })).toBeVisible();
  const overview = visitor.getByRole("region", { name: "Übersicht" });
  await expect(overview).toContainText("am Strand");
  await expect(overview).toContainText("Freie Plätze");
  await visitor.getByRole("button", { name: "Ohne Konto anmelden" }).click();
  const form = visitor.getByRole("form", { name: "Anmeldung ohne Konto" });
  const contact = form.getByRole("group", { name: "Deine Angaben" });
  await contact.getByLabel("Vorname").fill("Gerda");
  await contact.getByLabel("Nachname").fill("Besuch");
  await contact.getByLabel("E-Mail").fill("gerda.besuch@example.test");
  await contact
    .getByRole("checkbox", { name: "Ich nehme selbst teil" })
    .uncheck();
  // Without the contact the form asks who takes part instead.
  const child = form.getByRole("group", { name: "Person 1" });
  await child.getByLabel("Vorname").fill("Gustav");
  await child.getByLabel("Nachname").fill("Besuch");
  await form
    .getByRole("button", { name: "Bestätigungslink anfordern" })
    .click();
  await expect(visitor.getByRole("status")).toContainText(
    "gerda.besuch@example.test",
  );
  await visitor.goto(
    await emailLink(
      "gerda.besuch@example.test",
      "Anmeldung bestätigen: " + name,
    ),
  );
  await expect(visitor.getByText("Gustav Besuch")).toBeVisible();
  await visitor.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(visitor.getByRole("listitem")).toContainText("Bestätigt");
  await page.reload();
  const registrations = page.getByRole("region", {
    name: "Anmeldungen",
    exact: true,
  });
  await expect(registrations).toContainText("Ohne Konto angemeldet");
  await expect(registrations).toContainText("Gustav Besuch");
  await visitor.getByRole("button", { name: "Anmeldung von Gustav" }).click();
  await visitor
    .getByRole("alertdialog")
    .getByRole("button", { name: "Zurückziehen" })
    .click();
  await expect(visitor.getByRole("listitem")).toContainText("Abgemeldet");

  await visitor.goto(url() + path);
  await visitor.getByRole("link", { name: "Mit Konto anmelden" }).click();
  await expect(visitor).toHaveURL(/anmelden\?weiter=/);

  await publication.getByRole("button", { name: "Zurückziehen" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Zurückziehen" })
    .click();
  await expect(publication).toContainText("nicht veröffentlicht");
  // A fresh browser, because answers are cached for a minute.
  const later = await browser.newContext();
  const latecomer = await later.newPage();
  await latecomer.goto(url() + path);
  await expect(latecomer.getByRole("alert")).toBeVisible();
  await later.close();
  await context.close();
});
