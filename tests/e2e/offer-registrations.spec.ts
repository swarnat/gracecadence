import { readFile } from "node:fs/promises";
import { expect, signIn, test, url } from "./fixtures";
import { fixtures, invite, post, role, type Group } from "./support/api";

test("gibt Anmeldungen frei, lehnt ab, exportiert und schreibt den Eltern", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { person, group, member, grant } = fixtures(api);
  const parent = await person("Petra", "Freigabe");
  const users = await group("Freigabe-Eltern E2E", "USER");
  await member(users.id, parent.id, role(users, users.roles[0]?.name));
  await grant(users.id, "registration.apply");
  const type = await post<Group>(api, "/api/group-types", {
    name: "Freigabelager E2E",
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const name = "Freigabelager 2037";
  const camp = await post(api, "/api/groups", {
    name,
    typeId: type.id,
    state: "ACTIVE",
  });
  const guest = role(type, "Teilnehmer");
  const offer = await post(api, "/api/offers", {
    groupId: camp.id,
    startsOn: "2037-07-10",
    endsOn: "2037-07-17",
    deadline: "2037-05-31",
    capacity: 1,
    occupyingRoleIds: [guest],
    approval: "MANUAL",
    strictOrder: false,
    minAge: null,
    maxAge: null,
  });
  const food = crypto.randomUUID();
  const saved = await api.put(url() + `/api/offers/${offer.id}/fields`, {
    data: {
      revision: 0,
      fields: [
        {
          id: food,
          label: "Essen",
          kind: "TEXT",
          required: false,
          level: 3,
          options: [],
          archived: false,
        },
      ],
    },
  });
  await expect(saved).toBeOK();
  const family = await browser.newPage();
  await invite(api, family, parent);
  await signIn(family, parent.email, "/anmeldungen");
  for (const firstName of ["Oskar", "Paul", "Rosa"]) {
    const child = await person(firstName, "Freigabe");
    await post(api, `/api/people/${child.id}/relationships`, {
      kind: "PARENT",
      targetId: parent.id,
    });
    const sent = await family.request.post(url() + "/api/registrations", {
      headers: { origin: url() },
      data: {
        id: crypto.randomUUID(),
        offerId: offer.id,
        entries: [
          {
            personId: child.id,
            roleId: guest,
            values: { [food]: firstName + " isst alles" },
          },
        ],
      },
    });
    await expect(sent).toBeOK();
  }
  await family.close();

  await page.goto(url() + "/angebote/" + camp.id);
  const panel = page.getByRole("region", { name: "Anmeldungen" });
  const requests = panel.getByRole("region", { name: "Wartet auf Freigabe" });
  const waiting = panel.getByRole("region", { name: "Warteliste" });
  const confirmed = panel.getByRole("region", { name: "Bestätigt" });
  await expect(requests).toContainText("Oskar isst alles");
  const approve = (child: string) =>
    requests
      .getByRole("button", { name: `freigeben: ${child} Freigabe` })
      .click();
  await approve("Oskar");
  await expect(confirmed).toContainText("Oskar Freigabe");
  await expect(panel).toContainText("Der Platz ist bestätigt.");
  await expect(page.getByRole("region", { name: "Übersicht" })).toContainText(
    "1 von 1",
  );
  await approve("Paul");
  await expect(waiting).toContainText("Paul Freigabe");
  await expect(panel).toContainText("steht auf der Warteliste.");

  await requests
    .getByRole("button", { name: "ablehnen: Rosa Freigabe" })
    .click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Ablehnen" }).click();
  await expect(
    panel.getByRole("region", { name: "Abgelehnt oder zurückgezogen" }),
  ).toContainText("Rosa Freigabe");
  await expect(requests).toBeHidden();

  await panel
    .getByRole("button", { name: "endgültig löschen: Rosa Freigabe" })
    .click();
  await question.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(panel).toContainText("Die Anmeldung ist gelöscht.");
  await expect(panel).not.toContainText("Rosa Freigabe");

  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "CSV exportieren" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`Anmeldungen ${name}.csv`);
  expect(await readFile(await file.path(), "utf8")).toContain(
    '"Oskar";"Freigabe";"Teilnehmer";"Bestätigt"',
  );

  await confirmed
    .getByRole("button", { name: "E-Mail an die Anmeldenden" })
    .click();
  await expect(page).toHaveURL(/nachrichten/);
  await expect(
    page.getByRole("checkbox", { name: "Petra Freigabe" }),
  ).toBeChecked();
  await expect(page.getByText("1 ausgewählt")).toBeVisible();
});
