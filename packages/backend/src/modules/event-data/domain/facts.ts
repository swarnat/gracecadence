import {
  UseCaseError,
  type FormField,
  type FormValues,
} from "@gemeinde/foundation";

type FactUnit = "COUNT" | "EURO";
/** A field whose numbers may count for a kind in the reports. */
type FactField = FormField & {
  fact?: { kindId: string; unit: FactUnit } | undefined;
};

/** Whether a number suits the unit: never negative, whole or to the cent. */
export function suitsUnit(unit: FactUnit, value: unknown) {
  if (typeof value !== "number" || value < 0) return false;
  return unit === "COUNT"
    ? Number.isInteger(value)
    : Number(value.toFixed(2)) === value;
}

/** Raises `invalid` if a field that feeds the reports has an unusable value. */
export function assertFactValues(fields: FactField[], values: FormValues) {
  for (const { id, label, fact, archived } of fields) {
    const value = values[id];
    if (!fact || archived || value === undefined) continue;
    if (!suitsUnit(fact.unit, value))
      throw UseCaseError.invalid(
        fact.unit === "COUNT"
          ? `„${label}“ muss eine ganze Zahl ab 0 sein.`
          : `„${label}“ muss ein Betrag ab 0 mit höchstens zwei Nachkommastellen sein.`,
      );
  }
}

/** Checks which fields feed the reports; entries of events never do. */
export function assertFactFields(
  eventFields: FactField[],
  entryFields: FactField[],
) {
  if (entryFields.some(({ fact }) => fact))
    throw UseCaseError.invalid(
      "Kennzahlen gibt es nur für die Zusatzinfos der Veranstaltung.",
    );
  const used = new Set<string>();
  for (const { label, kind, fact, archived, defaultValue } of eventFields) {
    if (!fact) continue;
    if (kind !== "NUMBER")
      throw UseCaseError.invalid(
        `„${label}“ ist kein Zahlenfeld und kann keine Kennzahl liefern.`,
      );
    if (defaultValue !== undefined)
      throw UseCaseError.invalid(
        `„${label}“ liefert eine Kennzahl und darf deshalb keine Vorbelegung haben.`,
      );
    if (archived) continue;
    if (used.has(fact.kindId))
      throw UseCaseError.invalid(
        "Jede Kennzahl kann je Veranstaltungstyp nur ein Feld haben.",
      );
    used.add(fact.kindId);
  }
}

/** Fields that did not feed this number, or not in this unit, before. */
export const newFactFields = <Field extends FactField>(
  fields: Field[],
  previous: Field[] = [],
) =>
  fields.filter(({ id, fact }) => {
    const known = previous.find((field) => field.id === id)?.fact;
    return fact && (known?.kindId !== fact.kindId || known.unit !== fact.unit);
  });

/**
 * What an event tells about each number; null where the entry is missing. A
 * hidden field keeps what was entered but does not ask for more, and the field
 * that replaced it comes first.
 */
export function factsOf(fields: FactField[], values: FormValues) {
  const facts = new Map<string, { label: string; value: number | null }>();
  const byUse = [...fields].sort((a, b) => +a.archived - +b.archived);
  for (const { id, label, fact, archived } of byUse) {
    const value = values[id];
    const number = typeof value === "number" ? value : null;
    if (!fact || (archived && number === null)) continue;
    const known = facts.get(fact.kindId);
    if (!known || (known.value === null && number !== null))
      facts.set(fact.kindId, { label, value: number });
  }
  return facts;
}
