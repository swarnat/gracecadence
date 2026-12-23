import { it, expect, vi } from "vitest";
import { executePlugin } from "./plugin.js";
it("rejects simulated and unauthorized plugin writes before persistence", async () => {
  const command = {
    name: "plugins.execute.v1",
    plugin: "demo",
    action: "save",
    input: {},
  } as const;
  const write = vi.fn(() => Promise.resolve({ saved: true }));
  const port = { permission: () => "settings.manage" as const, write };
  for (const actor of [
    { simulation: true, allows: () => true },
    { simulation: false, allows: () => false },
  ])
    await expect(executePlugin(actor, command, port)).rejects.toMatchObject({
      code: "forbidden",
    });
  expect(write).not.toHaveBeenCalled();
  await executePlugin({ simulation: false, allows: () => true }, command, port);
  expect(write).toHaveBeenCalledOnce();
});
