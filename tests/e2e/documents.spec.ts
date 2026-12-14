import { expect, test, url } from "./fixtures";
import {
  coverFixture,
  pdfFixture,
} from "../../apps/api/test/document-fixtures";

test("veröffentlicht PDF und Titelbild über feste Serienlinks", async ({
  adminPage: page,
  request,
}) => {
  await page.goto(url() + "/dokumente");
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
  const pdfLink =
    "/api/public/document-series/gemeindebrief/latest/ausgabe.pdf";
  const coverLink =
    "/api/public/document-series/gemeindebrief/latest/titelbild";
  await expect(
    current.getByRole("link", { name: "PDF herunterladen" }),
  ).toHaveAttribute("href", pdfLink);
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
  ).toHaveAttribute("href", pdfLink);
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
