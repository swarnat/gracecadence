import { expect, it } from "vitest";
import { configure } from "./features";
import { resolvePlugins, type Plugin } from "./plugin-api";
it("defaults to all features and closes dependent features", () => {
  expect(configure().modules.agenda).toBe(true);
  expect(configure().modules.announcements).toBe(true);
  expect(configure('{"modules":{"songs":false}}').modules.agenda).toBe(false);
  for (const value of [
    '{"modules":{"access":false}}',
    '{"modules":{"songs":false,"agenda":true}}',
    '{"plugins":["unknown"]}',
    "null",
    "",
  ])
    expect(() => configure(value)).toThrow();
});
const sample: Plugin = {
  id: "base",
  api: 1,
  version: "1.0.0",
  requires: {},
  modules: [],
  operations: [],
  history: [{ fields: { count: "integer" }, upgrade: () => ({ count: 0 }) }],
};
it("validates the full graph before lifecycle and sorts dependencies", () => {
  const child = { ...sample, id: "addon", requires: { base: "1.0.0" } };
  const modules = configure().modules;
  const resolve = (plugins: Plugin[]) =>
    resolvePlugins(
      plugins,
      plugins.map((p) => p.id),
      modules,
    );
  expect(resolve([child, sample]).map((p) => p.id)).toEqual(["base", "addon"]);
  for (const plugins of [
    [sample, sample],
    [child],
    [{ ...sample, api: 2 }],
    [{ ...sample, version: "01.0.0" }],
    [child, { ...sample, version: "1.0.1" }],
    [child, { ...sample, requires: { addon: "1.0.0" } }],
    [{ ...sample, history: [] }],
  ])
    expect(() => resolve(plugins as Plugin[])).toThrow();
});

it("rejects operation collisions, disabled dependencies and invalid manifests", () => {
  const modules = configure('{"modules":{"documents":false}}').modules;
  const action = {
    name: "set",
    input: {},
    permission: "settings.manage",
    run: () => ({ count: 0 }),
  } as const;
  for (const candidate of [
    { ...sample, operations: [action, action] },
    { ...sample, modules: ["documents"] },
    { ...sample, id: "songs" },
    { ...sample, id: "../bad" },
    { ...sample, unknown: true },
    { ...sample, operations: [{ ...action, permission: "unknown" }] },
    { ...sample, history: [{ fields: { count: "integer" }, upgrade: false }] },
  ])
    expect(() =>
      resolvePlugins([candidate as Plugin], [candidate.id], modules),
    ).toThrow();
  expect(() =>
    resolvePlugins([sample], [sample.id, sample.id], modules),
  ).toThrow();
});
