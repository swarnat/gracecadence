import { expect, test, url } from "./fixtures";

test("führt ohne vorgeschriebenen zweiten Faktor nur zum Konto", async ({
  adminPage: page,
}) => {
  let missing = true;
  // The shared test installation does not enforce it.
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const actor = (await response.json()) as object;
    await route.fulfill({
      response,
      json: { ...actor, secondFactorMissing: missing },
    });
  });
  await page.goto(url() + "/personen");
  await expect(page).toHaveURL(url() + "/konto");
  await expect(
    page.getByText("Dafür ist ein zweiter Faktor Pflicht.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Zweiten Faktor einrichten" }),
  ).toBeVisible();
  const people = page.getByRole("link", { name: "Personen" });
  await expect(people).toHaveCount(0);

  missing = false;
  await page.goto(url() + "/personen");
  await expect(page).toHaveURL(url() + "/personen");
  await expect(people).toBeVisible();
});
