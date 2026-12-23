import { expect, test, url } from "./fixtures";
import { post } from "./support/api";
import type { APIRequestContext } from "@playwright/test";

async function eventFixture(api: APIRequestContext) {
  const campus = await post(api, "/api/admin/directory/campuses", {
    name: "Bereichstest " + crypto.randomUUID(),
  });
  const group = await post(api, "/api/event-groups", {
    name: "Bereichstest",
    campusId: campus.id,
  });
  const venue = await post(api, "/api/venues", {
    name: "Bereichstest",
    campusId: campus.id,
    room: "Saal",
  });
  return post(api, "/api/events", {
    title: "Bereichstest",
    eventGroupId: group.id,
    venueId: venue.id,
    startsAt: "2027-01-03T10:00:00Z",
    endsAt: "2027-01-03T11:00:00Z",
  });
}

test("lädt nach fehlgeschlagener Sitzungsprüfung beide Voraussetzungen und das ursprüngliche Ziel", async ({
  adminPage: page,
}) => {
  let sessions = 0;
  let features = 0;
  await page.route("**/api/auth/me", (route) =>
    ++sessions === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.continue(),
  );
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/features") features++;
  });
  await page.goto(url() + "/lieder?suche=abend#ziel");
  await expect(
    page.getByRole("button", { name: "Erneut versuchen" }),
  ).toBeVisible();
  expect(features).toBe(0);
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(
    page.getByRole("heading", { name: "Lieddatenbank", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(url() + "/lieder?suche=abend#ziel");
  expect(sessions).toBe(2);
  expect(features).toBe(1);
});

test("öffnet alle fünf eingeschalteten Direktziele", async ({
  adminPage: page,
  api,
}) => {
  const event = await eventFixture(api);
  for (const [path, heading] of [
    ["/abkuendigungen", "Abkündigungen"],
    ["/dokumente", "Dokumente"],
    ["/lieder", "Lieddatenbank"],
    ["/ressourcen", "Ressourcen"],
    ["/events/" + event.id + "/ablaufplan", "Ablaufplan"],
  ]) {
    await page.goto(url() + path);
    await expect(page).toHaveURL(url() + path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
  }
});

test("unterdrückt abhängige Anfragen und Bedienelemente bei abgeschalteten Bereichen", async ({
  adminPage: page,
  api,
}) => {
  const event = await eventFixture(api);
  const dependent: string[] = [];
  await page.route("**/api/features", (route) =>
    route.fulfill({
      json: {
        songs: false,
        agenda: false,
        resources: false,
        announcements: false,
        documents: false,
      },
    }),
  );
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /^\/api\/resources(?:\/|$)|^\/api\/my-agenda-tasks$|^\/api\/event-types\/agenda-teams$|^\/api\/events\/[^/]+\/agenda/.test(
        path,
      )
    )
      dependent.push(path);
  });
  await page.goto(url() + "/events/" + event.id);
  await expect(
    page.getByRole("heading", { name: "Bereichstest", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Ablaufplan", exact: true }),
  ).toHaveCount(0);
  await page.goto(url() + "/meine-dienste");
  await expect(
    page.getByRole("heading", { name: "Meine Dienste", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Aufgaben im Ablaufplan", exact: true }),
  ).toHaveCount(0);
  await page.goto(url() + "/verwaltung/veranstaltungstypen");
  await expect(page.getByLabel("Typname")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Ablaufplan-Vorlage" }),
  ).toHaveCount(0);
  expect(dependent).toEqual([]);
});

test("behält das ursprüngliche Ziel bei abgelaufener Sitzung während des Starts", async ({
  adminPage: page,
}) => {
  await page.route("**/api/features", (route) =>
    route.fulfill({ status: 401, json: {} }),
  );
  await page.goto(url() + "/lieder?suche=abend#ziel");
  await expect(page).toHaveURL(
    (target) =>
      target.pathname === "/anmelden" &&
      target.searchParams.get("weiter") === "/lieder?suche=abend#ziel",
  );
  await expect(
    page.getByRole("button", { name: "Anmelden", exact: true }),
  ).toBeVisible();
});

test("öffnet nach erfolgreichem Wiederholen keinen inzwischen abgeschalteten Bereich", async ({
  adminPage: page,
}) => {
  let requests = 0;
  const protectedReads: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/documents"))
      protectedReads.push(request.url());
  });
  await page.route("**/api/features", (route) =>
    ++requests === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            songs: false,
            agenda: false,
            resources: false,
            announcements: false,
            documents: false,
          },
        }),
  );
  await page.goto(url() + "/dokumente");
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(page).toHaveURL(url() + "/kalender");
  await expect(
    page.getByRole("heading", { name: "Kalender", exact: true }),
  ).toBeVisible();
  expect(protectedReads).toEqual([]);
});

test("behält bei fehlgeschlagenen Bereichseinstellungen das Ziel und lädt erneut", async ({
  adminPage: page,
}) => {
  let requests = 0;
  await page.route("**/api/features", (route) => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            songs: true,
            agenda: true,
            resources: true,
            announcements: true,
            documents: true,
          },
        });
  });
  await page.goto(url() + "/dokumente?ansicht=alle#ziel");
  await expect(
    page.getByRole("button", { name: "Erneut versuchen" }),
  ).toBeVisible();
  await expect(page).toHaveURL(url() + "/dokumente?ansicht=alle#ziel");
  await expect(
    page.getByRole("heading", { name: "Dokumente", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(
    page.getByRole("heading", { name: "Dokumente", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(url() + "/dokumente?ansicht=alle#ziel");
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "Dokumente", exact: true }),
  ).toBeVisible();
  expect(requests).toBe(2);
});

test("blendet gesperrte Bereiche aus und schützt Direktlinks", async ({
  adminPage: page,
}) => {
  await page.route("**/api/features", (route) =>
    route.fulfill({
      json: {
        songs: false,
        agenda: false,
        resources: false,
        announcements: false,
        documents: false,
      },
    }),
  );
  for (const path of [
    "/abkuendigungen",
    "/dokumente",
    "/lieder",
    "/ressourcen",
    "/events/missing/ablaufplan",
  ]) {
    await page.goto(url() + path);
    await expect(page).toHaveURL(url() + "/kalender");
  }
  for (const name of [
    "Abkündigungen",
    "Dokumente",
    "Lieddatenbank",
    "Ressourcen",
  ])
    await expect(
      page.getByRole("navigation").getByRole("link", { name }),
    ).toHaveCount(0);
});
