import { expect, test, type Page } from "@playwright/test";
import { ADMIN, PASSWORD } from "../../apps/api/test/environment";
import { requireFixture } from "../fixture";

const url = () => requireFixture(process.env.GEMEINDE_E2E_URL);
const title = "Schlagwort im Browser";

async function signIn(page: Page) {
  await page.goto(url() + "/lieder");
  await page.getByLabel("E-Mail-Adresse").fill(ADMIN);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lieddatenbank" }),
  ).toBeVisible();
}

test("pflegt Links und legt Schlagworte per Enter an", async ({ page }) => {
  await signIn(page);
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
