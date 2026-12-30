import { describe, expect, it } from "vitest";
import { apiTest } from "./support/api";

const { env, login, person, invite } = apiTest();
const hour = 3_600_000;

describe("Dauer einer Sitzung", () => {
  it("endet nach drei Tagen ohne Nutzung und zählt offene Seiten nicht", async () => {
    const email = "sitzung@example.test";
    const { id: personId } = await person("Sitzung", email);
    await invite(personId, email);
    const session = await login(email);
    const owned = { account: { personId } };
    const lastUse = (hoursAgo: number) =>
      env.db.session.updateMany({
        where: owned,
        data: { lastUsedAt: new Date(Date.now() - hoursAgo * hour) },
      });
    const age = async () => {
      const { lastUsedAt } = await env.db.session.findFirstOrThrow({
        where: owned,
      });
      return Math.round((Date.now() - +lastUsedAt) / hour);
    };
    const open = async (path: string, headers = {}) => {
      const response = await session.call(path, "GET", undefined, headers);
      // The stream stays open until somebody closes it.
      await response.body?.cancel();
      return response.status;
    };
    const changes = () =>
      env.db.auditLog.count({ where: { model: "Session" } });

    await lastUse(71);
    const before = await changes();
    expect(await open("/api/my-services", { "x-background": "1" })).toBe(200);
    expect(
      await open("/api/my-services/updates", { accept: "text/event-stream" }),
    ).toBe(200);
    expect(await age()).toBe(71);
    expect(await open("/api/my-services")).toBe(200);
    expect(await age()).toBe(0);
    // Using the application changes nothing anybody would have to follow.
    expect(await changes()).toBe(before);

    await lastUse(73);
    expect(await open("/api/my-services")).toBe(401);
  });
});
