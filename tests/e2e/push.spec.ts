import { expect, signIn, test, url } from "./fixtures";
import { fixtures, invite } from "./support/api";

/** Browsers under test reach no push service, so the subscription is a stub. */
function stubSubscription() {
  const endpoint = "https://fcm.googleapis.com/fcm/send/e2e";
  const flag = "e2e-subscribed";
  const subscription = {
    endpoint,
    toJSON: () => ({
      endpoint,
      keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
    }),
    unsubscribe() {
      localStorage.removeItem(flag);
      return Promise.resolve(true);
    },
  };
  Object.assign(PushManager.prototype, {
    getSubscription: () =>
      Promise.resolve(localStorage.getItem(flag) ? subscription : null),
    subscribe() {
      localStorage.setItem(flag, "1");
      return Promise.resolve(subscription);
    },
  });
}

test("schaltet Hinweise auf einem Gerät ein und wieder aus", async ({
  api,
  browser,
}) => {
  const reader = await fixtures(api).person("Hanna", "Hinweis");
  const context = await browser.newContext();
  await context.grantPermissions(["notifications"], { origin: url() });
  await context.addInitScript(stubSubscription);
  const page = await context.newPage();
  await invite(api, page, reader);
  await signIn(page, reader.email, "/konto");

  const settings = page.getByRole("region", { name: "Benachrichtigungen" });
  await settings.getByRole("button", { name: "Hinweise einschalten" }).click();
  await expect(settings).toContainText("auf diesem Gerät eingeschaltet");
  await settings
    .getByLabel("Beiträge deiner Gruppen: Hinweis auf meinen Geräten")
    .uncheck();
  await expect(settings).toContainText("Gespeichert");

  await page.reload();
  await expect(
    settings.getByLabel("Beiträge deiner Gruppen: Hinweis auf meinen Geräten"),
  ).not.toBeChecked();
  await settings.getByRole("button", { name: "Hinweise ausschalten" }).click();
  await expect(
    settings.getByRole("button", { name: "Hinweise einschalten" }),
  ).toBeVisible();
  await context.close();
});

test("meldet, wenn Hinweise noch nicht bereitstehen", async ({
  api,
  browser,
}) => {
  const reader = await fixtures(api).person("Hanna", "Ohnehinweis");
  // Like a development server, which installs no service worker.
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await invite(api, page, reader);
  await signIn(page, reader.email, "/konto");
  const settings = page.getByRole("region", { name: "Benachrichtigungen" });
  await settings.getByRole("button", { name: "Hinweise einschalten" }).click();
  await expect(settings).toContainText("hier noch nicht bereit");
  await context.close();
});
