# Button
Buttons lösen Aktionen aus; pro Ansicht genau eine Primäraktion, rechts oben.

- `gp-btn--primary`: Hauptaktion („Event anlegen“, „Speichern“) in `primary`, Hover `primary-hover`, Text `on-primary`.
- `gp-btn--outline`: sekundär („CSV exportieren“, „Suchen“) – weiß, Rahmen `line-strong`, Text `text`.
- `gp-btn--text` / `gp-btn--ghost`: ruhig („Abbrechen“, „Bearbeiten“ in Tabellenzeilen), Text `primary`, ohne Rahmen.
- `gp-btn--danger`: destruktiv („Archivieren“), Rahmen und Text `danger`, nur mit Bestätigung.
- `gp-btn--icon`: 40 × 40 für Blättern (‹ ›), immer mit `aria-label`.
- `gp-btn--dense`: 32 px für Toolbars und Filterleisten.
- `gp-btn--block`: volle Breite, z. B. in einer Dienstplan-Position.

Höhe 40 px, `radius-md`, Schrift `body-strong`, nie Großbuchstaben. Gesperrte Buttons (`surface-2`, Text `text-3`) erklären per Hinweistext, warum. Beim Laden bleibt die Breite stabil. Quasar: `q-btn unelevated no-caps`.
