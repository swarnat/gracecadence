import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

/**
 * REST integration tests. One environment serves the whole run (see
 * support/global-setup.ts); the files run one after another against it.
 */
export default defineConfig({
  test: {
    root: resolve(__dirname, ".."),
    include: ["test/**/*.test.ts"],
    globalSetup: [resolve(__dirname, "support/global-setup.ts")],
    fileParallelism: false,
    testTimeout: 120000,
    hookTimeout: 120000,
    allowOnly: !process.env.CI,
  },
});
