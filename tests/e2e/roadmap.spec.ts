import { requireFixture } from "../fixture";
import assert from "node:assert/strict";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import {
  ADMIN,
  PASSWORD,
  PASSWORD_MIN_LENGTH,
} from "../../apps/api/test/environment";
import {
  coverFixture,
  pdfFixture,
} from "../../apps/api/test/document-fixtures";
import { linkFrom, mailText, matchingMail } from "../../apps/api/test/mailbox";
import {
  addDays,
  berlinDay,
  dayIndex,
  fromBerlin,
} from "../../apps/web/src/date";

const url = () => requireFixture(process.env.GEMEINDE_E2E_URL);
const mail = () => requireFixture(process.env.GEMEINDE_E2E_MAIL);
const today = berlinDay();
const pastYear = Number(today.slice(0, 4)) - (today.slice(5) < "06-01" ? 1 : 0);
type ID = { id: string };
type Group = ID & { type: { roles: { id: string; name: string }[] } };
type Person = ID & { email: string };
type Position = ID & { state: string };

async function post<T = ID>(
  api: APIRequestContext,
  path: string,
  data: object,
) {
  const response = await api.post(url() + path, { data });
  expect(response.ok(), path + " " + (await response.text())).toBe(true);
  return (await response.json()) as T;
}
async function get<T>(api: APIRequestContext, path: string) {
  const response = await api.get(url() + path);
  expect(response.ok(), path + " " + (await response.text())).toBe(true);
  return (await response.json()) as T;
}
async function login(page: Page, email = ADMIN, path = "/kalender") {
  await page.goto(url() + path);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page).toHaveURL(url() + path);
}
async function addPerson(
  api: APIRequestContext,
  firstName: string,
  prefix: string,
  notes: object = {},
) {
  return await post<Person>(api, "/api/people", {
    firstName,
    lastName: prefix,
    email: (firstName + "-" + prefix).toLowerCase() + "@example.test",
    ...notes,
  });
}
async function typeId(api: APIRequestContext, purpose: "USER" | "TEAM") {
  return requireFixture(
    (
      await get<{ id: string; purpose: string }[]>(api, "/api/group-types")
    ).find((item) => item.purpose === purpose),
  ).id;
}
async function group(
  api: APIRequestContext,
  name: string,
  type: "USER" | "TEAM" = "TEAM",
  extra: object = {},
) {
  return await post<Group>(api, "/api/groups", {
    name,
    typeId: await typeId(api, type),
    state: "ACTIVE",
    ...extra,
  });
}
async function member(
  api: APIRequestContext,
  group: Group,
  personId: string,
  role = "Mitglied",
  from = today,
  state = "ACTIVE",
) {
  return await post(api, "/api/groups/" + group.id + "/members", {
    personId,
    roleId: requireFixture(group.type.roles.find((item) => item.name === role))
      .id,
    validFrom: from,
    state,
  });
}
async function grant(
  api: APIRequestContext,
  group: Group,
  permission: string,
  scope: string,
  scopeId: string,
  level?: number,
) {
  return await post(api, "/api/access/grants", {
    recipientId: group.id,
    permission,
    scope,
    scopeId,
    level,
  });
}
async function emailLink(email: string, subject: string) {
  return linkFrom(await mailText(mail(), email, subject));
}
async function invite(office: APIRequestContext, page: Page, person: Person) {
  await post(office, "/api/people/" + person.id + "/invitation", {});
  await page.goto(
    await emailLink(person.email, "Einladung zur Gemeindeplanung"),
  );
  const passwordInput = page.getByLabel("Neues Passwort");
  await expect(passwordInput).toHaveAttribute(
    "minlength",
    String(PASSWORD_MIN_LENGTH),
  );
  await passwordInput.fill(PASSWORD);
  await page.getByRole("button", { name: "Einladung annehmen" }).click();
  await expect(
    page.getByText("Dein Passwort wurde gespeichert.", { exact: false }),
  ).toBeVisible();
}

test("M0 · API-Smoke und installierbare Oberfläche", async ({ page }) => {
  await page.goto(url() + "/anmelden");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(page.getByText("System erreichbar")).toBeVisible();
  const manifest = await get<{ display: string; icons: { sizes: string }[] }>(
    page.request,
    "/manifest.webmanifest",
  );
  expect(manifest.display).toEqual("standalone");
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual([
    "192x192",
    "512x512",
  ]);
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.active),
      ),
    )
    .toBe(true);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Du bist offline" }),
  ).toBeVisible();
  await page.context().setOffline(false);
});

test("Dokumente · PDF und Titelbild über feste Serienlinks veröffentlichen", async ({
  page,
  request,
}) => {
  await login(page, ADMIN, "/dokumente");
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "Dokumente" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Serie anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Serienname").fill("Monatlicher Gemeindebrief");
  await dialog.getByLabel("Link-Kennung").fill("gemeindebrief");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();

  const current = page.getByRole("region", { name: "Aktuelle Ausgabe" });
  const pdfLink = await current
    .getByRole("link", { name: "PDF herunterladen" })
    .getAttribute("href");
  const coverLink =
    "/api/public/document-series/gemeindebrief/latest/titelbild";
  expect(pdfLink).toBe(
    "/api/public/document-series/gemeindebrief/latest/ausgabe.pdf",
  );
  await expect(
    current.getByRole("link", { name: "Titelbild öffnen" }),
  ).toHaveCount(0);
  expect((await request.get(url() + pdfLink)).status()).toBe(404);

  async function addIssue(title: string, issueDate: string, size: 192 | 512) {
    await page.getByRole("button", { name: "Dokument hochladen" }).click();
    await dialog.getByLabel("Titel", { exact: true }).fill(title);
    await dialog.getByLabel("Ausgabedatum").fill(issueDate);
    await dialog.getByLabel("PDF (max. 15 MiB)").setInputFiles({
      name: "gemeindebrief.pdf",
      mimeType: "application/pdf",
      buffer: pdfFixture(title),
    });
    await dialog
      .getByLabel("Titelbild (JPG oder PNG, max. 3 MiB)")
      .setInputFiles({
        name: "titel.png",
        mimeType: "image/png",
        buffer: coverFixture(size),
      });
    await dialog.getByRole("button", { name: "Entwurf speichern" }).click();
    await expect(dialog).toBeHidden();
    const entry = page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: title }) });
    await expect(entry.getByText("Entwurf", { exact: true })).toBeVisible();
    return entry;
  }

  const first = await addIssue("November", "2026-11-01", 192);
  await first.getByRole("button", { name: "Veröffentlichen" }).click();
  await dialog.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(current.getByText("November")).toBeVisible();
  const firstPdf = await first
    .getByRole("link", { name: "PDF herunterladen" })
    .getAttribute("href");
  await expect
    .poll(() =>
      current
        .getByRole("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(192);

  const second = await addIssue("Dezember", "2026-12-01", 512);
  await expect(current.getByText("November")).toBeVisible();
  await second.getByRole("button", { name: "Veröffentlichen" }).click();
  await dialog.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(current.getByText("Dezember")).toBeVisible();
  await expect(
    current.getByRole("link", { name: "PDF herunterladen" }),
  ).toHaveAttribute("href", requireFixture(pdfLink));
  await expect(
    current.getByRole("link", { name: "Titelbild öffnen" }),
  ).toHaveAttribute("href", coverLink);
  await expect
    .poll(() =>
      current
        .getByRole("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(512);
  expect(await (await request.get(url() + pdfLink)).body()).toEqual(
    pdfFixture("Dezember"),
  );
  expect(await (await request.get(url() + firstPdf)).body()).toEqual(
    pdfFixture("November"),
  );
});

test("Lieddatenbank · SongBeamer-Datei importieren, finden und herunterladen", async ({
  page,
}) => {
  await login(page, ADMIN, "/lieder");
  await page.getByLabel("SongBeamer-Dateien (.sng)").setInputFiles({
    name: "Licht für alle.sng",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      "\uFEFF#Title=Licht für alle\n---\nEin Licht im Dunkeln",
    ),
  });
  await page.getByRole("button", { name: "Importieren" }).click();
  await expect(page.getByText("Licht für alle", { exact: true })).toBeVisible();
  await page.getByRole("searchbox").fill("im Dunkeln");
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.getByRole("button", { name: "Liedtext ansehen" }).click();
  await expect(
    page.getByRole("dialog").getByText("Ein Licht im Dunkeln"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: ".sng herunterladen" }).click();
  expect((await downloading).suggestedFilename()).toBe("Licht für alle.sng");
});

test("Veranstaltungen · freie Felder und Teilnehmende in Liste und Detail", async ({
  page,
}) => {
  await login(page, ADMIN, "/verwaltung");
  await page.getByRole("link", { name: "Veranstaltungstypen" }).click();
  await page.getByLabel("Typname").fill("Familienfreizeit");
  const enableEntries = page.getByLabel("Eintragsliste verwenden");
  await expect(enableEntries).not.toBeChecked();
  await expect(
    page.getByLabel("Bezeichnung für die Eintragsliste"),
  ).toHaveCount(0);
  await enableEntries.check();
  await page
    .getByLabel("Bezeichnung für die Eintragsliste")
    .fill("Teilnehmende");
  const eventFields = page.getByRole("group", {
    name: "Zusatzinfos der Veranstaltung",
  });
  const entryFields = page.getByRole("group", { name: "Felder pro Eintrag" });
  for (const [section, label, kind, inList] of [
    [eventFields, "Treffpunkt", "TEXT", true],
    [eventFields, "Interne Planung", "NOTE", false],
    [entryFields, "Anzahl Plätze", "NUMBER", true],
    [entryFields, "Interner Vermerk", "NOTE", false],
  ] as const) {
    await section.getByRole("button", { name: "Feld hinzufügen" }).click();
    const field = section.locator(".field-definition").last();
    await field.getByLabel("Feldname").fill(label);
    await field.getByLabel("Feldtyp").selectOption(kind);
    if (!inList) await field.getByLabel("In der Liste anzeigen").uncheck();
  }
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");

  const campus = await post(page.request, "/api/admin/directory/campuses", {
    name: "Campus Freizeit",
  });
  const eventGroup = await post(page.request, "/api/event-groups", {
    name: "Freizeiten",
    campusId: campus.id,
    description: "Freizeiten der Gemeinde",
  });
  const venue = await post(page.request, "/api/venues", {
    name: "Haus am See",
    campusId: campus.id,
    room: "Saal",
  });
  const event = await post(page.request, "/api/events", {
    title: "Familienfreizeit am See",
    eventGroupId: eventGroup.id,
    venueId: venue.id,
    startsAt: fromBerlin(today + "T10:00"),
    endsAt: fromBerlin(today + "T12:00"),
  });
  await page.goto(url() + "/events/" + event.id);
  const extras = page.getByRole("region", { name: "Zusatzinfos" });
  await extras
    .getByLabel("Veranstaltungstyp")
    .selectOption({ label: "Familienfreizeit" });
  await extras.getByRole("button", { name: "Typ übernehmen" }).click();
  await extras.getByRole("button", { name: "Zusatzinfos bearbeiten" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Treffpunkt").fill("Am Haupteingang");
  await dialog.getByLabel("Interne Planung").fill("Ablaufplan intern");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    extras.getByText("Ablaufplan intern", { exact: true }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();

  const participants = page.getByRole("region", { name: "Teilnehmende" });
  await participants
    .getByRole("button", { name: "Eintrag hinzufügen" })
    .click();
  await dialog.getByLabel("Name / Titel").fill("Familie Beispiel");
  await dialog.getByLabel("Anzahl Plätze").fill("3");
  await dialog
    .getByLabel("Interner Vermerk")
    .fill("Diese Notiz ist nur im Detail");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Familie Beispiel" }),
  ).toBeVisible();
  await expect(dialog.getByText("Diese Notiz ist nur im Detail")).toBeVisible();
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(
    participants.getByRole("cell", { name: "3", exact: true }),
  ).toBeVisible();
  await expect(
    participants.getByRole("columnheader", { name: "Interner Vermerk" }),
  ).toHaveCount(0);
  await participants.getByRole("button", { name: "Familie Beispiel" }).click();
  await expect(dialog.getByText("Diese Notiz ist nur im Detail")).toBeVisible();
  await dialog.getByRole("button", { name: "Schließen" }).click();

  await page.goto(url() + "/kalender");
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  const listing = page.getByRole("article").filter({
    has: page.getByRole("link", { name: "Familienfreizeit am See" }),
  });
  await expect(listing.getByText("Am Haupteingang")).toBeVisible();
  await expect(listing.getByText("Ablaufplan intern")).toHaveCount(0);
  await page.getByText("Kalenderauswahl", { exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Freizeiten", exact: true })
    .uncheck();
  await expect(listing).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Freizeiten", exact: true }).check();
  await expect(listing).toBeVisible();
  await page.getByRole("link", { name: "Übersicht für Freizeiten" }).click();
  await expect(
    page.getByText("Freizeiten der Gemeinde", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Familienfreizeit am See" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Dienstplan ansehen" }).click();
  await expect(page.getByLabel("Eventgruppe filtern")).toHaveValue(
    eventGroup.id,
  );
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Eventgruppen" })
    .click();
  await page.getByRole("searchbox").fill("Campus Freizeit");
  await page.getByRole("link", { name: "Freizeiten", exact: true }).click();
  await page.getByRole("link", { name: "Im Kalender ansehen" }).click();
  await expect(page.getByLabel("Eventgruppe filtern")).toHaveValue(
    eventGroup.id,
  );

  await page.goto(url() + "/verwaltung/veranstaltungstypen");
  await page
    .getByLabel("Veranstaltungstyp")
    .selectOption({ label: "Familienfreizeit" });
  await enableEntries.uncheck();
  await expect(entryFields).toHaveCount(0);
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");
  await page.goto(url() + "/events/" + event.id);
  await expect(extras.getByText("Am Haupteingang")).toBeVisible();
  await expect(participants).toHaveCount(0);
});

test("M1 · Teamleitung, Einzelrechte und historischer Austritt", async ({
  page,
  browser,
}) => {
  await login(page);
  const office = page.request;
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M1 Campus",
  });
  const own = await group(office, "Team Lesung");
  const other = await group(office, "Team Technik");
  const editorial = await group(office, "Musikredaktion", "USER");
  const carrier = await group(office, "Teamleitung Lesung", "USER");
  const continued = await group(office, "Teammitglied Technik", "USER");
  const leader = await addPerson(office, "Lea", "Leitung");
  const helper = await addPerson(office, "Tom", "Leitung", {
    officeNote: "Nur im Büro sichtbar",
  });
  const march = pastYear + "-03-01";
  const may = pastYear + "-05-15";
  await member(office, own, leader.id, "Leitung", march);
  await member(office, own, helper.id, "Mitglied", march);
  await member(office, other, leader.id, "Mitglied", march);
  await member(office, carrier, leader.id, "Mitglied", march);
  await member(office, continued, leader.id, "Mitglied", march);
  await member(office, editorial, leader.id, "Mitglied", march);
  await grant(office, carrier, "group.read", "GROUP", own.id);
  await grant(office, carrier, "membership.edit", "GROUP", own.id);
  await grant(office, carrier, "person.read", "GROUP", own.id, 1);
  await grant(office, continued, "group.read", "GROUP", other.id);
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
  await grant(office, editorial, "event.read", "EVENT_GROUP", youth.id);
  await grant(office, editorial, "event.read", "EVENT_GROUP", sunday.id);
  const begins = new Date(Date.now() + 86400000).toISOString();
  const ends = new Date(+new Date(begins) + 3600000).toISOString();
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
  await dialog.getByLabel("Empfängergruppe").selectOption(editorial.id);
  await dialog.getByLabel("Berechtigung").selectOption("song.assign");
  await dialog.getByLabel("Geltungsbereich").selectOption("EVENT_GROUP");
  await dialog.getByLabel("Ziel").selectOption(sunday.id);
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
    await login(leadPage, leader.email, "/gruppen");
    const selectGroup = leadPage.getByLabel("Gruppe wählen");
    await selectGroup.selectOption(own.id);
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
    await selectGroup.selectOption(other.id);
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
              roleId: requireFixture(other.type.roles[0]).id,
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
    await member(office, carrier, leader.id, "Mitglied", may, "LEFT");
    await member(office, own, leader.id, "Leitung", may, "LEFT");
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

test("M2 · Bedarf, Antworten ohne Login, Ersatz und aktuelle persönliche Einsatzdetails", async ({
  page,
  browser,
}) => {
  await login(page);
  const office = page.request;
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M2 Campus",
  });
  const sunday = await post(office, "/api/event-groups", {
    name: "Sonntagsgottesdienste M2",
    campusId: campus.id,
  });
  const youth = await post(office, "/api/event-groups", {
    name: "Jugendgottesdienste M2",
    campusId: campus.id,
  });
  const hall = await post(office, "/api/venues", {
    name: "Saal",
    campusId: campus.id,
    room: "Großer Raum",
  });
  const house = await post(office, "/api/venues", {
    name: "Gemeindehaus",
    campusId: campus.id,
    address: "Kirchweg 1",
  });
  const team = await group(office, "Welcome M2", "TEAM", {
    campusId: campus.id,
  });
  const category = await post(office, "/api/service-categories", {
    name: "Welcome M2",
  });
  const service = await post(office, "/api/services", {
    name: "Begrüßung",
    categoryId: category.id,
    teamId: team.id,
  });
  const people = await Promise.all(
    ["Anna", "Ben", "Cara"].map((name) => addPerson(office, name, "Welcome")),
  );
  for (const person of people) await member(office, team, person.id);
  const teamBefore = await get(office, "/api/groups/" + team.id + "/members");
  const roleCarrier = await group(office, "Sonntagsleitung M2", "USER");
  const leader = await addPerson(office, "Alex", "Sonntagsleitung");
  await member(office, roleCarrier, leader.id);
  await grant(office, roleCarrier, "event.read", "EVENT_GROUP", sunday.id);
  await grant(office, roleCarrier, "event.read", "EVENT_GROUP", youth.id);
  await grant(office, roleCarrier, "event.edit", "EVENT_GROUP", sunday.id);
  await grant(office, roleCarrier, "service.assign", "EVENT_GROUP", sunday.id);
  await page.reload();
  await page.getByRole("button", { name: "Event anlegen" }).click();
  const eventDialog = page.getByRole("dialog");
  const eventDay = addDays(today, 1);
  await eventDialog.getByLabel("Titel").fill("Sonntagsgottesdienst M2");
  await eventDialog.getByLabel("Eventgruppe").selectOption(sunday.id);
  await eventDialog.getByLabel("Beginn").fill(eventDay + "T10:00");
  await eventDialog.getByLabel("Ende").fill(eventDay + "T10:45");
  await eventDialog.getByLabel("Ort").selectOption(hall.id);
  await eventDialog.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Sonntagsgottesdienst M2" }),
  ).toBeVisible();
  const createdUrl = page.url();
  const eventId = requireFixture(
    new URL(createdUrl).pathname.split("/").at(-1),
  );
  await page.goto(url() + "/kalender");
  await expect(page.locator(".calendar-grid")).toBeVisible();
  if (!(await page.locator('[data-date="' + eventDay + '"]').count()))
    await page.getByRole("button", { name: "Nächster Zeitraum" }).click();
  const originalDay = page.locator('[data-date="' + eventDay + '"]');
  const destinationDay = addDays(eventDay, dayIndex(eventDay) === 0 ? 1 : -1);
  const destination = page.locator('[data-date="' + destinationDay + '"]');
  const tile = page
    .locator(".calendar-event")
    .filter({ hasText: "Sonntagsgottesdienst M2" });
  await expect(originalDay.locator(tile)).toHaveCSS("--event-color", "#17663e");
  await originalDay.locator(tile).dragTo(destination);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  await expect(destination.locator(tile)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await destination.locator(tile).dragTo(originalDay);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  await expect(originalDay.locator(tile)).toBeVisible();
  await page.goto(createdUrl);
  await expect(
    page.getByRole("heading", { name: "Sonntagsgottesdienst M2" }),
  ).toBeVisible();
  const event = await get<{
    appointment: { startsAt: string; endsAt: string };
  }>(office, "/api/events/" + eventId);
  const youthEvent = await post(office, "/api/events", {
    ...event.appointment,
    title: "Jugendgottesdienst M2",
    venueId: hall.id,
    eventGroupId: youth.id,
  });
  await page.getByRole("link", { name: "Verwaltung", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Einstellungsbereiche" })
    .getByRole("link", { name: /^Eventgruppen/ })
    .click();
  const eventGroups = page.getByRole("region", { name: "Eventgruppen" });
  await eventGroups
    .locator(".toolbar")
    .filter({ hasText: "Sonntagsgottesdienste M2" })
    .getByRole("button", { name: "Bearbeiten" })
    .click();
  await eventGroups.getByLabel("Kalenderfarbe").selectOption("PURPLE");
  await eventGroups
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await expect(
    eventGroups.getByRole("button", { name: "Anlegen", exact: true }),
  ).toBeVisible();
  await page.goto(createdUrl);
  const leaderPage = await browser.newPage();
  try {
    await invite(office, leaderPage, leader);
    await login(leaderPage, leader.email, "/events/" + eventId);
    await leaderPage.getByLabel("Dienst").selectOption(service.id);
    await leaderPage.getByLabel("Positionen", { exact: true }).fill("2");
    await leaderPage.getByRole("button", { name: "Speichern" }).click();
    await expect(leaderPage.locator(".position-card.open")).toHaveCount(2);
    const scopedDenied = await leaderPage.request.patch(
      url() + "/api/events/" + youthEvent.id + "/demand",
      { data: { serviceId: service.id, count: 2 } },
    );
    expect(scopedDenied.status()).toBe(403);
    await leaderPage.goto(url() + "/kalender");
    await expect(leaderPage.locator(".calendar-grid")).toBeVisible();
    const youthTile = leaderPage
      .locator(".calendar-event")
      .filter({ hasText: "Jugendgottesdienst M2" });
    const sundayTile = leaderPage
      .locator(".calendar-event")
      .filter({ hasText: "Sonntagsgottesdienst M2" });
    const locator = leaderPage.locator('[data-date="' + eventDay + '"]');
    if (!(await locator.count()))
      await leaderPage
        .getByRole("button", { name: "Nächster Zeitraum" })
        .click();
    await expect(youthTile).toHaveAttribute("draggable", "false");
    await expect(youthTile).toHaveCSS("--event-color", "#2346c8");
    await expect(sundayTile).toHaveCSS("--event-color", "#5b3fc4");
    await leaderPage
      .getByRole("button", { name: "Monat", exact: true })
      .click();
    await expect(youthTile).toBeVisible();
    await expect(sundayTile).toHaveCSS("--event-color", "#5b3fc4");
    await leaderPage.getByLabel("Eventgruppe filtern").selectOption(youth.id);
    await expect(
      leaderPage.getByRole("link", { name: "Sonntagsgottesdienst M2" }),
    ).toHaveCount(0);
    await expect(youthTile).toBeVisible();
    await leaderPage.goto(createdUrl);
    const positions = leaderPage.locator(".position-card");
    async function request(
      position: number,
      person: Person,
      replacement = false,
    ) {
      await positions
        .nth(position)
        .getByRole("button", {
          name: replacement ? "Ersatz anfragen" : "Person anfragen",
        })
        .click();
      const dialog = leaderPage.getByRole("dialog");
      await dialog.getByLabel("Person aus dem Team").selectOption(person.id);
      await dialog.getByRole("button", { name: "Person anfragen" }).click();
      await expect(
        positions.nth(position).getByText("Angefragt", { exact: true }),
      ).toBeVisible();
    }
    await request(0, requireFixture(people[0]));
    await request(1, requireFixture(people[1]));

    const volunteer = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      const first = await emailLink(
        requireFixture(people[0]).email,
        "Dienstanfrage: Begrüßung",
      );
      const second = await emailLink(
        requireFixture(people[1]).email,
        "Dienstanfrage: Begrüßung",
      );
      await volunteer.goto(first);
      await volunteer.getByRole("button", { name: "Zusagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await volunteer.goto(second);
      await volunteer.getByRole("button", { name: "Absagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await leaderPage.reload();
      await expect(leaderPage.locator(".position-card.open")).toHaveCount(1);
      await expect(leaderPage.getByText("1 von 2 zugesagt")).toBeVisible();
      await leaderPage
        .getByRole("link", { name: "Dienstplan", exact: true })
        .click();
      await expect(leaderPage.getByText("1 offen")).toBeVisible();
      await expect(
        leaderPage.getByRole("columnheader", { name: "Begrüßung" }),
      ).toBeVisible();
      await leaderPage.goto(createdUrl);
      await request(1, requireFixture(people[2]), true);
      await expect(leaderPage.getByText("1 von 2 zugesagt")).toBeVisible();
      await emailLink(
        requireFixture(people[2]).email,
        "Dienstanfrage: Begrüßung",
      );
      const pending = await get<{ positions: { attempts: ID[] }[] }>(
        office,
        "/api/events/" + eventId,
      );
      const pendingId = requireFixture(
        requireFixture(pending.positions[1]).attempts.at(-1),
      ).id;
      expect(
        (
          await leaderPage.request.post(
            url() + "/api/my-services/" + pendingId + "/answer",
            { data: { answer: "ACCEPTED" } },
          )
        ).status(),
      ).toBe(403);
      const responders = await group(office, "Rückmeldungen M2", "USER");
      await member(office, responders, requireFixture(people[2]).id);
      await grant(
        office,
        responders,
        "service.respond",
        "EVENT_GROUP",
        sunday.id,
      );
      await invite(office, volunteer, requireFixture(people[2]));
      await login(volunteer, requireFixture(people[2]).email, "/meine-dienste");
      await expect
        .poll(() =>
          volunteer.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      await volunteer.getByRole("button", { name: "Zusagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await leaderPage.reload();
      await expect(leaderPage.getByText("Besetzung vollständig")).toBeVisible();
      await positions.nth(1).getByText("Verlauf").click();
      await expect(positions.nth(1).locator("li")).toHaveText([
        /Ben Welcome · Angefragt/,
        /Ben Welcome · Abgesagt/,
        /Cara Welcome · Angefragt/,
        /Cara Welcome · Zugesagt/,
      ]);
      expect(await get(office, "/api/groups/" + team.id + "/members")).toEqual(
        teamBefore,
      );
      const detail = await get<{ positions: Position[] }>(
        office,
        "/api/events/" + eventId,
      );
      expect(detail.positions.map((position) => position.state)).toEqual([
        "ACCEPTED",
        "ACCEPTED",
      ]);

      await expect(
        volunteer.getByText("Großer Raum", { exact: false }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Bearbeiten" }).click();
      const editing = page.getByRole("dialog");
      await editing.getByLabel("Beginn").fill(eventDay + "T11:00");
      await editing.getByLabel("Ende").fill(eventDay + "T11:45");
      await editing.getByLabel("Ort").selectOption(house.id);
      await editing.getByRole("button", { name: "Speichern" }).click();
      await editing
        .getByRole("button", { name: "Änderung bestätigen" })
        .click();
      await expect(
        page.getByRole("main").getByText("Gemeindehaus", { exact: true }),
      ).toBeVisible();
      await expect(
        volunteer.getByText("Gemeindehaus", { exact: false }),
      ).toBeVisible();
      await expect(
        volunteer.getByText("11:00", { exact: false }),
      ).toBeVisible();
      for (const person of [
        requireFixture(people[0]),
        requireFixture(people[2]),
      ]) {
        expect(
          await mailText(
            mail(),
            person.email,
            "Termin geändert: Sonntagsgottesdienst M2",
          ),
        ).toContain("Gemeindehaus");
        expect(
          await matchingMail(
            mail(),
            person.email,
            "Termin geändert: Sonntagsgottesdienst M2",
          ),
        ).toHaveLength(1);
      }
      expect(
        await matchingMail(
          mail(),
          requireFixture(people[1]).email,
          "Termin geändert: Sonntagsgottesdienst M2",
        ),
      ).toHaveLength(0);

      const retained = await addPerson(office, "Anna", "Gemeinde");
      await page.goto(url() + "/personen/" + retained.id);
      await page
        .getByRole("button", { name: "Dubletten zusammenführen" })
        .click();
      const mergeDialog = page.getByRole("dialog");
      await mergeDialog
        .getByRole("combobox", { name: "Weitere Person" })
        .selectOption(requireFixture(people[0]).id);
      await mergeDialog
        .getByRole("button", { name: "Personen zusammenführen" })
        .click();
      await expect(mergeDialog).toBeHidden();
      await page
        .getByRole("button", { name: "Mitgliedschaften und Einsätze anzeigen" })
        .click();
      await expect(
        page.getByText(/Welcome M2 · Mitglied · Aktiv/),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Sonntagsgottesdienst M2" }),
      ).toHaveAttribute("href", "/events/" + eventId);
      await expect(
        page.getByText(/Begrüßung · Position 1 · Zugesagt/),
      ).toBeVisible();
      expect(
        (await volunteer.request.post(url() + "/api/auth/logout")).status(),
      ).toBe(201);
      await volunteer.getByRole("button", { name: "Aktualisieren" }).click();
      await expect(volunteer).toHaveURL(/\/anmelden\?weiter=/);
      await expect(volunteer.getByText("Sonntagsgottesdienst M2")).toHaveCount(
        0,
      );
    } finally {
      await volunteer.close();
    }
  } finally {
    await leaderPage.close();
  }
});

test("M4 · Ablauf planen, umsortieren und eigene Aufgabe sehen", async ({
  page,
}) => {
  await login(page);
  const office = page.request;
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
  const team = await group(office, "Musikteam Ablauf", "TEAM", {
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
  await page
    .getByLabel("Person (optional)")
    .selectOption({ label: "Gemeinde Büro" });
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

test("M4 · Sonntagstermine mobil anlegen und einzeln verschieben", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const campus = await post(page.request, "/api/admin/directory/campuses", {
    name: "Mobiler Serienstandort",
  });
  const eventGroup = await post(page.request, "/api/event-groups", {
    name: "Mobile Sonntage",
    campusId: campus.id,
  });
  await post(page.request, "/api/venues", {
    name: "Mobiler Saal",
    campusId: campus.id,
    room: "Saal",
  });
  const sunday = addDays(today, (6 - dayIndex(today) + 7) % 7);
  await page.goto(url() + "/kalender?eventGroupId=" + eventGroup.id);
  await page.getByRole("button", { name: "Event anlegen" }).click();
  await page.getByLabel("Titel", { exact: true }).fill("Mobile Sonntagsserie");
  await page.getByLabel("Beginn", { exact: true }).fill(sunday + "T10:00");
  await page.getByLabel("Ende", { exact: true }).fill(sunday + "T11:00");
  await page.getByLabel("Wiederholen", { exact: true }).check();
  await page.getByLabel("Serienende").selectOption("count");
  await page.getByLabel("Anzahl Termine").fill("4");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    page.getByText("Serientermin", { exact: true }).first(),
  ).toBeVisible();
  const events = await get<
    { id: string; appointment: { startsAt: string; seriesId: string } }[]
  >(
    page.request,
    "/api/events?" +
      new URLSearchParams({
        eventGroupId: eventGroup.id,
        from: requireFixture(fromBerlin(sunday + "T00:00")),
        to: requireFixture(fromBerlin(addDays(sunday, 28) + "T00:00")),
      }).toString(),
  );
  expect(events).toHaveLength(4);
  const third = requireFixture(events[2]);
  await page.goto(url() + "/events/" + third.id);
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page
    .getByLabel("Beginn", { exact: true })
    .fill(addDays(sunday, 14) + "T11:00");
  await page
    .getByLabel("Ende", { exact: true })
    .fill(addDays(sunday, 14) + "T12:00");
  await page.getByLabel("Umfang der Änderung").selectOption("single");
  const request = page.waitForRequest(
    (req) =>
      req.method() === "PATCH" &&
      req.url().endsWith("/api/calendar/series/occurrences/" + third.id),
  );
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  expect((await request).postDataJSON() as unknown).toMatchObject({
    scope: "single",
  });
  await expect(page.getByText(/11:00/).first()).toBeVisible();
});

test("M4 · Vorlage, Raumkonflikt, deduplizierte Mail und Tausch im richtigen Geltungsbereich", async ({
  page,
  browser,
}) => {
  await login(page);
  const office = page.request;
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M4 Abnahmestandort",
  });
  const groupA = await post(office, "/api/event-groups", {
    name: "M4 Sonntag",
    campusId: campus.id,
  });
  const groupB = await post(office, "/api/event-groups", {
    name: "M4 Fremdgruppe",
    campusId: campus.id,
  });
  const hall = await post(office, "/api/venues", {
    name: "M4 Saal",
    campusId: campus.id,
    room: "Saal",
  });
  const house = await post(office, "/api/venues", {
    name: "M4 Gemeindehaus",
    campusId: campus.id,
    room: "Gemeindehaus",
  });
  const addRoom = (name: string, venueId: string) =>
    post(office, "/api/resources", {
      name,
      venueId,
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
    });
  const hallRoom = await addRoom("M4 Saalraum", hall.id);
  const houseRoom = await addRoom("M4 Hausraum", house.id);
  const team = await group(office, "M4 Begrüßungsteam", "TEAM", {
    campusId: campus.id,
  });
  const rights = await group(office, "M4 Tauschrechte", "USER");
  const category = await post(office, "/api/service-categories", {
    name: "M4 Abnahmedienste",
  });
  const service = await post(office, "/api/services", {
    name: "M4 Begrüßung",
    teamId: team.id,
    categoryId: category.id,
  });
  const type = await post(office, "/api/event-types", {
    name: "M4 Gottesdiensttyp",
    eventFields: [],
    entryFields: [],
    entriesEnabled: false,
  });
  const template = await post(
    office,
    `/api/event-groups/${groupA.id}/templates`,
    {
      name: "Sonntagsgottesdienst M4",
      venueId: hall.id,
      eventTypeId: type.id,
      durationMinutes: 60,
      services: [{ serviceId: service.id, count: 2 }],
      resourceIds: [],
    },
  );
  const [original, assigned, replacement] = await Promise.all(
    ["Antonia", "Bea", "Caro"].map((name) => addPerson(office, name, "M4Test")),
  );
  assert(original && assigned && replacement);
  for (const person of [original, assigned, replacement])
    await member(office, team, person.id);
  for (const person of [original, replacement])
    await member(office, rights, person.id);
  await grant(office, rights, "service.swap", "EVENT_GROUP", groupA.id);
  await grant(office, rights, "calendar.edit", "EVENT_GROUP", groupB.id);
  await grant(office, rights, "event.read", "EVENT_GROUP", groupB.id);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  const [sourcePage, replacementPage] = await Promise.all(
    contexts.map((context) => context.newPage()),
  );
  try {
    assert(sourcePage && replacementPage);
    await invite(office, sourcePage, original);
    await invite(office, replacementPage, replacement);
    const sunday = addDays(today, (6 - dayIndex(today) + 7) % 7);
    const third = addDays(sunday, 14);
    const clear = {
      startsAt: fromBerlin(third + "T11:00"),
      endsAt: fromBerlin(third + "T12:00"),
    };
    await post(office, "/api/resources/bookings", {
      resourceId: houseRoom.id,
      ...clear,
    });
    const series = await post<{ id: string; eventIds: string[] }>(
      office,
      "/api/calendar/series",
      {
        title: "Sonntagsgottesdienst M4",
        eventGroupId: groupA.id,
        venueId: hall.id,
        templateId: template.id,
        rule: {
          frequency: "weekly",
          interval: 1,
          weekdays: [7],
          count: 4,
          localTime: "10:00",
          durationMinutes: 60,
          startDate: sunday,
        },
      },
    );
    expect(series.eventIds).toHaveLength(4);
    const [first, second, selected, fourth] = series.eventIds;
    assert(first && second && selected && fourth);
    type Event = ID & {
      appointment: { startsAt: string; endsAt: string; venueId: string };
      positions: Position[];
    };
    async function details(id: string) {
      return get<Event>(office, "/api/events/" + id);
    }
    const before = await Promise.all(series.eventIds.map(details));
    for (const event of before) {
      expect(event.positions.map(({ state }) => state)).toEqual([
        "OPEN",
        "OPEN",
      ]);
      const period = new URLSearchParams({
        eventId: event.id,
        startsAt: event.appointment.startsAt,
        endsAt: event.appointment.endsAt,
      });
      expect(
        await get(office, "/api/resources/bookings?" + period.toString()),
      ).toMatchObject([{ resourceId: hallRoom.id, status: "CONFIRMED" }]);
    }
    const selectedBefore = requireFixture(before[2]);
    for (const [index, person] of [original, assigned].entries()) {
      await post(
        office,
        `/api/positions/${requireFixture(selectedBefore.positions[index]).id}/request`,
        { personId: person.id },
      );
      const link = new URL(
        await emailLink(person.email, "Dienstanfrage: M4 Begrüßung"),
      );
      const token = new URLSearchParams(link.hash.slice(1)).get("token");
      await post(office, "/api/service-link/answer", {
        token,
        answer: "ACCEPTED",
      });
    }
    const agenda = await office.patch(
      url() + `/api/events/${selected}/agenda`,
      {
        data: {
          revision: 0,
          items: [
            {
              id: crypto.randomUUID(),
              title: "Einlass",
              duration: 10,
              notes: "",
              tasks: [{ title: "Tür öffnen", personId: original.id }],
              song: null,
            },
          ],
        },
      },
    );
    expect(agenda.status()).toBe(200);
    await login(sourcePage, original.email, "/meine-dienste");
    await login(replacementPage, replacement.email, "/meine-dienste");
    expect(
      (
        await replacementPage.request.get(url() + `/api/events/${selected}`)
      ).status(),
    ).toBe(403);
    expect(
      (
        await replacementPage.request.post(
          url() + `/api/events/${selected}/preview-change`,
          {
            data: {
              schedule: {
                title: "Sonntagsgottesdienst M4",
                venueId: house.id,
                ...clear,
              },
            },
          },
        )
      ).status(),
    ).toBe(403);
    await page.goto(url() + `/events/${selected}`);
    await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Beginn", { exact: true }).fill(third + "T11:00");
    await dialog.getByLabel("Ende", { exact: true }).fill(third + "T12:00");
    await dialog.getByLabel("Ort", { exact: true }).selectOption(house.id);
    await dialog.getByLabel("Umfang der Änderung").selectOption("single");
    await dialog
      .getByRole("button", { name: "Speichern", exact: true })
      .click();
    await expect(
      dialog.getByText(/M4 Hausraum.*Ressource belegt/),
    ).toBeVisible();
    await expect(dialog.getByText(/Tür öffnen.*Antonia/)).toBeVisible();
    expect((await details(selected)).appointment.venueId).toBe(hall.id);
    await dialog.getByRole("button", { name: "Änderung bestätigen" }).click();
    await expect(page.getByText("M4 Hausraum", { exact: true })).toBeVisible();
    expect((await details(selected)).appointment).toMatchObject({
      venueId: house.id,
      ...clear,
    });
    for (const [index, id] of [first, second, fourth].entries())
      expect((await details(id)).appointment).toEqual(
        requireFixture(before[index === 2 ? 3 : index]).appointment,
      );
    for (const person of [original, assigned]) {
      await mailText(
        mail(),
        person.email,
        "Termin geändert: Sonntagsgottesdienst M4",
      );
      expect(
        await matchingMail(
          mail(),
          person.email,
          "Termin geändert: Sonntagsgottesdienst M4",
        ),
      ).toHaveLength(1);
    }
    const serviceCard = sourcePage.getByRole("article", {
      name: "M4 Begrüßung",
    });
    await serviceCard.getByRole("button", { name: "Tausch anbieten" }).click();
    const swapDialog = sourcePage.getByRole("dialog");
    await swapDialog.getByLabel("Ersatzperson").selectOption(replacement.id);
    await swapDialog.getByRole("button", { name: "Tausch anbieten" }).click();
    await expect(serviceCard.getByText("Tausch ausstehend")).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Tausch ausstehend", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Antonia M4Test", { exact: true }),
    ).toBeVisible();
    await replacementPage.goto(
      await emailLink(replacement.email, "Diensttausch: M4 Begrüßung"),
    );
    await replacementPage
      .getByRole("button", { name: "Tausch annehmen" })
      .click();
    await expect(
      replacementPage.getByText("Tausch bestätigt", { exact: true }),
    ).toBeVisible();
    await expect(serviceCard).toHaveCount(0);
    await replacementPage.getByRole("link", { name: "Meine Dienste" }).click();
    await expect(
      replacementPage
        .getByRole("article", { name: "M4 Begrüßung" })
        .getByText("Zugesagt", { exact: true }),
    ).toBeVisible();
    await page.reload();
    const swappedPosition = page.locator(".position-card").filter({
      has: page.getByText("Caro M4Test", { exact: true }),
    });
    await swappedPosition.getByText("Verlauf", { exact: true }).click();
    await expect(swappedPosition.getByRole("listitem")).toHaveText([
      /Antonia M4Test · Angefragt$/,
      /Antonia M4Test · Zugesagt$/,
      / · Tausch ausstehend$/,
      /Caro M4Test · Angefragt$/,
      /Caro M4Test · Zugesagt$/,
      / · Tausch bestätigt$/,
    ]);
    for (const person of [original, replacement]) {
      await mailText(
        mail(),
        person.email,
        "Diensttausch bestätigt: M4 Begrüßung",
      );
      expect(
        await matchingMail(
          mail(),
          person.email,
          "Diensttausch bestätigt: M4 Begrüßung",
        ),
      ).toHaveLength(1);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("Event anlegen ohne Ort am Standort führt zu Verwaltung → Orte", async ({
  page,
}) => {
  await login(page);
  const office = page.request;
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "Ortloser Campus",
  });
  const group = await post(office, "/api/event-groups", {
    name: "Ortlose Gottesdienste",
    campusId: campus.id,
  });
  await page.reload();
  await page.getByRole("button", { name: "Event anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Eventgruppe").selectOption(group.id);
  await expect(
    dialog.getByText(
      "Am Standort dieser Eventgruppe ist noch kein Ort angelegt.",
    ),
  ).toBeVisible();
  if (process.env.GEMEINDE_E2E_SHOTS)
    await dialog.screenshot({
      path: process.env.GEMEINDE_E2E_SHOTS + "/1.png",
    });
  await dialog
    .getByRole("link", { name: "Ort in der Verwaltung anlegen" })
    .click();
  await expect(page).toHaveURL(/\/verwaltung\?bereich=orte&standort=/);
  await expect(page.getByLabel("Standort")).toHaveValue(campus.id);
  if (process.env.GEMEINDE_E2E_SHOTS)
    await page.screenshot({ path: process.env.GEMEINDE_E2E_SHOTS + "/2.png" });
});
