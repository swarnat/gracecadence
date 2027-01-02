import type { BrowserContext, Page } from "@playwright/test";
import { coverFixture } from "../../apps/api/test/document-fixtures";
import { addDays, berlinDay, fromBerlin } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";
import { post } from "./support/api";

type Api = Parameters<typeof post>[0];

async function publishedEvent(api: Api, label: string) {
  const { id: campusId } = await post(api, "/api/admin/directory/campuses", {
    name: label,
  });
  const eventGroup = await post(api, "/api/event-groups", {
    name: label,
    campusId,
  });
  const venue = await post(api, "/api/venues", {
    name: label,
    room: "Saal",
    campusId,
  });
  const day = addDays(berlinDay(), 1);
  const schedule = (time: string) => ({
    title: label + "fest",
    venueId: venue.id,
    startsAt: fromBerlin(`${day}T${time}`),
    endsAt: fromBerlin(day + "T22:00"),
  });
  const { id } = await post(api, "/api/events", {
    ...schedule("18:00"),
    eventGroupId: eventGroup.id,
  });
  const published = await api.put(`${url()}/api/events/${id}/publication`, {
    data: { title: null, description: "", scope: "single" },
  });
  expect(published.ok()).toBe(true);
  return {
    campusId,
    async move(time: string) {
      const moved = await api.patch(`${url()}/api/events/${id}`, {
        data: schedule(time),
      });
      expect(moved.ok(), await moved.text()).toBe(true);
    },
  };
}

/** A website at the address whose only content is the embedded page. */
async function website(context: BrowserContext, origin: string, src: string) {
  await context.route(origin + "/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Website</title>${src}`,
    }),
  );
  const page = await context.newPage();
  await page.goto(origin + "/");
  return page;
}
const inFrame = (page: Page) => page.frameLocator("iframe");

test("zeigt Termine nur auf erlaubten Websites", async ({
  adminPage: page,
  api,
  browser,
}) => {
  await publishedEvent(api, "Einbettung");
  await publishedEvent(api, "Nachbarort");
  await page.goto(url() + "/verwaltung/einbettung");
  await expect(page.getByText("Zurzeit darf keine Website")).toBeVisible();
  const address = page.getByLabel("Adresse der Website");
  const allow = page.getByRole("button", { name: "Website erlauben" });
  await address.fill("https://*.gemeinde.example");
  await allow.click();
  await expect(page.getByRole("alert")).toContainText("keine Platzhalter");
  await address.fill("https://www.gemeinde.example/termine");
  await allow.click();
  await expect(
    page.getByText("https://www.gemeinde.example", { exact: true }),
  ).toBeVisible();

  await page.getByLabel("Standort").selectOption({ label: "Einbettung" });
  const code = await page.getByLabel("Code zum Einfügen").inputValue();
  expect(code).toContain("/einbetten/termine?standort=");

  const context = await browser.newContext();
  const allowed = await website(context, "https://www.gemeinde.example", code);
  const event = inFrame(allowed).getByRole("link", { name: "Einbettungfest" });
  await expect(event).toBeVisible();
  await expect(
    inFrame(allowed).getByRole("link", { name: "Nachbarortfest" }),
  ).toHaveCount(0);
  await expect(inFrame(allowed).getByRole("navigation")).toHaveCount(0);
  const opened = context.waitForEvent("page");
  await event.click();
  await expect(await opened).toHaveURL(/\/oeffentlich\/termine\//u);

  const foreign = await website(context, "https://andere.example", code);
  const blocked = /frame-ancestors/u;
  const refused = foreign.waitForEvent("console", (message) =>
    blocked.test(message.text()),
  );
  await foreign.reload();
  await refused;
  await expect(
    inFrame(foreign).getByRole("link", { name: "Einbettungfest" }),
  ).toHaveCount(0);

  // The sign-in stays blocked even where the lists are allowed.
  for (const path of ["/anmelden", "/", "/einbetten/", "/oeffentlich"]) {
    const response = await api.get(url() + path, {
      headers: { accept: "text/html" },
    });
    expect(response.headers()["x-frame-options"], path).toBe("DENY");
    expect(response.headers()["content-security-policy"], path).toContain(
      "frame-ancestors 'none'",
    );
  }
  await context.close();

  await page
    .getByRole("button", { name: "https://www.gemeinde.example sperren" })
    .click();
  await expect(page.getByText("Zurzeit darf keine Website")).toBeVisible();
});

test("zeigt Termine und Abkündigungen im Foyer", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const event = await publishedEvent(api, "Foyer");
  const upload = await api.post(url() + "/api/announcements", {
    multipart: {
      deleteOn: addDays(berlinDay(), 3),
      image: {
        name: "basar.png",
        mimeType: "image/png",
        buffer: coverFixture(512),
      },
    },
  });
  const { id: announcementId } = (await upload.json()) as { id: string };

  // Typing is possible only once loading can no longer overwrite it.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/directory", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(url() + "/verwaltung/bildschirme");
  await expect(
    page.getByText("Ein Bildschirm zeigt die veröffentlichte"),
  ).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveCount(0);
  release();
  await page.getByLabel("Name").fill("Eingang");
  await page.getByLabel("Standort").selectOption({ label: "Foyer" });
  await page.getByLabel("Abwechselnd die Abkündigungen zeigen").check();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByText("nur dieses eine Mal")).toBeVisible();
  const link = await page
    .getByRole("link", { name: "Öffentliche Seite öffnen" })
    .getAttribute("href");
  expect(link).toContain("/bildschirm#token=");

  const context = await browser.newContext({ reducedMotion: "reduce" });
  const screen = await context.newPage();
  const requested: string[] = [];
  screen.on("request", (request) => requested.push(request.url()));
  await screen.clock.install();
  await screen.goto(url() + (link ?? ""));
  await expect(screen.getByText("Foyerfest")).toBeVisible();
  await expect(screen.getByText("Morgen, 18:00")).toBeVisible();
  const token = (link ?? "").split("token=")[1] ?? "";
  expect(requested.filter((address) => address.includes(token))).toEqual([]);

  await screen.clock.runFor("00:20");
  const picture = screen.getByRole("img", { name: "Abkündigung" });
  await expect(picture).toBeVisible();
  await screen.clock.runFor("00:10");
  await expect(screen.getByText("Foyerfest")).toBeVisible();

  await event.move("19:30");
  await api.delete(`${url()}/api/announcements/${announcementId}`);
  await screen.clock.runFor("02:00");
  await expect(screen.getByText("Morgen, 19:30")).toBeVisible();
  await screen.clock.runFor("00:20");
  await expect(picture).toHaveCount(0);

  // Without a network the last answer stays, and the day still changes.
  await context.setOffline(true);
  await screen.clock.runFor("02:00");
  await expect(screen.getByText("Keine Verbindung. Stand:")).toBeVisible();
  await screen.clock.fastForward("24:00:00");
  await screen.clock.runFor("00:20");
  await expect(
    screen.getByText("Heute, 19:30").or(screen.getByText("keine Termine an")),
  ).toBeVisible();
  await context.setOffline(false);

  await page.getByRole("button", { name: "Link widerrufen" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Link widerrufen" })
    .click();
  await expect(page.getByText("Der Link ist widerrufen.")).toBeVisible();

  await page.getByLabel("Name").fill("Überall");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByText("nur dieses eine Mal")).toBeVisible();
  await expect(page.getByText("Alle Standorte ·")).toBeVisible();

  await screen.clock.runFor("02:00");
  await expect(screen.getByText("Dieser Link gilt nicht mehr")).toBeVisible();
  await expect(screen.getByText("Foyerfest")).toHaveCount(0);
  await context.close();
});

test("passt vier Termine mit langen Namen auf den Bildschirm", async ({
  browser,
}) => {
  const startsAt = fromBerlin(addDays(berlinDay(), 1) + "T18:00");
  const events = [1, 2, 3, 4].map((number) => ({
    id: `00000000-0000-4000-8000-00000000000${number}`,
    title: `${number}. Gemeinsamer Familiengottesdienst mit Taufen, Kinderchor und anschließendem Mittagessen im Gemeindehaus`,
    description: "",
    startsAt,
    endsAt: fromBerlin(addDays(berlinDay(), 1) + "T19:00"),
    venue: { name: "Evangelisches Gemeindehaus", room: "Großer Saal" },
    campus: { id: "00000000-0000-4000-8000-000000000009", name: "Mitte" },
    canceled: false,
  }));
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 720 },
    { width: 1080, height: 1920 },
  ]) {
    const context = await browser.newContext({
      viewport,
      reducedMotion: "reduce",
    });
    const screen = await context.newPage();
    await screen.route("**/api/public/screens/view", (route) =>
      route.fulfill({ json: { events, announcements: [] } }),
    );
    await screen.goto(url() + "/bildschirm#token=" + "a".repeat(43));
    const last = screen.getByRole("listitem").last();
    await expect(last).toBeVisible();
    await expect
      .poll(async () => {
        const box = await last.boundingBox();
        return box ? box.y + box.height : Infinity;
      })
      .toBeLessThanOrEqual(viewport.height);
    await screen.screenshot({
      path: test.info().outputPath(`${viewport.width}.png`),
    });
    await context.close();
  }
});
