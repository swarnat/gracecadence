import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/setup.ts",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: {
    browserName: "chromium",
    actionTimeout: 10000,
    timezoneId: "Europe/Berlin",
    trace: "retain-on-failure",
  },
});
