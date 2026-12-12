import { defineConfig } from "@playwright/test";

const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/setup.ts",
  workers: 1,
  timeout: 60000,
  forbidOnly: ci,
  retries: 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  expect: { timeout: 10000 },
  use: {
    browserName: "chromium",
    actionTimeout: 10000,
    timezoneId: "Europe/Berlin",
    trace: "retain-on-failure",
  },
});
