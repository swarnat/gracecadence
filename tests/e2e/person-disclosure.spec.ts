import { readFile } from "node:fs/promises";
import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";

test("zeigt und speichert alle Daten einer Person als Auskunft", async ({
  adminPage: page,
  api,
}) => {
  const { person } = fixtures(api);
  const { id } = await person("Frieda", "Auskunft", {
    birthDate: "1980-05-04",
    officeNote: "Bitte nur vormittags anrufen",
  });
  await page.goto(url() + "/personen/" + id);
  await page.getByRole("link", { name: "Datenauskunft" }).click();
  await expect(page.getByText("alles, was die Anwendung über")).toContainText(
    "Frieda Auskunft",
  );
  await page.getByRole("button", { name: "Auskunft erstellen" }).click();

  const section = (name: string) =>
    page
      .getByRole("region")
      .or(page.locator("section"))
      .filter({
        has: page.getByRole("heading", { name, exact: true }),
      });
  await expect(section("Stammdaten")).toContainText("04.05.1980");
  await expect(section("Stammdaten")).toContainText("nur vormittags");
  await expect(section("Frühere Änderungen an den Stammdaten")).toContainText(
    "04.05.1980",
  );
  await expect(section("Dazu ist nichts gespeichert")).toContainText(
    "Dienste, Diensttausch",
  );

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Als Datei speichern" }).click();
  const file = await (await saving).path();
  expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
    person: { id },
    data: { profiles: [{ birthDate: "1980-05-04" }] },
  });

  await page.getByRole("link", { name: "Frieda Auskunft" }).click();
  await page.getByRole("button", { name: "Anzeigen", exact: true }).click();
  await expect(page.getByText("DISCLOSE")).toBeVisible();
});
