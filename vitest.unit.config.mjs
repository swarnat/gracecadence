import process from "node:process";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const source = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      // plugin-vue dedupes "vue" to the repository root, which has no copy.
      { find: /^vue$/, replacement: source("./apps/web/node_modules/vue") },
      // Component tests render in happy-dom, not in an SSR context.
      {
        find: /^quasar$/,
        replacement: source(
          "./apps/web/node_modules/quasar/dist/quasar.client.js",
        ),
      },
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
          statements: 20,
          branches: 20,
          functions: 22,
          lines: 19,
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
