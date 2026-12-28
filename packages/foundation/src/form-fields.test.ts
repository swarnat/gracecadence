import { describe, expect, it } from "vitest";
import {
  updateFields,
  validateValues,
  type FormField,
  type FormValues,
} from "./form-fields.js";

const field = (id: string, change: Partial<FormField> = {}): FormField => ({
  id,
  label: id,
  kind: "TEXT",
  required: false,
  archived: false,
  options: [],
  ...change,
});
const choice = (options: string[]) =>
  field("food", { kind: "CHOICE", options });

describe("field definitions", () => {
  it("keeps the order and archives fields that are left out", () => {
    expect(
      updateFields([field("b"), field("c")], [field("a"), field("b")]),
    ).toEqual([field("b"), field("c"), field("a", { archived: true })]);
  });

  it("refuses an id that appears twice or in the other scope", () => {
    const message = "nur einmal";
    expect(() => updateFields([field("a"), field("a")], [])).toThrow(message);
    expect(() => updateFields([field("a")], [], [field("a")])).toThrow(message);
  });

  it("keeps the kind of a stored field", () => {
    expect(() =>
      updateFields([field("a", { kind: "DATE" })], [field("a")]),
    ).toThrow("Datentyp");
  });

  it("needs distinct options for choices and allows none elsewhere", () => {
    expect(updateFields([choice(["x", "y"])], [])).toHaveLength(1);
    for (const options of [[], ["x", "x"]])
      expect(() => updateFields([choice(options)], [])).toThrow("eindeutige");
    expect(() => updateFields([field("a", { options: ["x"] })], [])).toThrow(
      "nur für Auswahlfelder",
    );
  });

  it("accepts only default values that fit the field", () => {
    const save = (change: Partial<FormField>) =>
      updateFields([field("a", change)], []);
    const options = ["x", "y"];
    expect(save({ defaultValue: "text" })).toHaveLength(1);
    expect(save({ kind: "YES_NO", defaultValue: false })).toHaveLength(1);
    expect(save({ kind: "CHOICE", options, defaultValue: "y" })).toMatchObject([
      { defaultValue: "y" },
    ]);
    const wrong: Partial<FormField>[] = [
      { defaultValue: true },
      { kind: "YES_NO", defaultValue: "Ja" },
      { kind: "CHOICE", options, defaultValue: "z" },
      { kind: "DATE", defaultValue: "morgen" },
    ];
    for (const change of wrong)
      expect(() => save(change)).toThrow("Vorbelegung");
  });

  it("counts only active fields towards the limit of 30", () => {
    const fields = Array.from({ length: 30 }, (_, index) => field(`f${index}`));
    const archived = field("old", { archived: true });
    expect(updateFields([...fields, archived], [])).toHaveLength(31);
    expect(() => updateFields([...fields, field("one more")], [])).toThrow(
      "bis zu 30",
    );
  });
});

describe("field values", () => {
  const check = (
    definition: FormField,
    value: FormValues[string] | null,
    previous: FormValues = {},
  ) => validateValues([definition], { [definition.id]: value }, previous);

  it.each<[FormField["kind"], FormValues[string], FormValues[string][]]>([
    ["TEXT", "one line", ["two\nlines", "x".repeat(301), 1]],
    ["NOTE", "two\nlines", ["x".repeat(5001), true]],
    ["NUMBER", 1.5, [1e13, "1"]],
    ["DATE", "2028-02-29", ["2027-02-29", "29.02.2028", "2027-13-01", 1]],
    ["YES_NO", false, ["false", 0]],
  ])("accepts only fitting values for %s", (kind, valid, invalid) => {
    const definition = field("a", { kind });
    expect(check(definition, valid)).toEqual({ a: valid });
    for (const value of invalid)
      expect(() => check(definition, value)).toThrow("ungültigen Wert");
  });

  it("accepts a removed option only while it is the stored value", () => {
    const food = choice(["normal"]);
    expect(check(food, "normal")).toEqual({ food: "normal" });
    expect(check(food, "vegan", { food: "vegan" })).toEqual({ food: "vegan" });
    expect(() => check(food, "vegan")).toThrow("ungültigen Wert");
  });

  it("trims texts, clears emptied fields and insists on required ones", () => {
    expect(check(field("a"), " x ")).toEqual({ a: "x" });
    expect(check(field("a"), "  ", { a: "x" })).toEqual({});
    expect(() => check(field("a", { required: true }), " ")).toThrow(
      "Pflichtfeld",
    );
  });

  it("lets values of archived fields only stay or be deleted", () => {
    const old = field("old", { archived: true });
    expect(validateValues([old], {}, { old: "x" })).toEqual({ old: "x" });
    expect(check(old, null, { old: "x" })).toEqual({});
    expect(() => check(old, "y", { old: "x" })).toThrow("nicht aktiv");
    expect(() => validateValues([], { unknown: "x" }, {})).toThrow(
      "nicht aktiv",
    );
  });
});
