/** Keys of the administration areas; also their URL segment. */
export const adminAreaKeys = [
  "allgemein",
  "standorte",
  "orte",
  "eventgruppen",
  "dienstkategorien",
  "dienste",
  "gruppentypen",
  "personenstatus",
  "audit",
] as const;
export type AdminAreaKey = (typeof adminAreaKeys)[number];
