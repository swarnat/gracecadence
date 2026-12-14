import type { PersonField } from "@gemeinde/contracts/people";
import type { Directory, Person } from "./types";

/** Display value of a person field; campus and status show their names. */
export function displayField(
  directory: Directory | undefined,
  row: Person | undefined,
  field: PersonField,
) {
  if (field === "campusId")
    return (
      directory?.campuses.find((item) => item.id === row?.campusId)?.name ?? ""
    );
  if (field === "statusId")
    return (
      directory?.statuses.find((item) => item.id === row?.statusId)?.name ?? ""
    );
  return row?.[field] ?? "";
}
