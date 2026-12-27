import type { FormValues } from "@gemeinde/foundation";

type Entry = { personId: string; roleId: string; values: FormValues };

/** Entries as comparable text; blank answers count as missing. */
function fingerprint(entries: readonly Entry[]) {
  return entries
    .map(({ personId, roleId, values }) =>
      JSON.stringify([
        personId,
        roleId,
        ...Object.entries(values)
          .map(([field, value]): [string, FormValues[string]] => [
            field,
            typeof value === "string" ? value.trim() : value,
          ])
          .filter(([, value]) => value !== "")
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ]),
    )
    .sort()
    .join();
}

/** Whether both name the same people, roles and answers in any order. */
export function sameEntries(a: readonly Entry[], b: readonly Entry[]) {
  return fingerprint(a) === fingerprint(b);
}
