import { describe, expect, it } from "vitest";
import { maySimulate } from "./simulation.js";

const right = (
  permission: string,
  level: number,
  kind: "GLOBAL" | "GROUP" | "CAMPUS" | "EVENT_GROUP" = "GLOBAL",
  id?: string,
) => ({ permission, level, scope: { kind, id } }) as never;

describe("Simulation", () => {
  it("erlaubt Personen mit gleichen oder geringeren Rechten", () => {
    expect(
      maySimulate(
        [right("person.read", 5), right("group.read", 1, "GROUP", "a")],
        [right("person.read", 3), right("group.read", 1, "GROUP", "a")],
      ),
    ).toBe(true);
    expect(maySimulate([right("person.read", 5)], [])).toBe(true);
  });

  it("lehnt höhere Stufen, fremde Rechte und breitere Geltung ab", () => {
    expect(
      maySimulate([right("person.read", 3)], [right("person.read", 5)]),
    ).toBe(false);
    expect(
      maySimulate([right("person.read", 5)], [right("audit.read", 1)]),
    ).toBe(false);
    expect(
      maySimulate(
        [right("group.read", 1, "GROUP", "a")],
        [right("group.read", 1, "GROUP", "b")],
      ),
    ).toBe(false);
    expect(
      maySimulate(
        [right("group.read", 1, "GROUP", "a")],
        [right("group.read", 1)],
      ),
    ).toBe(false);
  });
});
