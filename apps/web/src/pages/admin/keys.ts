/** Keys of the administration areas; also their URL segment. */
export const adminAreaKeys = [
  "allgemein",
  "standorte",
  "orte",
  "eventgruppen",
  "dienstkategorien",
  "dienste",
  "benutzergruppen",
  "gruppentypen",
  "personenstatus",
  "kennzahlen",
  "kontakt",
  "einbettung",
  "bildschirme",
  "routinen",
  "newsletter",
  "audit",
] as const;
export type AdminAreaKey = (typeof adminAreaKeys)[number];
