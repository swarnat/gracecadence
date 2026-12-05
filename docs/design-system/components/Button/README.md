# Button
Buttons lösen Aktionen aus; pro Seite oder Dialog höchstens ein primärer Button.

- `gp-btn--primary`: Hauptaktion („Person anlegen“, „Bearbeiten“, „Speichern“). Im Seitenkopf rechts außen; auf Detailseiten links vor „Archivieren“.
- `gp-btn--outline`: Nebenaktionen („CSV exportieren“, „Suchen“, „Beziehung hinzufügen“, „Person anfragen“), Lücke `space-2`.
- `gp-btn--icon`: 36 px für Blättern (‹ ›); immer mit `aria-label`.
- `gp-btn--text`: leise Aktionen ohne Rahmen – „Abbrechen“, „Anzeigen“, Zeilenaktionen in Tabellen („Mitgliedschaft bearbeiten“, „Austritt erfassen“), „Heute“.
- `gp-btn--block`: volle Breite, z. B. in einer Dienstplan-Position.

Beschriftung: Infinitiv-Phrase, kein Ausrufezeichen. Der Konsument liefert Label und Handler.
