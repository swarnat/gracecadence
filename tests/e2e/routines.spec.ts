import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { choose } from "./support/select";

test("legt eine Routine mit Vorschau an und zeigt ihre Ausführung", async ({
  adminPage: page,
  api,
}) => {
  const { person, group, member } = fixtures(api);
  const choir = await group("Routinenchor");
  const [role] = choir.roles;
  const guest = await person("Rita", "Routinier");
  await member(choir.id, guest.id, role?.id ?? "", undefined, "PENDING");

  await page.goto(url() + "/verwaltung/routinen");
  await page.getByRole("button", { name: "Routine anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Willkommen im Chor");
  await choose(dialog.getByLabel("Gruppe", { exact: true }), "Routinenchor");
  await dialog.getByLabel("Aufgabe anlegen").check();
  await dialog.getByLabel("Aufgabe", { exact: true }).fill("Rita anrufen");
  await choose(dialog.getByLabel("Für wen?"), "Rita Routinier");
  await dialog.getByRole("button", { name: "Vorschau" }).click();
  await expect(dialog.getByRole("status")).toContainText("Rita anrufen");
  await expect(dialog.getByRole("status")).toContainText("Zuständig: Niemand");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();

  const routine = page.getByRole("article", { name: "Willkommen im Chor" });
  await expect(routine).toContainText("Ausstehend → Aktiv");
  await routine.getByRole("button", { name: "Letzte Ausführungen" }).click();
  await expect(routine).toContainText("Diese Routine lief noch nicht.");

  await member(choir.id, guest.id, role?.id ?? "");
  await expect(async () => {
    await page.reload();
    await routine.getByRole("button", { name: "Letzte Ausführungen" }).click();
    await expect(routine).toContainText("Rita Routinier · Ausgeführt", {
      timeout: 2000,
    });
  }).toPass();

  await routine.getByRole("button", { name: "Anhalten" }).click();
  await expect(routine).toContainText("Angehalten");
  await page.goto(url() + "/aufgaben");
  await page.getByLabel("Ansicht").selectOption("Alle Aufgaben");
  await expect(
    page.getByRole("article", { name: "Rita anrufen" }),
  ).toBeVisible();
});

test("verwirft eine Vorschau, wenn sich die Routine inzwischen ändert", async ({
  adminPage: page,
  api,
}) => {
  const { person, group, member } = fixtures(api);
  const choir = await group("Vorschauchor");
  const guest = await person("Vera", "Vorschau");
  await member(choir.id, guest.id, choir.roles[0]?.id ?? "");
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/routines/preview", async (route) => {
    await held;
    await route.continue();
  });

  await page.goto(url() + "/verwaltung/routinen");
  await page.getByRole("button", { name: "Routine anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Vorschau");
  await choose(dialog.getByLabel("Gruppe", { exact: true }), "Vorschauchor");
  await dialog.getByLabel("Aufgabe anlegen").check();
  const task = dialog.getByLabel("Aufgabe", { exact: true });
  await task.fill("Alte Aufgabe");
  await choose(dialog.getByLabel("Für wen?"), "Vera Vorschau");
  const request = page.waitForRequest("**/api/routines/preview");
  await dialog.getByRole("button", { name: "Vorschau" }).click();
  await request;
  await task.fill("Neue Aufgabe");
  answer();
  await dialog.getByRole("button", { name: "Vorschau" }).click();
  await expect(dialog.getByRole("status")).toContainText("Neue Aufgabe");
  await expect(dialog).not.toContainText("Alte Aufgabe");
});
