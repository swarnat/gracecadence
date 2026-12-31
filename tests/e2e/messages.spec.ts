import { expect, test, url } from "./fixtures";
import { fixtures, role } from "./support/api";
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
  const form = page.getByRole("region", { name: "Nachricht schreiben" });
  await form.getByLabel("Versand").selectOption("Brief als PDF");
  await choose(form.getByLabel("Gruppen", { exact: true }), "Briefkreis");
  await expect(form.getByLabel("Silas Briefsinger")).toBeVisible();
  await form.getByLabel("Rolle").selectOption(first?.name ?? "");
  await expect(form.getByLabel("Silas Briefsinger")).toBeHidden();
  await form.getByLabel("Lena Briefleitung").check();
  await form.getByLabel("Betreff", { exact: true }).fill("Einladung zum Fest");
  await form
    .getByLabel("Nachricht", { exact: true })
    .fill("Liebe {{Vorname}}, Telefon {{Telefon}}");
  await form.getByRole("button", { name: "Vorschau anzeigen" }).click();
  const preview = form.getByRole("group", { name: "Vorschau" });
  await expect(preview).toContainText("Liebe Lena");
  await expect(preview).toContainText("bleiben leer");
  await expect(preview).toContainText("Telefon");

  await form.getByRole("button", { name: "Briefe erstellen" }).click();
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

test("zeigt ohne Neuladen, dass eine Rundmail zugestellt ist", async ({
  adminPage: page,
  api,
}) => {
  const { person, group, member } = fixtures(api);
  const choir = await group("Mailkreis");
  const reader = await person("Mara", "Mailkreis");
  await member(choir.id, reader.id, role(choir));

  await page.goto(url() + "/nachrichten");
  const form = page.getByRole("region", { name: "Nachricht schreiben" });
  await choose(form.getByLabel("Gruppen", { exact: true }), "Mailkreis");
  await form.getByLabel("Mara Mailkreis").check();
  await form.getByLabel("Betreff", { exact: true }).fill("Probe am Montag");
  await form.getByLabel("Nachricht", { exact: true }).fill("Bis dann!");
  await form.getByRole("button", { name: "E-Mail einplanen" }).click();
  const entry = page.getByRole("article", { name: "Probe am Montag" });
  await expect(entry).toContainText("1 zugestellt", { timeout: 30_000 });
});
