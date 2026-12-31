import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { apiTest } from "./support/api";

const { env, office } = apiTest();
const exec = promisify(execFile);

it("ergänzt nach einem Update nur fehlende Rollenbündel", async () => {
  const bundle = (name: string) =>
    env.db.bundle.findUnique({ where: { name } });
  const member = await env.db.bundle.findUniqueOrThrow({
    where: { name: "Mitglied" },
  });
  const entries = [{ permission: "calendar.read" }];
  const change = (wanted: unknown) =>
    office.json(`/api/access/bundles/${member.id}`, "PATCH", {
      name: member.name,
      entries: wanted,
    });
  await change(entries);
  // Other test files share the database and may have granted the bundle.
  await env.db.bundle.update({
    where: { name: "Gruppenleitung" },
    data: { name: "Frühere Gruppenleitung" },
  });
  const accounts = await env.db.userAccount.count();

  // The first account got another address, and its password left the settings.
  const { stdout } = await exec(process.execPath, ["dist/seed.js"], {
    cwd: resolve(__dirname, ".."),
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: env.databaseUrl,
      ADMIN_EMAIL: "frueher@example.test",
    },
  });
  expect(stdout).toContain("Es gibt bereits Konten.");
  expect(await bundle("Gruppenleitung")).not.toBeNull();
  expect((await bundle("Mitglied"))?.entries).toEqual(entries);
  expect(await env.db.userAccount.count()).toBe(accounts);
  await change(member.entries);
});
