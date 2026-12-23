import { readFile } from "node:fs/promises";
import { coverFixture } from "../../apps/api/test/document-fixtures";
import { addDays, berlinDay, formatDay } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";

const image = (name: string, size: 192 | 512) => ({
  name,
  mimeType: "image/png",
  buffer: coverFixture(size),
});

test("lädt Abkündigungen hoch und erzeugt aus der Auswahl ein Video", async ({
  adminPage: page,
}) => {
  const today = berlinDay();
  await page.goto(url() + "/abkuendigungen");
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "Abkündigungen" }),
  ).toBeVisible();
  const generate = page.getByRole("button", {
    name: "Abkündigungsvideo generieren",
  });
  await expect(generate).toBeDisabled();

  async function upload(
    deleteOn: string,
    ...files: ReturnType<typeof image>[]
  ) {
    await page.getByLabel("Bilder (JPG oder PNG").setInputFiles(files);
    await page.getByLabel("Löschdatum", { exact: true }).fill(deleteOn);
    await page.getByRole("button", { name: "Bilder hochladen" }).click();
    await expect(page.getByText("Bilder hochgeladen.")).toBeVisible();
  }
  const later = addDays(today, 3);
  await upload(later, image("basar.png", 192), image("chor.png", 512));
  await upload(today, image("heute.png", 192));

  const row = (name: string) =>
    page.getByRole("listitem").filter({ hasText: name });
  await expect(row("basar.png")).toContainText(formatDay(later));
  await expect(row("basar.png").getByRole("checkbox")).toBeChecked();
  await expect(row("chor.png").getByRole("checkbox")).toBeChecked();
  await expect(row("heute.png").getByRole("checkbox")).not.toBeChecked();

  await row("chor.png").getByRole("checkbox").uncheck();
  await expect(page.getByText("1 ausgewählt")).toBeVisible();
  await expect(page.getByLabel("Sekunden pro Slide")).toHaveValue("10");
  await page.getByLabel("Sekunden pro Slide").fill("2");
  const requested = page.waitForRequest("**/api/announcements/video");
  const downloaded = page.waitForEvent("download");
  await generate.click();
  const body = (await requested).postDataJSON() as {
    announcementIds: string[];
    secondsPerSlide: number;
  };
  expect(body.announcementIds).toHaveLength(1);
  expect(body.secondsPerSlide).toBe(2);
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe(`abkuendigungen-${today}.mp4`);
  const video = await readFile(await download.path());
  expect(video.subarray(4, 8).toString("latin1")).toBe("ftyp");

  for (const name of ["basar.png", "chor.png", "heute.png"]) {
    await page.getByRole("button", { name: name + " löschen" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Löschen", exact: true })
      .click();
    await expect(row(name)).toHaveCount(0);
  }
  await expect(
    page.getByText("Noch keine Abkündigungen hochgeladen."),
  ).toBeVisible();
});
