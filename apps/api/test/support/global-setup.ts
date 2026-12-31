import type { TestProject } from "vitest/node";
import { startEnvironment } from "../environment";
import "./environment";

/**
 * Starts PostgreSQL, Mailpit and the API once per integration run. Every test
 * file connects to it through sharedEnvironment(). Test data must therefore
 * not depend on other files: use unique names, e-mail addresses and scopes.
 */
export default async function setup(project: TestProject) {
  const { stop, url, mailUrl, databaseUrl, filesDirectory, controlUrl } =
    await startEnvironment();
  // Only plain values reach the workers.
  project.provide("environment", {
    url,
    mailUrl,
    databaseUrl,
    filesDirectory,
    controlUrl,
  });
  return stop;
}
