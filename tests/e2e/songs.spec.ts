import type { Page } from "@playwright/test";
import { expect, test, url } from "./fixtures";

const title = "Schlagwort im Browser";

async function openSongs(page: Page) {
  await page.goto(url() + "/lieder");
  await expect(
    page.getByRole("heading", { name: "Lieddatenbank" }),
  ).toBeVisible();
}

test("pflegt Links und legt Schlagworte per Enter an", async ({
  adminPage: page,
}) => {
  await openSongs(page);
  const imported = await page.request.post(url() + "/api/songs", {
    multipart: {
      file: {
        name: "Schlagwort.sng",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(
          `#Title=${title}\r\n#CCLI=7138371\r\n---\r\nVers 1\r\nText`,
        ),
      },
    },
  });
  await expect(imported).toBeOK();
  await page.reload();

  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByText(title, { exact: true }) });
  await row.getByRole("button", { name: "Liedtext ansehen" }).click();
  const dialog = page.getByRole("dialog");
  const details = dialog.getByRole("region", { name: "Links und Schlagworte" });
  await expect(
    details.getByRole("link", { name: "SongSelect (öffnet in neuem Tab)" }),
  ).toHaveAttribute("href", "https://songselect.ccli.com/songs/7138371/");
  await expect(details.getByText("CCLI-Liednummer 7138371")).toBeVisible();

  await details
    .getByRole("button", { name: "Links und Schlagworte bearbeiten" })
    .click();
  await details
    .getByLabel("YouTube-Link")
    .fill("https://www.youtube.com/watch?v=e2e");
  const tags = details.getByLabel("Schlagworte");
  await tags.fill("Erntedank");
  await expect(
    page.getByText("Enter legt „Erntedank“ als neues Schlagwort an."),
  ).toBeVisible();
  await tags.press("Enter");
  await tags.fill("Jugend");
  await tags.press("Enter");
  await details.getByRole("button", { name: "Speichern" }).click();

  await expect(
    details.getByRole("link", { name: "YouTube (öffnet in neuem Tab)" }),
  ).toHaveAttribute("href", "https://www.youtube.com/watch?v=e2e");
  const saved = details.getByRole("list", { name: "Schlagworte" });
  await expect(saved.getByRole("listitem")).toHaveText([
    "# Erntedank",
    "# Jugend",
  ]);
  await expect(
    row.getByRole("list", { name: `Schlagworte zu ${title}` }),
  ).toContainText("Erntedank");
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(dialog).toHaveCount(0);

  await page
    .getByRole("combobox", { name: "Schlagwort", exact: true })
    .selectOption({ label: "Jugend" });
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.locator(".song-list > li")).toHaveCount(1);
});

test("importiert eine SongBeamer-Datei, findet sie über den Liedtext und lädt sie herunter", async ({
  adminPage: page,
}) => {
  await openSongs(page);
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
  // Songs of other specs may match the fuzzy search as well.
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByText("Licht für alle", { exact: true }) });
  await row.getByRole("button", { name: "Liedtext ansehen" }).click();
  await expect(
    page.getByRole("dialog").getByText("Ein Licht im Dunkeln"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  const downloading = page.waitForEvent("download");
  await row.getByRole("button", { name: ".sng herunterladen" }).click();
  expect((await downloading).suggestedFilename()).toBe("Licht für alle.sng");
});
