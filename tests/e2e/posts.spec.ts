import { expect, signIn, test, url } from "./fixtures";
import { fixtures, invite, role } from "./support/api";
import { choose } from "./support/select";

test("schreibt, veröffentlicht und löscht einen Beitrag für eine Gruppe", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { group, person, member } = fixtures(api);
  const music = await group("Musik Beitrag E2E");
  const youth = await group("Jugend Beitrag E2E");
  const singer = await person("Mia", "Beitrag");
  const other = await person("Jona", "Beitrag");
  await member(music.id, singer.id, role(music));
  await member(youth.id, other.id, role(youth));

  await page.goto(url() + "/beitraege");
  await page.getByRole("button", { name: "Beitrag schreiben" }).click();
  const dialog = page.getByRole("dialog").last();
  await choose(dialog.getByLabel("Gruppe"), "Musik Beitrag E2E");
  await dialog.getByLabel("Titel").fill("Probe am Freitag");
  await dialog
    .getByLabel("Text")
    .fill('Beginn um **acht**\n\n<img src=x onerror="window.hacked=1">');
  await dialog.getByRole("button", { name: "Vorschau" }).click();
  await expect(dialog.locator("strong")).toHaveText("acht");
  await expect(dialog.locator("img")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Weiter schreiben" }).click();
  await dialog.getByRole("button", { name: "Als Entwurf speichern" }).click();

  // The list follows the draft to where it can be found.
  await expect(page.getByLabel("Status")).toHaveValue("DRAFT");
  const post = page.getByRole("article", { name: "Probe am Freitag" });
  await expect(post).toContainText("Entwurf");
  await post.getByRole("button", { name: "veröffentlichen" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("PUBLISHED");
  await expect(post).toContainText("Musik Beitrag E2E");

  // The member reads it on a phone; nobody else learns of it.
  const phone = { viewport: { width: 375, height: 740 } };
  const reader = await browser.newPage(phone);
  await invite(api, reader, singer);
  await signIn(reader, singer.email, "/beitraege");
  const shown = reader.getByRole("article", { name: "Probe am Freitag" });
  await expect(shown.locator("strong")).toHaveText("acht");
  await expect(shown).toContainText('<img src=x onerror="window.hacked=1">');
  await expect(shown.locator("img")).toHaveCount(0);
  await expect(shown.getByRole("button")).toHaveCount(0);
  const overflow = () =>
    document.documentElement.scrollWidth - window.innerWidth;
  expect(await reader.evaluate(overflow)).toBeLessThanOrEqual(0);
  await shown.getByRole("link", { name: "Probe am Freitag" }).click();
  await expect(reader).toHaveURL(/\/beitraege\/[\da-f-]+$/u);
  await expect(shown).toBeVisible();
  const link = reader.url();
  await reader.close();

  const outsider = await browser.newPage(phone);
  await invite(api, outsider, other);
  await signIn(outsider, other.email, "/beitraege");
  await expect(
    outsider.getByText("Zurzeit gibt es keine.", { exact: false }),
  ).toBeVisible();
  await outsider.goto(link);
  await expect(outsider.getByRole("alert")).toContainText(
    "Eintrag nicht gefunden.",
  );
  await outsider.close();

  // The page of the group shows the same post.
  await page.goto(url() + "/gruppen");
  await choose(page.getByLabel("Gruppe wählen"), "Musik Beitrag E2E");
  const news = page.getByRole("region", { name: "Beiträge" });
  await news.getByRole("button", { name: "bearbeiten" }).click();
  await dialog.getByLabel("Titel").fill("Probe am Samstag");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const changed = news.getByRole("article", { name: "Probe am Samstag" });
  await expect(changed).toContainText("bearbeitet am");
  await changed.getByRole("button", { name: "archivieren" }).click();
  await expect(news.getByLabel("Status")).toHaveValue("ARCHIVED");
  await changed.getByRole("button", { name: "löschen" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Löschen", exact: true })
    .click();
  await expect(news).toContainText("Es gibt keine archivierten Beiträge.");
});
