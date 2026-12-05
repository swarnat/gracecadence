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
    },
  },
});
