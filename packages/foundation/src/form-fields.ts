import { UseCaseError } from "./errors.js";

/** A field that people define themselves, for example for events or registrations. */
export type FormField = {
  id: string;
  label: string;
  kind: "TEXT" | "NOTE" | "NUMBER" | "DATE" | "YES_NO" | "CHOICE";
  required: boolean;
  archived: boolean;
  options: string[];
  /** Fills in new forms. */
  defaultValue?: string | number | boolean | undefined;
};
export type FormValues = Record<string, string | number | boolean>;

function validDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

/** Whether the field accepts the value; a chosen option may have gone since. */
function fits(
  { kind, options }: FormField,
  value: FormValues[string],
  previous?: FormValues[string],
) {
  switch (kind) {
    case "TEXT":
      return (
        typeof value === "string" &&
        value.length <= 300 &&
        !/[\r\n]/.test(value)
      );
    case "NOTE":
      return typeof value === "string" && value.length <= 5000;
    case "NUMBER":
      return typeof value === "number" && Math.abs(value) <= 1e12;
    case "DATE":
      return validDate(value);
    case "YES_NO":
      return typeof value === "boolean";
    case "CHOICE":
      return (
        typeof value === "string" &&
        (options.includes(value) || value === previous)
      );
  }
}

/** Raises `invalid` for options or a default value that do not fit the kind. */
function assertDefinition(field: FormField) {
  if (field.kind === "CHOICE") {
    if (
      !field.options.length ||
      new Set(field.options).size !== field.options.length
    )
      throw UseCaseError.invalid(
        `Gib für „${field.label}“ eindeutige Auswahloptionen an.`,
      );
  } else if (field.options.length) {
    throw UseCaseError.invalid(
      "Auswahloptionen sind nur für Auswahlfelder möglich.",
    );
  }
  if (field.defaultValue !== undefined && !fits(field, field.defaultValue))
    throw UseCaseError.invalid(
      `Die Vorbelegung von „${field.label}“ passt nicht zum Feld.`,
    );
}

/**
 * Checks new definitions and returns them in their order, followed by the
 * previous fields they leave out, which become archived. `otherScope` holds
 * fields whose ids must not appear again.
 */
export function updateFields<Field extends FormField>(
  fields: Field[],
  previous: Field[],
  otherScope: Field[] = [],
): Field[] {
  const byId = new Map(previous.map((field) => [field.id, field]));
  const otherIds = new Set(otherScope.map((field) => field.id));
  const seen = new Set<string>();
  for (const field of fields) {
    const old = byId.get(field.id);
    if (seen.has(field.id) || otherIds.has(field.id))
      throw UseCaseError.invalid(
        "Ein Feld darf nur einmal und nur in einem Bereich vorkommen.",
      );
    if (old && old.kind !== field.kind)
      throw UseCaseError.invalid(
        `Der Datentyp von „${field.label}“ ist fest. Lege bei Bedarf ein neues Feld an.`,
      );
    assertDefinition(field);
    seen.add(field.id);
  }
  // Keep field IDs and their original types readable after a field is hidden.
  const result = [
    ...fields,
    ...previous
      .filter((field) => !seen.has(field.id))
      .map((field) => ({ ...field, archived: true })),
  ];
  if (result.filter((field) => !field.archived).length > 30)
    throw UseCaseError.invalid("Es sind bis zu 30 Felder je Bereich möglich.");
  return result;
}

/** Checks entered values against the active fields and merges them into `previous`. */
export function validateValues(
  fields: FormField[],
  input: Record<string, FormValues[string] | null>,
  previous: FormValues,
): FormValues {
  const active = fields.filter((field) => !field.archived);
  const known = new Map(fields.map((field) => [field.id, field]));
  if (
    Object.entries(input).some(([id, value]) => {
      const field = known.get(id);
      return !field || (field.archived && value !== null);
    })
  )
    throw UseCaseError.invalid(
      "Ein übermitteltes Feld ist in dieser Struktur nicht aktiv.",
    );
  const values = new Map(Object.entries(previous));
  for (const [id, value] of Object.entries(input))
    if (value === null) values.delete(id);
  for (const field of active) {
    const raw = input[field.id];
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value == null || value === "") {
      if (field.required)
        throw UseCaseError.invalid(`„${field.label}“ ist ein Pflichtfeld.`);
      values.delete(field.id);
      continue;
    }
    if (!fits(field, value, previous[field.id]))
      throw UseCaseError.invalid(
        `„${field.label}“ enthält einen ungültigen Wert.`,
      );
    values.set(field.id, value);
  }
  return Object.fromEntries(values);
}
