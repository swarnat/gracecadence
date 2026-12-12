import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import { assertWritable } from "@gemeinde/foundation";
import { createRegistry, operation } from "./command-registry";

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
  const registry = createRegistry(
    [
      operation(rename, change),
      operation(archive, (context: Context) => Number(!context.simulation)),
    ],
    { authorize: assertWritable, unknownMessage: "Unbekannter Command." },
  );
  return { registry, change };
}

describe("Command-Registrierung", () => {
  it("übergibt dem Use Case den geparsten Command unverändert", async () => {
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
    expect(registry.names()).toEqual([
      "example.rename.v1",
      "example.archive.v1",
    ]);
  });

  it("weist unbekannte Namen, ungültige Eingaben und simulierte Schreibzugriffe ab", async () => {
    const { registry, change } = setup();
    const context = { simulation: false };
    expect(() =>
      registry.execute(context, { name: "constructor" } as never),
    ).toThrow("Unbekannter Command");
    await expect(
      registry.execute(context, { name: "example.rename.v1", title: " " }),
    ).rejects.toMatchObject({ code: "invalid", details: [{ path: "title" }] });
    expect(() =>
      registry.execute(
        { simulation: true },
        { name: "example.rename.v1", title: "Test" },
      ),
    ).toThrow("schreibgeschützt");
    expect(change).not.toHaveBeenCalled();
  });

  it("lehnt einen doppelt registrierten Namen beim Start ab", () => {
    expect(() =>
      createRegistry(
        [operation(archive, () => 1), operation(archive, () => 2)],
        { unknownMessage: "Unbekannter Command." },
      ),
    ).toThrow("example.archive.v1 ist mehrfach registriert.");
  });
});
