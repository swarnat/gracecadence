import { expect, signIn, test, url } from "./fixtures";
import { fixtures, invite, role } from "./support/api";
import { photo } from "./support/files";
import { choose } from "./support/select";

test("schreibt und gestaltet, veröffentlicht und löscht einen Beitrag für eine Gruppe", async ({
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
  const text = dialog.getByRole("textbox", { name: "Text", exact: true });
  const tool = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  /** The editor takes the focus back after a tool. */
  const write = async (words: string) => {
    await expect(text).toBeFocused();
    await page.keyboard.type(words);
  };
  await text.click();
  await dialog.getByLabel("Absatzformat").selectOption("Überschrift 2");
  await write("Ablauf");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Beginn um ");
  await tool("Fett").click();
  await write("acht");
  await tool("Fett").click();
  await write(' <img src=x onerror="window.hacked=1">');
  await expect(text.locator("strong")).toHaveText("acht");

  await page.keyboard.press("Enter");
  await tool("Button").click();
  const link = page.getByRole("dialog").last();
  await link.getByLabel("Beschriftung").fill("Zur Anmeldung");
  await link.getByLabel("Adresse").fill("example.org/fest");
  await link.getByRole("button", { name: "Übernehmen" }).click();

  // An image from the folder of the group, with text beside it.
  await tool("Bilder einfügen").click();
  const picker = page.getByRole("dialog", { name: "Bilder einfügen" });
  await picker.locator("input[type=file]").setInputFiles(photo);
  await picker.getByRole("button", { name: "Chorprobe" }).click();
  await picker.getByRole("button", { name: "Bild einfügen" }).click();
  await text.locator("figure").click();
  await dialog.getByLabel("Position").selectOption("Links, Text daneben");
  await dialog.getByLabel("Beschreibung").fill("Der Chor singt");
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
  const picture = shown.locator("img");
  await expect(picture).toHaveCount(1);
  const loaded = (image: HTMLImageElement) => image.naturalWidth;
  await expect.poll(() => picture.evaluate(loaded)).toBe(512);
  const overflow = () =>
    document.documentElement.scrollWidth - window.innerWidth;
  expect(await reader.evaluate(overflow)).toBeLessThanOrEqual(0);
  await expect(
    shown.getByRole("link", { name: "Zur Anmeldung" }),
  ).toHaveAttribute("href", "https://example.org/fest");
  await shown.getByRole("button", { name: "Der Chor singt" }).click();
  const large = reader.getByRole("dialog", { name: "Der Chor singt" });
  await large.getByRole("button", { name: "Schließen" }).click();
  await expect(large).toHaveCount(0);
  await shown.getByRole("link", { name: "Probe am Freitag" }).click();
  await expect(reader).toHaveURL(/\/beitraege\/[\da-f-]+$/u);
  await expect(shown).toBeVisible();
  const address = reader.url();
  await reader.close();

  const outsider = await browser.newPage(phone);
  await invite(api, outsider, other);
  await signIn(outsider, other.email, "/beitraege");
  await expect(
    outsider.getByText("Zurzeit gibt es keine.", { exact: false }),
  ).toBeVisible();
  await outsider.goto(address);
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

test("plant einen Beitrag und meldet ihn den Mitgliedern", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { group, person, member } = fixtures(api);
  const music = await group("Musik Glocke E2E");
  const singer = await person("Lea", "Glocke");
  await member(music.id, singer.id, role(music));

  // Only people with an account are told.
  const reader = await browser.newPage();
  await invite(api, reader, singer);

  await page.goto(url() + "/beitraege");
  await page.getByRole("button", { name: "Beitrag schreiben" }).click();
  const dialog = page.getByRole("dialog").last();
  await choose(dialog.getByLabel("Gruppe"), "Musik Glocke E2E");
  await dialog.getByLabel("Titel").fill("Sommerkonzert");
  await dialog.getByRole("textbox", { name: "Text", exact: true }).click();
  await page.keyboard.type("Wir singen im Park.");
  await dialog.getByLabel("Später veröffentlichen").check();
  const nextYear = new Date().getFullYear() + 1;
  await dialog.getByLabel("Erscheint am").fill(`${nextYear}-07-01T18:00`);
  await dialog.getByRole("button", { name: "Veröffentlichung planen" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("SCHEDULED");
  const post = page.getByRole("article", { name: "Sommerkonzert" });
  await expect(post).toContainText("erscheint am");
  await post.getByRole("button", { name: "veröffentlichen" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("PUBLISHED");

  await signIn(reader, singer.email);
  const bell = (count: number) =>
    reader.getByRole("link", {
      name: `Benachrichtigungen, ${count} ungelesen`,
    });
  // A job tells the members shortly after the publication.
  await expect(async () => {
    await reader.reload();
    await expect(bell(1)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await bell(1).click();
  const entry = reader.getByRole("link", { name: /Sommerkonzert/u });
  await expect(entry).toContainText("Neu");
  await entry.click();
  await expect(
    reader.getByRole("article", { name: "Sommerkonzert" }),
  ).toContainText("Wir singen im Park.");
  await expect(bell(0)).toBeVisible();

  await reader.goto(url() + "/konto");
  const mail = reader.getByLabel("Beiträge deiner Gruppen: E-Mail");
  await expect(mail).toHaveValue("DAILY");
  await mail.selectOption("Montags, wenn es Neues gibt");
  await expect(reader.getByText("Gespeichert")).toBeVisible();
  await reader.reload();
  await expect(mail).toHaveValue("WEEKLY");
  await reader.close();
});
