import { expect, test, url } from "./fixtures";
import { post } from "./support/api";

test("zeigt Kennzahlen mit Zählregel, Verlauf und Export", async ({
  adminPage: page,
  api,
}) => {
  for (const name of ["Auswertung Nord", "Auswertung Süd"])
    await post(api, "/api/admin/directory/campuses", { name });

  await page.goto(url() + "/auswertungen");
  const services = page.getByRole("region", { name: "Dienste", exact: true });
  const table = services.getByRole("table", { name: "Dienste" });
  await expect(
    table.getByRole("columnheader", { name: "Auswertung Nord" }),
  ).toBeVisible();
  const open = table.getByRole("row", { name: /^Offene Dienste/u });
  await expect(open).toContainText("Alle übrigen Positionen");
  await expect(
    page.getByRole("region", { name: "Personen" }).getByRole("row"),
  ).toHaveCount(2);

  await page
    .getByRole("combobox", { name: "Standort" })
    .selectOption({ label: "Auswertung Süd" });
  await expect(
    table.getByRole("columnheader", { name: "Auswertung Nord" }),
  ).toHaveCount(0);

  const from = page.getByRole("combobox", { name: "Von" });
  const index = await from.evaluate(
    (select) => (select as HTMLSelectElement).selectedIndex,
  );
  await from.selectOption({ index: index + 2 });
  await expect(
    services.getByRole("table", { name: "Verlauf" }).getByRole("row"),
  ).toHaveCount(4);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV exportieren" }).click();
  expect((await download).suggestedFilename()).toBe("auswertung.csv");

  await page.setViewportSize({ width: 375, height: 740 });
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
});
