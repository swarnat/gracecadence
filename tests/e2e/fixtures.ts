import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { ADMIN, PASSWORD } from "../../apps/api/test/environment";
import { requireFixture } from "../fixture";

/** Base URL of the app that tests/e2e/setup.ts started. */
export const url = () => requireFixture(process.env.GEMEINDE_E2E_URL);
/** Mailpit API of the same environment. */
export const mail = () => requireFixture(process.env.GEMEINDE_E2E_MAIL);

type StorageState = Awaited<ReturnType<APIRequestContext["storageState"]>>;

/**
 * `adminPage` is the default page, signed in as the seeded administrator.
 * `api` is a REST client with the same session. The worker signs in once
 * through the API and reuses the session cookie for every test.
 */
export const test = base.extend<
  { adminPage: Page; api: APIRequestContext },
  { adminState: StorageState }
>({
  adminState: [
    async ({ playwright }, use) => {
      const api = await playwright.request.newContext();
      try {
        const response = await api.post(url() + "/api/auth/login", {
          data: { email: ADMIN, password: PASSWORD },
        });
        await expect(response).toBeOK();
        await use(await api.storageState());
      } finally {
        await api.dispose();
      }
    },
    { scope: "worker" },
  ],
  adminPage: async ({ page, adminState }, use) => {
    await page.context().addCookies(adminState.cookies);
    await use(page);
  },
  api: async ({ playwright, adminState }, use) => {
    const api = await playwright.request.newContext({
      storageState: adminState,
    });
    await use(api);
    await api.dispose();
  },
});

export { expect };

/** Signs in through the login form and waits for the requested page. */
export async function signIn(page: Page, email: string, path = "/kalender") {
  await page.goto(url() + path);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page).toHaveURL(url() + path);
}
