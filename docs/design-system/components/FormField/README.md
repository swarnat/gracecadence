# FormField
Ein beschriftetes Eingabefeld: Label (`label`, 13/18 · 600) immer außen über dem Feld, Abstand 6 px.

- Text, Datum und Auswahl sind 40 px hoch, Rahmen `line-strong`, `radius-md`, Schrift `body`.
- Fokus: Rand 2 px `primary`, ohne Layoutsprung. Fehler: Rand 2 px `danger`, Meldung darunter in `danger` mit `aria-describedby`.
- Hilfetext darunter 12/16 in `text-3`. Pflichtfelder mit `*` in `danger`.
- Datum TT.MM.JJJJ; Datum und Uhrzeit als getrennte Felder.
- Checkbox 16–20 px mit Label rechts, Akzent `primary`. Quasar: `q-input outlined stack-label`.
