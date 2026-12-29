import { expect, test, url } from "./fixtures";
import { post, get, fixtures, type ID, type Group } from "./support/api";
import { today } from "../../apps/api/test/support/dates";
import { addDays, fromBerlin } from "../../apps/web/src/date";
import { requireFixture } from "../fixture";
import { choose } from "./support/select";

test("plant einen Ablauf, sortiert ihn um und zeigt Mitwirkenden ihre Aufgabe", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/kalender");
  const office = page.request;
  const { group } = fixtures(office);
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "Ablauf Campus",
  });
  const eventGroup = await post(office, "/api/event-groups", {
    name: "Ablaufgruppe",
    campusId: campus.id,
  });
  const venue = await post(office, "/api/venues", {
    name: "Ablaufsaal",
    campusId: campus.id,
    room: "Saal",
  });
  const day = addDays(today, 1);
  const event = await post(office, "/api/events", {
    title: "Gottesdienst mit Ablauf",
    eventGroupId: eventGroup.id,
    venueId: venue.id,
    startsAt: fromBerlin(day + "T10:00"),
    endsAt: fromBerlin(day + "T11:30"),
  });
  const team = await group("Musikteam Ablauf", "TEAM", {
    campusId: campus.id,
  });
  await page.goto(url() + "/verwaltung/veranstaltungstypen");
  await page.getByLabel("Typname").fill("Gottesdienst mit Standardablauf");
  const template = page.getByRole("region", { name: "Ablaufplan-Vorlage" });
  const addPoint = template.getByRole("button", {
    name: "Vorlagenpunkt hinzufügen",
  });
  await addPoint.click();
  await template.getByLabel("Programmpunkt").first().fill("Begrüßung");
  await template.getByLabel("Dauer in Minuten").first().fill("10");
  await template.getByLabel("Zuständiges Team").first().selectOption(team.id);
  await addPoint.click();
  await template.getByLabel("Programmpunkt").last().fill("Gesang");
  const blocks = page.getByRole("region", { name: "Standardbausteine" });
  await blocks
    .getByRole("button", { name: "Standardbaustein hinzufügen" })
    .click();
  await blocks.getByLabel("Programmpunkt").fill("Anspiel");
  await blocks.getByLabel("Dauer in Minuten").fill("7");
  await blocks.getByLabel("Zuständiges Team").selectOption(team.id);
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");
  const types = await get<{ id: string; name: string }[]>(
    office,
    "/api/event-types",
  );
  const type = requireFixture(
    types.find(({ name }) => name === "Gottesdienst mit Standardablauf"),
  );
  const assigned = await office.patch(
    url() + "/api/events/" + event.id + "/type",
    {
      data: { typeId: type.id, revision: 0 },
    },
  );
  expect(assigned.status()).toBe(200);
  const category = await post(office, "/api/service-categories", {
    name: "Musik im Ablauf",
  });
  const service = await post(office, "/api/services", {
    name: "Lobpreis",
    teamId: team.id,
    categoryId: category.id,
  });
  const uploaded = await office.post(url() + "/api/songs", {
    multipart: {
      file: {
        name: "Gemeinsames Lied.sng",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("\uFEFF#Title=Gemeinsames Lied\n---\nSing mit uns"),
      },
    },
  });
  expect(uploaded.status()).toBe(201);
  const uploadedSong = (await uploaded.json()) as ID;
  const adminGroup = requireFixture(
    (await get<(Group & { name: string })[]>(office, "/api/groups")).find(
      ({ name }) => name === "Administration",
    ),
  );
  await post(office, "/api/access/grants", {
    recipientId: adminGroup.id,
    permission: "song.edit",
    scope: "GLOBAL",
  });
  await post(office, "/api/songs/" + uploadedSong.id + "/arrangements", {
    name: "Akustik",
    defaultKey: "D",
    songBeamerVariant: null,
  });
  await page.goto(url() + "/events/" + event.id);
  await page.getByRole("link", { name: "Ablaufplan öffnen" }).click();
  await page.getByRole("button", { name: "Ablauf bearbeiten" }).click();
  await page.getByRole("button", { name: "Vorlage übernehmen" }).click();
  await expect(
    page.getByLabel("Programmpunkt", { exact: true }).first(),
  ).toHaveValue("Begrüßung");
  await expect(page.getByLabel("Verantwortung").first()).toHaveValue(
    "team:" + team.id,
  );
  await expect(page.getByRole("heading", { name: "2 · 10:10" })).toBeVisible();
  await page.getByRole("button", { name: "Nach oben" }).last().click();
  await expect(page.getByRole("heading", { name: "2 · 10:05" })).toBeVisible();
  await page
    .getByLabel("Verantwortung")
    .first()
    .selectOption("service:" + service.id);
  await page
    .getByLabel("Verantwortung")
    .last()
    .selectOption("team:" + team.id);
  await page
    .getByRole("button", { name: "Aufgabe hinzufügen" })
    .first()
    .click();
  await page.getByLabel("Aufgabe", { exact: true }).fill("Mikrofon starten");
  await choose(page.getByLabel("Person (optional)"), "Gemeinde Büro");
  await page.getByRole("button", { name: "Lied auswählen" }).first().click();
  await page
    .getByRole("button", { name: "Gemeinsames Lied", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Arrangement", exact: true })
    .selectOption({ label: "Akustik" });
  await expect(
    page.getByRole("combobox", { name: "Tonart", exact: true }),
  ).toHaveValue("D");
  await page.getByRole("button", { name: "Ablauf speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "10:00 · Gesang" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "10:05 · Begrüßung" }),
  ).toBeVisible();
  await expect(
    page.getByText("Verantwortliches Team", { exact: true }),
  ).toHaveCount(2);
  await expect(page.getByText("· Lobpreis", { exact: true })).toBeVisible();
  await expect(page.getByText("Akustik · D")).toBeVisible();
  await page.getByRole("button", { name: "Liedtext ansehen" }).click();
  await expect(page.getByText("Sing mit uns")).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByRole("button", { name: "Ablauf bearbeiten" }).click();
  await expect(
    page.getByRole("button", { name: "Vorlage übernehmen" }),
  ).toHaveCount(0);
  const insertBlock = page.getByRole("button", {
    name: "Standardbaustein einfügen",
  });
  for (let count = 0; count < 2; count++) {
    await insertBlock.click();
    await page.getByText("Anspiel", { exact: true }).click();
  }
  await expect(
    page.getByLabel("Programmpunkt", { exact: true }).last(),
  ).toHaveValue("Anspiel");
  await expect(page.getByLabel("Verantwortung").last()).toHaveValue(
    "team:" + team.id,
  );
  await page.getByRole("button", { name: "Nach oben" }).nth(2).click();
  await page.getByRole("button", { name: "Ablauf speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "10:05 · Anspiel" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "10:22 · Anspiel" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Meine Dienste", exact: true }).click();
  await expect(page.getByText("Mikrofon starten")).toBeVisible();
});
