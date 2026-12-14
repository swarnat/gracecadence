import { expect, test, url } from "./fixtures";
import { get } from "./support/api";

test("meldet die API als erreichbar und bleibt als installierte App offline bedienbar", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/anmelden");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(page.getByText("System erreichbar")).toBeVisible();
  const manifest = await get<{ display: string; icons: { sizes: string }[] }>(
    page.request,
    "/manifest.webmanifest",
  );
  expect(manifest.display).toEqual("standalone");
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual([
    "192x192",
    "512x512",
  ]);
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.active),
      ),
    )
    .toBe(true);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Du bist offline" }),
  ).toBeVisible();
  await page.context().setOffline(false);
});
