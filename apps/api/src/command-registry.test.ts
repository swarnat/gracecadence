import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import { UseCaseError } from "@gemeinde/foundation";
import { createCommandRegistry, registerCommand } from "./command-registry";

const rename = z.object({
  name: z.literal("example.rename.v1"),
  title: z.string().trim().min(1),
});
const archive = z.object({ name: z.literal("example.archive.v1") });
type Context = { simulation: boolean };

function setup() {
  const change = vi.fn(
    (_context: Context, command: z.output<typeof rename>) => command.title,
  );
  const registry = createCommandRegistry(
    {
      "example.rename.v1": registerCommand(rename, ["event.edit"], change),
      "example.archive.v1": registerCommand(archive, ["event.edit"], () => 1),
    },
    (context: Context) => {
      if (context.simulation) throw new UseCaseError("forbidden", "Simulation");
    },
  );
  return { registry, change };
}

describe("Command-Registrierung", () => {
  it("verwendet das registrierte Schema und ermittelt das Ergebnis aus dem Befehlsnamen", async () => {
    const { registry, change } = setup();
    const context = { simulation: false };
    const result = registry.execute(context, {
      name: "example.rename.v1",
      title: " Test ",
    });
    expectTypeOf(result).toEqualTypeOf<Promise<string>>();
    await expect(result).resolves.toBe("Test");
    expect(change).toHaveBeenCalledWith(context, {
      name: "example.rename.v1",
      title: "Test",
    });
    expect(registry.describe()).toContainEqual({
      name: "example.rename.v1",
      permissions: ["event.edit"],
    });
  });

  it("weist unbekannte Namen, ungültige Eingaben und simulierte Schreibzugriffe ab", async () => {
    const { registry, change } = setup();
    const context = { simulation: false };
    expect(() =>
      registry.execute(context, { name: "constructor" } as never),
    ).toThrow("Unbekannter Command");
    await expect(
      registry.execute(context, { name: "example.rename.v1", title: " " }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(() =>
      registry.execute(
        { simulation: true },
        { name: "example.rename.v1", title: "Test" },
      ),
    ).toThrow("Simulation");
    expect(change).not.toHaveBeenCalled();
  });
});
