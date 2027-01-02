import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addEmbedOrigin,
  listEmbedOrigins,
  removeEmbedOrigin,
  type EmbedOriginStore,
} from "./embedding.js";

const office = { simulation: false, canManageSettings: true };
const member = { simulation: false, canManageSettings: false };
function memory() {
  const origins: string[] = [];
  const store: EmbedOriginStore = {
    allow: (origin) => {
      origins.push(origin);
      return Promise.resolve({ id: randomUUID(), origin });
    },
    remove: () => Promise.resolve(false),
  };
  const port = {
    inTransaction: <T>(work: (store: EmbedOriginStore) => Promise<T>) =>
      work(store),
  };
  const add = (website: string, actor = office) =>
    addEmbedOrigin(
      { name: "embed-origins.add.v1", input: { website } },
      actor,
      port,
    );
  return { origins, port, add };
}

describe("allowed websites", () => {
  it("keeps only the origin of a complete address", async () => {
    const { add, origins } = memory();
    await add("https://www.Gemeinde.example/termine?x=1");
    expect(origins).toEqual(["https://www.gemeinde.example"]);
  });

  it.each([
    "http://gemeinde.example",
    "gemeinde.example",
    "https://*.gemeinde.example",
    "https://*",
    "https://gemeinde.example; script-src *",
    "https://localhost",
    "javascript:alert(1)",
  ])("refuses %s", async (website) => {
    const { add, origins } = memory();
    await expect(add(website)).rejects.toMatchObject({ code: "invalid" });
    expect(origins).toEqual([]);
  });

  it("needs the right for the settings", async () => {
    const { add, port, origins } = memory();
    const forbidden = { code: "forbidden" };
    await expect(add("https://gemeinde.example", member)).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      listEmbedOrigins({ name: "embed-origins.list.v1" }, member, () =>
        Promise.resolve([]),
      ),
    ).rejects.toMatchObject(forbidden);
    const remove = (actor: typeof office) =>
      removeEmbedOrigin(
        { name: "embed-origins.remove.v1", embedOriginId: randomUUID() },
        actor,
        port,
      );
    await expect(remove(member)).rejects.toMatchObject(forbidden);
    await expect(remove(office)).rejects.toMatchObject({ code: "not_found" });
    expect(origins).toEqual([]);
  });
});
