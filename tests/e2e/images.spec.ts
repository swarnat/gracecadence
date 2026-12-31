import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, url } from "./fixtures";
import { fixtures, post } from "./support/api";
import { choose } from "./support/select";

const photo = {
  name: "Chorprobe.png",
  mimeType: "image/png",
  buffer: readFileSync(resolve("apps/web/public/icon-512.png")),
};
const broken = {
  name: "Notizen.png",
  mimeType: "image/png",
  buffer: Buffer.from("kein Bild"),
};

test("sortiert die Bilder einer Gruppe in Ordner und löscht sie", async ({
  adminPage: page,
  api,
}) => {
  const { group } = fixtures(api);
  const music = await group("Musik Bilder E2E");
  await page.goto(url() + "/beitraege");
  await page.getByRole("link", { name: "Bilder" }).click();
  await choose(page.getByLabel("Gruppe"), "Musik Bilder E2E");
  await expect(page).toHaveURL(new RegExp("gruppe=" + music.id));
  const library = page.getByRole("region", { name: "Bilder" });
  await expect(library).toContainText("Hier gibt es noch keine Bilder.");

  const dialog = page.getByRole("dialog").last();
  await library.getByRole("button", { name: "Neuer Ordner" }).click();
  await dialog.getByLabel("Name des Ordners").fill("Konzert");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const folder = library.getByRole("button", { name: "Konzert" });
  await expect(folder).toHaveAttribute("aria-pressed", "true");

  // One unusable file does not hold up the others.
  await library.locator("input[type=file]").setInputFiles([broken, photo]);
  await expect(library.getByRole("alert")).toContainText("Notizen.png");
  const tile = library.getByRole("button", { name: "Chorprobe" });
  const loaded = (image: HTMLImageElement) => image.naturalWidth;
  await expect.poll(() => tile.locator("img").evaluate(loaded)).toBe(512);
  await expect(folder).toContainText("(1)");

  await tile.click();
  await dialog.getByLabel("Name").fill("Chor im Mai");
  await dialog.getByLabel("Ordner").selectOption("Ohne Ordner");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(library).toContainText("Hier gibt es noch keine Bilder.");
  await library.getByRole("button", { name: "Ohne Ordner" }).click();
  await library.getByRole("button", { name: "Chor im Mai" }).click();
  await dialog.getByRole("button", { name: "Löschen" }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Löschen", exact: true })
    .click();
  await expect(library).toContainText("Hier gibt es noch keine Bilder.");

  // The address leads back to the same folder.
  await folder.click();
  await page.reload();
  await expect(folder).toHaveAttribute("aria-pressed", "true");
  await library.getByRole("button", { name: "Ordner umbenennen" }).click();
  await dialog.getByRole("button", { name: "Ordner löschen" }).click();
  await expect(folder).toHaveCount(0);
});

test("lädt alle Bilder in den Ordner, für den sie ausgewählt wurden", async ({
  adminPage: page,
  api,
}) => {
  const { group } = fixtures(api);
  const music = await group("Musik Bilderstapel E2E");
  await post(api, "/api/images/folders", {
    groupId: music.id,
    name: "Konzert",
  });
  await page.goto(`${url()}/bilder?gruppe=${music.id}`);
  const library = page.getByRole("region", { name: "Bilder" });
  await library.getByRole("button", { name: "Konzert" }).click();

  // The first upload waits until another folder is open.
  let release = () => {};
  const moved = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/images", async (route) => {
    await moved;
    await route.continue();
  });
  await library
    .locator("input[type=file]")
    .setInputFiles([photo, { ...photo, name: "Zweites.png" }]);
  await expect(library).toContainText("2 Bilder werden hochgeladen.");
  await library.getByRole("button", { name: "Ohne Ordner" }).click();
  release();
  await expect(library).toContainText("Bilder hochgeladen.");
  await expect(library).toContainText("Hier gibt es noch keine Bilder.");
  await expect(
    library.getByRole("button", { name: "Konzert (2)" }),
  ).toBeVisible();
});
