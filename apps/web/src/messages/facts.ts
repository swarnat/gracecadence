import type { FactKind } from "../types";

export const facts = {
  title: "Kennzahlen",
  hint: "Verknüpfe danach unter Veranstaltungstypen ein Zahlenfeld mit der Kennzahl. Wird bei mehreren Typen dieselbe Kennzahl verwendet, zählt die Auswertung alle zusammen.",
  toTypes: "Zu den Veranstaltungstypen",
  unit: "Einheit",
  unitFixed: "Die Einheit lässt sich später nicht ändern.",
  units: {
    COUNT: "Anzahl",
    EURO: "Euro",
  } satisfies Record<FactKind["unit"], string>,
  field: "Kennzahl",
  noKind: "Zählt nicht in Auswertungen",
  missing: {
    title: "Fehlende Zahlen",
    summary:
      "Vergangene Veranstaltungen und Angebote des letzten Jahres, bei denen eine Zahl für die Auswertung fehlt. War niemand da oder gab es keine Kollekte, trage 0 ein.",
    none: "Es fehlen keine Zahlen.",
    more: "Es gibt noch weitere. Sie erscheinen, sobald du diese eingetragen hast.",
    offer: "Zahl der Teilnehmenden",
    fill: "Eintragen",
  },
  attendance: {
    title: "Teilnehmende",
    label: "Zahl der Teilnehmenden",
    hint: "Trage ein, wie viele tatsächlich dabei waren. Namen werden dafür nicht gespeichert. Die Zahl steht in den Auswertungen.",
    unknown: "Noch nicht eingetragen.",
  },
};
