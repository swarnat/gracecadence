import { expect, test, url } from "./fixtures";
import { fixtures, post, role, type Group } from "./support/api";

test("meldet ein Kind ohne Konto für die Eltern an", async ({
  adminPage: page,
  api,
}) => {
  const { person } = fixtures(api);
  const parent = await person("Bernd", "Telefonat");
  const child = await person("Bea", "Telefonat");
  await post(api, `/api/people/${child.id}/relationships`, {
    kind: "PARENT",
    targetId: parent.id,
  });
  const type = await post<Group>(api, "/api/group-types", {
    name: "Telefonlager E2E",
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const camp = await post(api, "/api/groups", {
    name: "Telefonlager 2037",
    typeId: type.id,
    state: "ACTIVE",
  });
  const offer = await post(api, "/api/offers", {
    groupId: camp.id,
    startsOn: "2037-07-10",
    endsOn: "2037-07-17",
    deadline: "2037-05-31",
    capacity: 1,
    occupyingRoleIds: [role(type, "Teilnehmer")],
    approval: "MANUAL",
    strictOrder: false,
    minAge: null,
    maxAge: null,
  });
  const saved = await api.put(url() + `/api/offers/${offer.id}/fields`, {
    data: {
      revision: 0,
      fields: [
        {
          id: crypto.randomUUID(),
          label: "Allergien",
          kind: "TEXT",
          required: true,
          level: 4,
          options: [],
          archived: false,
        },
      ],
    },
  });
  await expect(saved).toBeOK();

  await page.goto(url() + "/angebote/" + camp.id);
  const panel = page.getByRole("region", { name: "Anmeldungen" });
  const dialog = page.getByRole("dialog");
  const open = async () => {
    await panel.getByRole("button", { name: "Person anmelden" }).click();
    await dialog
      .getByLabel("Kontaktperson")
      .selectOption({ label: "Bernd Telefonat" });
  };
  await open();
  await dialog.getByRole("checkbox", { name: "Bea Telefonat" }).check();
  await dialog.getByLabel("Allergien").fill("Haselnuss");
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(panel).toContainText("Angemeldet. Der Platz ist bestätigt.");
  const confirmed = panel.getByRole("region", { name: "Bestätigt" });
  await expect(confirmed).toContainText("Bea Telefonat");
  await expect(confirmed).toContainText("Haselnuss");

  // Whoever is registered is no longer offered; the next one has to wait.
  await open();
  await expect(
    dialog.getByRole("checkbox", { name: "Bernd Telefonat" }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: "Bea Telefonat" }),
  ).toHaveCount(0);
  await dialog.getByLabel("Allergien").fill("keine");
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(panel.getByRole("region", { name: "Warteliste" })).toContainText(
    "Bernd Telefonat",
  );
});

test("meldet einen Gast an, der noch nicht erfasst ist", async ({
  adminPage: page,
  api,
}) => {
  const type = await post<Group>(api, "/api/group-types", {
    name: "Gästelager E2E",
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const camp = await post(api, "/api/groups", {
    name: "Gästelager 2037",
    typeId: type.id,
    state: "ACTIVE",
  });
  await post(api, "/api/offers", {
    groupId: camp.id,
    startsOn: "2037-07-10",
    endsOn: "2037-07-17",
    deadline: "2037-05-31",
    capacity: 5,
    occupyingRoleIds: [role(type, "Teilnehmer")],
    approval: "AUTOMATIC",
    strictOrder: false,
    minAge: null,
    maxAge: 99,
  });
  await page.goto(url() + "/angebote/" + camp.id);
  const members = page.getByRole("region", { name: "Teilnehmer" });
  await members.getByRole("button", { name: "Person anmelden" }).click();
  const dialog = page.getByRole("dialog");
  const guest = dialog.getByRole("radio", { name: "Für einen Gast" });
  await guest.check();
  const contact = dialog.getByRole("group", { name: "Kontaktperson" });
  await contact.getByLabel("Vorname").fill("Gunther");
  await contact.getByLabel("Nachname").fill("Neuling");
  // Only without the contact the form needs the name of somebody else.
  const other = dialog.getByRole("group", { name: "Teilnehmende Person 1" });
  const self = contact.getByRole("checkbox", { name: "nimmt selbst teil" });
  await expect(self).toBeChecked();
  await expect(contact.getByLabel("Geburtsdatum")).toBeVisible();
  await expect(other).toHaveCount(0);
  await self.uncheck();
  await expect(contact.getByLabel("Geburtsdatum")).toHaveCount(0);
  await expect(other).toBeVisible();
  await self.check();
  await expect(other).toHaveCount(0);
  await self.uncheck();
  await other.getByLabel("Vorname").fill("Gitta");
  await other.getByLabel("Nachname").fill("Neuling");
  await other.getByLabel("Geburtsdatum").fill("2027-01-02");
  const child = other.getByRole("checkbox", {
    name: "Ist ein Kind der Kontaktperson",
  });
  await expect(child).not.toBeChecked();
  await child.check();
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Der Platz ist bestätigt.")).toBeVisible();
  await expect(members).toContainText("Gitta Neuling");
  await expect(members).not.toContainText("Gunther Neuling");

  // The contact is on record now and can be chosen.
  await members.getByRole("button", { name: "Person anmelden" }).click();
  await dialog
    .getByLabel("Kontaktperson")
    .selectOption({ label: "Gunther Neuling" });
  await expect(
    dialog.getByRole("checkbox", { name: "Gunther Neuling" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Felder bearbeiten" }).click();
  const standard = dialog.getByRole("region", { name: "Immer abgefragt" });
  await expect(standard).toContainText("Vorname und Nachname");
  await expect(standard).toContainText("wegen der Altersgrenze");
  await dialog.getByRole("button", { name: "Abbrechen" }).click();

  // The same dialog is available where people register themselves.
  await page.goto(url() + "/anmeldungen");
  await page
    .getByRole("button", { name: "Für Gästelager 2037 anmelden" })
    .click();
  await guest.check();
  await contact.getByLabel("Vorname").fill("Gesine");
  await contact.getByLabel("Nachname").fill("Neuling");
  await contact.getByLabel("Geburtsdatum").fill("2027-01-02");
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Der Platz ist bestätigt.")).toBeVisible();
  await page.goto(url() + "/angebote/" + camp.id);
  await expect(members).toContainText("Gesine Neuling");
});
