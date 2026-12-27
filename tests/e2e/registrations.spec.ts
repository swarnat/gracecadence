import { expect, signIn, test, url } from "./fixtures";
import { fixtures, get, invite, post, role, type Group } from "./support/api";

test("meldet Geschwister gemeinsam an und lässt sie nach einer Abmeldung nachrücken", async ({
  api,
  page,
}) => {
  const { person, group, member, grant } = fixtures(api);
  const parent = await person("Paula", "Anmeldung");
  const users = await group("Eltern E2E", "USER");
  await member(users.id, parent.id, role(users, users.roles[0]?.name));
  await grant(users.id, "registration.apply");
  for (const name of ["Finn", "Greta"]) {
    const child = await person(name, "Anmeldung");
    await post(api, `/api/people/${child.id}/relationships`, {
      kind: "PARENT",
      targetId: parent.id,
    });
  }
  const type = await post<Group>(api, "/api/group-types", {
    name: "Anmeldelager E2E",
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const name = "Anmeldelager 2037";
  const camp = await post(api, "/api/groups", {
    name,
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
    approval: "AUTOMATIC",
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
          label: "Essen",
          kind: "CHOICE",
          required: true,
          level: 3,
          options: ["normal", "vegetarisch"],
          archived: false,
        },
      ],
    },
  });
  await expect(saved).toBeOK();

  await invite(api, page, parent);
  await signIn(page, parent.email, "/anmeldungen");

  const section = page.getByRole("region", { name });
  await expect(section).toContainText("Freie Plätze");
  const dialog = page.getByRole("dialog");
  const open = () =>
    section.getByRole("button", { name: `Für ${name} anmelden` }).click();
  const send = () =>
    dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();

  await open();
  await send();
  await expect(dialog.getByRole("alert")).toContainText("mindestens eine");
  for (const child of ["Finn", "Greta"]) {
    await dialog.getByRole("checkbox", { name: child }).check();
    await dialog
      .getByRole("group", { name: child })
      .getByLabel("Essen")
      .selectOption("vegetarisch");
  }
  await send();
  await expect(dialog).toBeHidden();
  await expect(section.getByRole("listitem")).toHaveText([
    /Finn Anmeldung\s*Warteliste/,
    /Greta Anmeldung\s*Warteliste/,
  ]);

  // The only person left is preselected and passes the waiting siblings.
  await open();
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  await dialog.getByLabel("Essen").selectOption("normal");
  await send();
  await expect(dialog).toBeHidden();
  await expect(section).toContainText(/Paula Anmeldung\s*Bestätigt/);
  await expect(section).toContainText("Keine freien Plätze");
  await expect(
    section.getByRole("button", { name: `Für ${name} anmelden` }),
  ).toBeHidden();

  const members = await get<{ personId: string }[]>(
    api,
    `/api/groups/${camp.id}/members`,
  );
  expect(members.map(({ personId }) => personId)).toEqual([parent.id]);

  // The siblings still need two places, so only one of them can move up.
  const withdraw = async (firstName: string) => {
    await section
      .getByRole("button", {
        name: `Anmeldung von ${firstName} für ${name} zurückziehen`,
      })
      .click();
    const question = page.getByRole("alertdialog");
    await question.getByRole("button", { name: "Zurückziehen" }).click();
    await expect(question).toBeHidden();
    await expect(
      section.getByRole("listitem").filter({ hasText: firstName }),
    ).toHaveCount(0);
  };
  await withdraw("Paula");
  await expect(section.getByRole("listitem")).toHaveText([
    /Finn Anmeldung\s*Warteliste/,
    /Greta Anmeldung\s*Warteliste/,
  ]);
  await withdraw("Finn");
  await expect(section.getByRole("listitem")).toHaveText([
    /Greta Anmeldung\s*Bestätigt/,
  ]);
});
