import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { choose } from "./support/select";

test("erstellt Serienbriefe für die Leitungen einer Gruppe", async ({
  adminPage: page,
  api,
}) => {
  const { person, group, member } = fixtures(api);
  const choir = await group("Briefkreis");
  const [first, second] = choir.roles;
  const leader = await person("Lena", "Briefleitung");
  const singer = await person("Silas", "Briefsinger");
  await member(choir.id, leader.id, first?.id ?? "");
  await member(choir.id, singer.id, second?.id ?? "");

  await page.goto(url() + "/nachrichten");
  await page.getByLabel("Versand").selectOption("Brief als PDF");
  await choose(page.getByLabel("Gruppen", { exact: true }), "Briefkreis");
  await expect(page.getByLabel("Silas Briefsinger")).toBeVisible();
  await page.getByLabel("Rolle").selectOption(first?.name ?? "");
  await expect(page.getByLabel("Silas Briefsinger")).toBeHidden();
  await page.getByLabel("Lena Briefleitung").check();
  await page.getByLabel("Betreff", { exact: true }).fill("Einladung zum Fest");
  await page
    .getByLabel("Nachricht", { exact: true })
    .fill("Liebe {{Vorname}}, Telefon {{Telefon}}");
  await page.getByRole("button", { name: "Vorschau anzeigen" }).click();
  const preview = page.getByRole("group", { name: "Vorschau" });
  await expect(preview).toContainText("Liebe Lena");
  await expect(preview).toContainText("bleiben leer");
  await expect(preview).toContainText("Telefon");

  await page.getByRole("button", { name: "Briefe erstellen" }).click();
  const entry = page.getByRole("article", { name: "Einladung zum Fest" });
  const link = entry.getByRole("link", { name: "Briefe herunterladen" });
  await expect(link).toBeVisible({ timeout: 30_000 });
  const download = page.waitForEvent("download");
  await link.click();
  expect((await download).suggestedFilename()).toBe("serienbriefe.pdf");
  await entry.getByRole("button", { name: "Empfänger und Text" }).click();
  await expect(entry).toContainText("Lena Briefleitung");
  await expect(entry).toContainText("Liebe {{Vorname}}");
});
