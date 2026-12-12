import { describe, expect, it } from "vitest";
import { i18n } from "./i18n";
import { displayValue, fieldKinds } from "./event-fields";

describe("event fields", () => {
  it("lists every field kind with a label in editor order", () => {
    expect(fieldKinds).toEqual([
      "TEXT",
      "NOTE",
      "NUMBER",
      "DATE",
      "YES_NO",
      "CHOICE",
    ]);
    expect(
      fieldKinds.map((kind) => i18n.global.t("events.kinds." + kind)),
    ).toEqual([
      "Kurzer Text",
      "Langer Text",
      "Zahl",
      "Datum",
      "Ja / Nein",
      "Auswahlliste",
    ]);
  });

  it("shows values in German", () => {
    expect(displayValue("YES_NO", true)).toBe("Ja");
    expect(displayValue("YES_NO", false)).toBe("Nein");
    expect(displayValue("NUMBER", 1234.5)).toBe("1.234,5");
    expect(displayValue("DATE", "2027-02-14")).toBe("14.02.2027");
    expect(displayValue("TEXT", undefined)).toBe("–");
  });
});
