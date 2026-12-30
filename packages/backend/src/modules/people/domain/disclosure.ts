/** Operation in the audit log when somebody created a disclosure. */
export const disclosureOperation = "DISCLOSE";

type Snapshot = Record<string, unknown>;
type FieldChange<Field> = {
  field: Field;
  before: string | null;
  after: string | null;
};

const snapshot = (value: unknown): Snapshot =>
  value && typeof value === "object" ? (value as Snapshot) : {};
const textOf = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/** Which of the fields differ between two snapshots of the audit log. */
export function changedFields<Field extends string>(
  fields: readonly Field[],
  before: unknown,
  after: unknown,
): FieldChange<Field>[] {
  const [previous, next] = [snapshot(before), snapshot(after)];
  return fields
    .map((field) => ({
      field,
      before: textOf(previous[field]),
      after: textOf(next[field]),
    }))
    .filter((change) => change.before !== change.after);
}
