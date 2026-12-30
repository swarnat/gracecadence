import { expect, test, url, signIn } from "./fixtures";
import { post, get, fixtures, role, invite, type ID } from "./support/api";
import { berlinAt, today } from "../../apps/api/test/support/dates";
import { requireFixture } from "../fixture";
import { choose } from "./support/select";

/** A year that lies completely in the past, whatever today is. */
const pastYear = Number(today.slice(0, 4)) - 1;

test("begrenzt eine Teamleitung auf Einzelrechte ihres Teams und wertet den historischen Austritt aus", async ({
  adminPage: page,
  browser,
}) => {
  await page.goto(url() + "/kalender");
  const office = page.request;
  const { group, member, grant, person } = fixtures(office);
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M1 Campus",
  });
  const own = await group("Team Lesung");
  const other = await group("Team Technik");
  const editorial = await group("Musikredaktion", "USER");
  const carrier = await group("Teamleitung Lesung", "USER");
  const continued = await group("Teammitglied Technik", "USER");
  const leader = await person("Lea", "Leitung");
  const helper = await person("Tom", "Leitung", {
    officeNote: "Nur im Büro sichtbar",
  });
  const march = pastYear + "-03-01";
  const may = pastYear + "-05-15";
  await member(own.id, leader.id, role(own, "Leitung"), march);
  await member(own.id, helper.id, role(own, "Mitglied"), march);
  await member(other.id, leader.id, role(other, "Mitglied"), march);
  await member(carrier.id, leader.id, role(carrier, "Mitglied"), march);
  await member(continued.id, leader.id, role(continued, "Mitglied"), march);
  await member(editorial.id, leader.id, role(editorial, "Mitglied"), march);
  await grant(carrier.id, "group.read", "GROUP", own.id);
  await grant(carrier.id, "membership.edit", "GROUP", own.id);
  await grant(carrier.id, "person.read", "GROUP", own.id, 1);
  await grant(continued.id, "group.read", "GROUP", other.id);
  const sunday = await post<ID & { color: string }>(
    office,
    "/api/event-groups",
    {
      name: "Sonntagsgottesdienste M1",
      campusId: campus.id,
    },
  );
  const youth = await post<ID & { color: string }>(
    office,
    "/api/event-groups",
    {
      name: "Jugendgottesdienste M1",
      campusId: campus.id,
    },
  );
  expect([sunday.color, youth.color]).toEqual(["GREEN", "BLUE"]);
  const venue = await post(office, "/api/venues", {
    name: "M1 Saal",
    campusId: campus.id,
    room: "Saal",
  });
  await grant(editorial.id, "event.read", "EVENT_GROUP", youth.id);
  await grant(editorial.id, "event.read", "EVENT_GROUP", sunday.id);
  const begins = berlinAt(1, "19:00").toISOString();
  const ends = berlinAt(1, "20:00").toISOString();
  const appointment = {
    title: "Jugendabend M1",
    venueId: venue.id,
    startsAt: begins,
    endsAt: ends,
  };
  const event = await post(office, "/api/events", {
    ...appointment,
    eventGroupId: youth.id,
  });
  await page.getByRole("link", { name: "Rollen und Rechte" }).click();
  await page.getByRole("button", { name: "Recht vergeben" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Empfängergruppe"), "Musikredaktion");
  await choose(dialog.getByLabel("Berechtigung"), "song.assign");
  await dialog.getByLabel("Geltungsbereich").selectOption("EVENT_GROUP");
  await choose(dialog.getByLabel("Ziel"), "Sonntagsgottesdienste M1");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("cell", { name: "song.assign" })).toBeVisible();

  await page.goto(url() + "/personen/" + leader.id);
  await expect(
    page.getByText("Für diese Person wurde noch keine Einladung verschickt."),
  ).toBeVisible();
  await expect(page.getByLabel("Wird geladen")).toBeHidden();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Einladung senden" }),
  ).toBeEnabled();

  const leadPage = await browser.newPage();
  try {
    await invite(office, leadPage, leader);
    await signIn(leadPage, leader.email, "/gruppen");
    const selectGroup = leadPage.getByLabel("Gruppe wählen");
    await choose(selectGroup, "Team Lesung");
    const helperRow = leadPage
      .getByRole("row")
      .filter({ hasText: "Tom Leitung" });
    await helperRow
      .getByRole("button", { name: "Mitgliedschaft bearbeiten" })
      .click();
    const memberDialog = leadPage.getByRole("dialog");
    await memberDialog.getByLabel("Rolle").selectOption({ label: "Leitung" });
    await memberDialog.getByRole("button", { name: "Speichern" }).click();
    await expect(
      helperRow.getByRole("cell", { name: "Leitung", exact: true }),
    ).toBeVisible();
    await choose(selectGroup, "Team Technik");
    await expect(
      leadPage.getByRole("heading", { name: "Team Technik" }),
    ).toBeVisible();
    await expect(
      leadPage.getByRole("button", { name: "Austritt erfassen" }),
    ).toHaveCount(0);
    expect(
      (
        await leadPage.request.post(
          url() + "/api/groups/" + other.id + "/members",
          {
            data: {
              personId: leader.id,
              roleId: requireFixture(other.roles[0]).id,
              state: "ACTIVE",
              validFrom: today,
            },
          },
        )
      ).status(),
    ).toBe(403);
    await leadPage.goto(url() + "/events/" + event.id);
    await expect(
      leadPage.getByRole("heading", { name: "Jugendabend M1" }),
    ).toBeVisible();
    await expect(
      leadPage.getByRole("button", { name: "Bearbeiten" }),
    ).toHaveCount(0);
    expect(
      (
        await leadPage.request.patch(url() + "/api/events/" + event.id, {
          data: { ...appointment, title: "Unerlaubt" },
        })
      ).status(),
    ).toBe(403);
    const me = await get<{
      rights: { permission: string; scope: { id: string } }[];
    }>(leadPage.request, "/api/auth/me");
    expect(
      me.rights
        .filter((right) => right.permission === "song.assign")
        .map((right) => right.scope.id),
    ).toEqual([sunday.id]);
    expect(me.rights.map((right) => right.scope.id)).toEqual(
      expect.arrayContaining([own.id, other.id]),
    );
    const marchList = await get<{ personId: string }[]>(
      office,
      "/api/groups/" + own.id + "/members?at=" + march,
    );
    await member(carrier.id, leader.id, role(carrier, "Mitglied"), may, "LEFT");
    await member(own.id, leader.id, role(own, "Leitung"), may, "LEFT");
    expect(
      await get(office, "/api/groups/" + own.id + "/members?at=" + march),
    ).toEqual(
      marchList.map((row) =>
        row.personId === leader.id ? { ...row, validTo: may } : row,
      ),
    );
    const juneList = await get<{ personId: string }[]>(
      office,
      "/api/groups/" + own.id + "/members?at=" + pastYear + "-06-01",
    );
    expect(juneList.map((row) => row.personId)).not.toContain(leader.id);
    const remaining = await get<{ rights: { scope: { id: string } }[] }>(
      leadPage.request,
      "/api/auth/me",
    );
    expect(remaining.rights.map((right) => right.scope.id)).not.toContain(
      own.id,
    );
    expect(remaining.rights.map((right) => right.scope.id)).toContain(other.id);
  } finally {
    await leadPage.close();
  }
});
