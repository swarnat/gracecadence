import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { versionChanges } from "./version-changes";

const version = (...lines: string[]) => ({
  title: "Anleitung",
  text: paragraphs(...lines),
});

describe("versionChanges", () => {
  it("marks added and removed words and keeps the lines", () => {
    const changes = versionChanges({
      ...version("Tür öffnen", "Licht aus"),
      previous: version("Tür schließen", "Licht aus"),
    });
    expect(changes).toEqual([
      { value: "Anleitung\nTür " },
      { value: "schließen", kind: "del" },
      { value: "öffnen", kind: "ins" },
      { value: "\nLicht aus" },
    ]);
  });

  it("knows nothing before the oldest version", () => {
    expect(
      versionChanges({ ...version("Tür"), previous: null }),
    ).toBeUndefined();
  });
});
