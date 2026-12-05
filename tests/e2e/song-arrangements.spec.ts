import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { ADMIN, PASSWORD } from "../../apps/api/test/environment";
import { requireFixture } from "../fixture";

const url = () => requireFixture(process.env.GEMEINDE_E2E_URL);
const file = [
  "#VerseOrder=Verse 2,Chorus,Verse 1",
  "#verseorder=Verse 2,Chorus,Verse 1",
  "#Chords=AQID",
  "---",
  "Verse 1",
  "Ein heller Morgen",
  "---",
  "Verse 2",
  "Ein neuer Schritt",
  "---",
  "Chorus",
  "Komm und sing",
  "---",
  "$$M=<b>Echo</b>",
  "Wir hören einander",
].join("\r\n");

let cookies: Awaited<ReturnType<BrowserContext["cookies"]>>;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  try {
    await page.goto(url() + "/lieder");
    await page.getByLabel("E-Mail-Adresse").fill(ADMIN);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Lieddatenbank" }),
    ).toBeVisible();
    cookies = await page.context().cookies();
  } finally {
    await page.context().close();
  }
});

async function openLyrics(page: Page, title: string) {
  await page
    .getByRole("listitem")
    .filter({ has: page.getByText(title, { exact: true }) })
    .getByRole("button", { name: "Liedtext ansehen" })
    .click();
  return page.getByRole("dialog");
}

async function checkGeometry(dialog: Locator, desktop: boolean) {
  const lyrics = dialog.getByRole("region", { name: "Liedtext", exact: true });
  const arrangements = dialog.getByRole("region", { name: "Arrangements" });
  await expect(lyrics).toBeVisible();
  await expect(arrangements).toBeVisible();
  const geometry = await dialog
    .locator(".song-lyrics-dialog")
    .evaluate((element, desktop) => {
      const left = element
        .querySelector('.song-lyrics[aria-label="Liedtext"]')
        ?.getBoundingClientRect();
      const right = element
        .querySelector('.song-arrangements[aria-label="Arrangements"]')
        ?.getBoundingClientRect();
      if (!left || !right) throw new Error("Dialogbereiche fehlen.");
      const fits =
        element.scrollWidth <= element.clientWidth + 1 &&
        [
          ...element.querySelectorAll(
            "section, .song-lyrics-dialog__body, .song-lyrics-dialog__pane",
          ),
        ].every((region) => region.scrollWidth <= region.clientWidth + 1);
      const aligned = desktop
        ? right.x >= left.right && Math.abs(right.y - left.y) < 3
        : right.y >= left.bottom && Math.abs(right.x - left.x) < 3;
      return { aligned, fits };
    }, desktop);
  expect(geometry).toEqual({ aligned: true, fits: true });
}

test.describe("SongBeamer · lange Liedtexte und Arrangements", () => {
  const lastLyricText = "Letzte Zeile des Liedtexts";
  const lastArrangementName = "Fassung 12";

  async function openLongLyrics(page: Page, width: number) {
    const title = "Langes Lied für die Dialogprüfung · " + width;
    await page.setViewportSize({ width, height: 844 });
    await page.context().addCookies(cookies);
    const sections = Array.from({ length: 60 }, (_, index) =>
      [
        "---",
        "Vers " + (index + 1),
        ...Array.from(
          { length: 12 },
          () =>
            "Ein langer Beispielsatz wird für die Liedtextansicht umgebrochen.",
        ),
      ].join("\n"),
    );
    const imported = await page.request.post(url() + "/api/songs", {
      multipart: {
        file: {
          name: "Langes Lied.sng",
          mimeType: "application/octet-stream",
          buffer: Buffer.from(
            ["#Title=" + title, ...sections, lastLyricText].join("\n"),
          ),
        },
      },
    });
    await expect(imported).toBeOK();
    const { id } = (await imported.json()) as { id: string };
    for (let index = 1; index <= 12; index++) {
      const arrangement = await page.request.post(
        url() + "/api/songs/" + id + "/arrangements",
        {
          data: {
            name: "Fassung " + String(index).padStart(2, "0"),
            defaultKey: "C",
            songBeamerVariant: null,
            verseOrder: ["Vers 1", "Vers 60", "Vers 1"],
          },
        },
      );
      await expect(arrangement).toBeOK();
    }
    await page.goto(url() + "/lieder");
    return openLyrics(page, title);
  }

  for (const width of [390, 760]) {
    test(`scrollt bei ${width}px im Dialogkörper bis hinter den Liedtext`, async ({
      page,
    }) => {
      const dialog = await openLongLyrics(page, width);
      await checkGeometry(dialog, false);

      const lastLyric = dialog.getByText(lastLyricText, { exact: false });
      const arrangements = dialog.getByRole("region", { name: "Arrangements" });
      const lastArrangement = arrangements.getByRole("article", {
        name: lastArrangementName,
      });
      const lyricBox = requireFixture(await lastLyric.boundingBox());
      const arrangementsBox = requireFixture(await arrangements.boundingBox());
      expect(lyricBox.y + lyricBox.height).toBeLessThanOrEqual(
        arrangementsBox.y,
      );

      const body = dialog.locator(".song-lyrics-dialog__body");
      await expect(lastArrangement).not.toBeInViewport();
      await lastArrangement.scrollIntoViewIfNeeded();
      await expect(lastArrangement).toBeInViewport();
      expect(
        await body.evaluate((element) => element.scrollTop),
      ).toBeGreaterThan(0);
      const close = dialog.getByRole("button", { name: "Schließen" });
      await expect(close).toBeInViewport();

      const screenshotDir = process.env.GEMEINDE_SONG_EVIDENCE;
      if (screenshotDir && width === 390) {
        await mkdir(screenshotDir, { recursive: true });
        await dialog.locator(".song-lyrics-dialog").screenshot({
          path: join(screenshotDir, "mobil-lang.png"),
          animations: "disabled",
        });
      }
      await close.click();
      await expect(dialog).toHaveCount(0);
    });
  }

  test("scrollt Liedtext und Arrangements auf dem Desktop unabhängig", async ({
    page,
  }) => {
    const dialog = await openLongLyrics(page, 1280);
    await checkGeometry(dialog, true);

    const lastLyric = dialog.getByText(lastLyricText, { exact: false });
    const lastArrangement = dialog.getByRole("article", {
      name: lastArrangementName,
    });
    const body = dialog.locator(".song-lyrics-dialog__body");
    const [lyrics, arrangements] = await body
      .locator(".song-lyrics-dialog__pane")
      .all();
    const left = requireFixture(lyrics);
    const right = requireFixture(arrangements);
    await expect(lastArrangement).not.toBeInViewport();
    await lastLyric.scrollIntoViewIfNeeded();
    await expect(lastLyric).toBeInViewport();
    const lyricScroll = await left.evaluate((element) => element.scrollTop);
    expect(lyricScroll).toBeGreaterThan(0);
    expect(await right.evaluate((element) => element.scrollTop)).toBe(0);

    await lastArrangement.scrollIntoViewIfNeeded();
    await expect(lastArrangement).toBeInViewport();
    expect(
      await right.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    expect(await left.evaluate((element) => element.scrollTop)).toBe(
      lyricScroll,
    );
    expect(await body.evaluate((element) => element.scrollTop)).toBe(0);
  });
});

async function download(page: Page, row: Locator) {
  const download = page.waitForEvent("download");
  await row
    .getByRole("button", { name: "Arrangement als .sng herunterladen" })
    .click();
  const result = await download;
  expect(result.suggestedFilename()).toMatch(/^arrangement-[\w-]+\.sng$/);
  return readFile(requireFixture(await result.path()), "utf8");
}

test("SongBeamer · warnt bei mehrdeutigen Aliasen im Versfolgeneditor", async ({
  page,
}) => {
  const title = "Mehrdeutige Versmarker";
  await page.context().addCookies(cookies);
  await page.goto(url() + "/lieder");
  await page.getByLabel("SongBeamer-Dateien (.sng)").setInputFiles({
    name: title + ".sng",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      "#Title=" +
        title +
        "\n#VerseOrder=X,$$M=X,$$M=$$M=X\n---\n$$M=X\nerster Text\n---\n$$M=$$M=X\nzweiter Text",
    ),
  });
  await page.getByRole("button", { name: "Importieren" }).click();
  const dialog = await openLyrics(page, title);
  await expect.soft(dialog.getByText("Nicht zugeordnet: $$M=X")).toBeVisible();
  await dialog.getByRole("button", { name: "Arrangement anlegen" }).click();
  const select = dialog.getByRole("combobox", { name: "Abschnitt auswählen" });
  await expect
    .soft(select.getByRole("option", { name: "$$M=X", exact: true }))
    .toHaveCount(0);
  await expect(
    select.getByRole("option", { name: "X", exact: true }),
  ).toHaveCount(1);
  const entries = dialog.getByRole("list", { name: "Versfolge bearbeiten" });
  await expect
    .soft(entries.getByText("Nicht eindeutig zugeordnet"))
    .toHaveCount(1);
  await expect
    .soft(
      entries.getByRole("listitem").filter({
        has: page.getByText("$$M=X", { exact: true }),
      }),
    )
    .toContainText("Nicht eindeutig zugeordnet");
});

for (const viewport of [
  { label: "Desktop", width: 1280, height: 900, desktop: true },
  { label: "Mobil", width: 390, height: 844, desktop: false },
]) {
  test(`SongBeamer · Versfolgen bearbeiten und exportieren · ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    const title = "Licht am Morgen · " + viewport.label;
    await page.context().addCookies(cookies);
    await page.goto(url() + "/lieder");
    await expect(
      page.getByRole("heading", { name: "Lieddatenbank" }),
    ).toBeVisible();
    await page.getByLabel("SongBeamer-Dateien (.sng)").setInputFiles({
      name: "Licht am Morgen.sng",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("#Title=" + title + "\r\n" + file),
    });
    await page.getByRole("button", { name: "Importieren" }).click();
    const dialog = await openLyrics(page, title);
    await expect(dialog.getByText("Verse 2 → Chorus → Verse 1")).toBeVisible();
    await expect(
      dialog.getByText("<b>Echo</b>", { exact: true }),
    ).toBeVisible();
    await checkGeometry(dialog, viewport.desktop);

    const add = dialog.getByRole("button", { name: "Arrangement anlegen" });
    const save = dialog.getByRole("button", { name: "Speichern", exact: true });
    const select = dialog.getByRole("combobox", {
      name: "Abschnitt auswählen",
    });
    const append = dialog.getByRole("button", { name: "Abschnitt hinzufügen" });
    const clear = dialog.getByRole("button", { name: "Versfolge leeren" });
    const band = dialog.getByRole("article", { name: "Band", exact: true });
    const acoustic = dialog.getByRole("article", {
      name: "Akustik",
      exact: true,
    });
    await add.click();
    await dialog.getByLabel("Name des Arrangements").fill("Band");
    await expect(
      dialog
        .getByRole("list", { name: "Versfolge bearbeiten" })
        .getByRole("listitem"),
    ).toHaveCount(3);
    await select.selectOption({ label: "Chorus" });
    await append.click();
    await dialog.getByRole("button", { name: "Eintrag 4 nach oben" }).click();
    await save.click();
    await expect(
      band.getByText("Verse 2 → Chorus → Chorus → Verse 1"),
    ).toBeVisible();

    await add.click();
    await dialog.getByLabel("Name des Arrangements").fill("Akustik");
    await clear.click();
    await dialog
      .getByRole("button", { name: "Originalreihenfolge übernehmen" })
      .click();
    await expect(
      dialog
        .getByRole("list", { name: "Versfolge bearbeiten" })
        .getByRole("listitem"),
    ).toHaveCount(3);
    await clear.click();
    for (const label of ["Verse 1", "Chorus", "Verse 2"]) {
      await select.selectOption({ label });
      await append.click();
    }
    await dialog.getByRole("button", { name: "Eintrag 2 entfernen" }).click();
    await save.click();
    await expect(acoustic.getByText("Verse 1 → Verse 2")).toBeVisible();

    const screenshotDir = process.env.GEMEINDE_SONG_EVIDENCE;
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await dialog.locator(".song-lyrics-dialog__body").evaluate((body) => {
        body.scrollTop = 0;
      });
      await dialog.locator(".song-lyrics-dialog").screenshot({
        path: join(screenshotDir, viewport.label.toLowerCase() + ".png"),
        animations: "disabled",
      });
    }
    const bandFile = await download(page, band);
    expect(bandFile).toContain("#VerseOrder=Verse 2,Chorus,Chorus,Verse 1\r\n");
    const acousticFile = await download(page, acoustic);
    expect(acousticFile.match(/^#verseorder=/gim)).toHaveLength(1);
    expect(acousticFile).toContain("#VerseOrder=Verse 1,Verse 2\r\n");

    await band.getByRole("button", { name: "Bearbeiten" }).click();
    await clear.click();
    await save.click();
    await expect(band.getByText("Keine Versfolge festgelegt.")).toBeVisible();
    await page.reload();
    await openLyrics(page, title);
    await expect(band.getByText("Keine Versfolge festgelegt.")).toBeVisible();
    await expect(acoustic.getByText("Verse 1 → Verse 2")).toBeVisible();
    const cleared = await download(page, band);
    expect(cleared).not.toMatch(/^#verseorder=/im);
    expect(cleared).toContain("#Chords=AQID\r\n---\r\nVerse 1");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
}
