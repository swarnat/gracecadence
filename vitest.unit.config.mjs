import process from "node:process";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const source = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      {
        find: "@gemeinde/foundation",
        replacement: source("./packages/foundation/src/index.ts"),
      },
      {
        find: "@gemeinde/shared",
        replacement: source("./packages/shared/src/index.ts"),
      },
      {
        find: /^@gemeinde\/contracts\/([^/]+)$/,
        replacement: source("./packages/contracts/src/$1.ts"),
      },
      {
        find: /^@gemeinde\/backend\/([^/]+)$/,
        replacement: source("./packages/backend/src/modules/$1/public.ts"),
      },
    ],
  },
  test: {
    include: ["{apps,packages}/*/src/**/*.test.ts"],
    maxWorkers: 4,
    allowOnly: !process.env.CI,
    coverage: {
      provider: "v8",
      include: [
        "apps/*/src/**/*.{ts,vue}",
        "apps/web/public/**/*.js",
        "packages/*/src/**/*.ts",
      ],
      exclude: ["**/*.test.ts", "**/*.d.ts", "**/api.generated.ts"],
      reporter: ["text", "html", "json", "json-summary", "lcovonly"],
      reportsDirectory: "coverage/unit",
      // Ratchet: raise these values when coverage improves. Never lower a
      // value to make a change pass. Values are fixed because partial runs
      // would corrupt an automatic update.
      thresholds: {
        statements: 11,
        branches: 8,
        functions: 6,
        lines: 11,
        "apps/web/src/**": {
          statements: 1,
          branches: 0,
          functions: 1,
          lines: 1,
        },
        "packages/backend/src/**": {
          statements: 25,
          branches: 26,
          functions: 28,
          lines: 25,
        },
        "packages/foundation/src/**": {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
      },
    },
  },
});
