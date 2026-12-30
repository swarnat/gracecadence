import { expect, test, url } from "./fixtures";
import { fixtures } from "./support/api";
import { choose } from "./support/select";

test("blendet eigene Daten nur während einer Simulation aus", async ({
  adminPage: page,
  api,
}) => {
  const { person } = fixtures(api);
  await person("Simone", "Schauspiel");
  // The administrator belongs to no team, so there is nothing to prefer yet.
  await page.route("**/api/my-services/preferences", (route) =>
    route.fulfill({
      json: [
        {
          serviceId: crypto.randomUUID(),
          serviceName: "Begrüßung",
          preference: null,
          monthlyLimit: null,
        },
      ],
    }),
  );
  const services = page.getByRole("link", { name: "Meine Dienste" });
  const account = page.getByRole("link", { name: "Mein Konto" });
  const bar = page.getByText("Eigene Daten der Person bleiben verborgen.");
  const heading = (name: string) =>
    page.getByRole("heading", { name, exact: false });
  const panels = [heading("Abwesenheiten"), heading("Dienstpräferenzen")];
  const secondFactor = heading("Zwei-Faktor-Anmeldung");
  const expectOwnData = async () => {
    await services.click();
    for (const panel of panels) await expect(panel).toBeVisible();
    await account.click();
    await expect(secondFactor).toBeVisible();
  };

  await page.goto(url() + "/meine-dienste");
  await expectOwnData();

  await page.goto(url() + "/rechte");
  const start = page.locator("form").filter({
    has: page.getByRole("heading", { name: "Person simulieren" }),
  });
  await choose(
    start.getByRole("combobox", { name: "Person" }),
    "Simone Schauspiel",
  );
  await start.getByRole("button", { name: "Simulation starten" }).click();
  await expect(bar).toContainText("Simone Schauspiel");
  await services.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Meine Dienste",
  );
  await expect(
    page.getByRole("button", { name: "Aktualisieren" }),
  ).toBeEnabled();
  for (const panel of panels) await expect(panel).toHaveCount(0);
  await account.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Mein Konto",
  );
  await expect(secondFactor).toHaveCount(0);

  await page.getByRole("button", { name: "Simulation beenden" }).click();
  await expect(bar).toHaveCount(0);
  await expectOwnData();
});
