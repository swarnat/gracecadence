import { describe, expect, it } from "vitest";
import { i18n } from "./i18n";
import {
  blankField,
  defaultValues,
  displayValue,
  fieldDefinition,
  fieldDraft,
  fieldKinds,
} from "./event-fields";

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

  it("keeps the default value of a field through the editor", () => {
    const food = {
      ...fieldDefinition(blankField()),
      kind: "CHOICE" as const,
      options: ["normal", "vegan"],
      defaultValue: "vegan",
    };
    expect(fieldDefinition(fieldDraft(food))).toEqual(food);
    const cleared = { ...fieldDraft(food), defaults: { [food.id]: "" } };
    expect(fieldDefinition(cleared)).not.toHaveProperty("defaultValue");
  });

  it("fills in new forms, also with no, but no hidden field", () => {
    const field = (id: string, change: object) => ({
      ...fieldDefinition(blankField()),
      ...change,
      id,
    });
    expect(
      defaultValues([
        field("a", { kind: "YES_NO", defaultValue: false }),
        field("b", {}),
        field("c", { defaultValue: "x", archived: true }),
      ]),
    ).toEqual({ a: false });
  });

  it("shows values in German", () => {
    expect(displayValue("YES_NO", true)).toBe("Ja");
    expect(displayValue("YES_NO", false)).toBe("Nein");
    expect(displayValue("NUMBER", 1234.5)).toBe("1.234,5");
    expect(displayValue("DATE", "2027-02-14")).toBe("14.02.2027");
    expect(displayValue("TEXT", undefined)).toBe("–");
  });
});
