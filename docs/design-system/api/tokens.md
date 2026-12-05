<!-- Generated from tokens.json from tokens.json. Edit tokens.json and tokens.css together. -->
# Tokens

Alle Tokens von Kompass. In CSS immer über den Namen verwenden, mit dem Wert als Rückfall: `color: var(--text, #14181f);`.

## Farbe · Flächen

| token | hell | Verwendung |
| --- | --- | --- |
| `--bg` | #f5f6f8 | Seitenhintergrund des Inhaltsbereichs. |
| `--surface` | #ffffff | Karten, Sidebar, Topbar, Eingabefelder, Kalenderzellen. |
| `--surface-2` | #eef0f3 | Tabellenköpfe, Grund des Ansichtsumschalters, Zähler, Menü-Hover, Kalender-Hilfslinien. |
| `--primary-tint` | #f7f9fe | Heute-Spalte im Kalender, ausgewählte Tabellenzeilen. |
| `--overlay` | rgba(20,24,31,0.45) | Abdunklung hinter Dialogen und der mobilen Navigation. |

## Farbe · Text

| token | hell | Verwendung |
| --- | --- | --- |
| `--text` | #14181f | Überschriften, Fließtext, Termintitel. 17,8:1 auf surface. |
| `--text-2` | #4a5363 | Sekundärtext: Untertitel, Spaltenköpfe, Nebenzeilen. 7,8:1 auf surface. |
| `--text-3` | #5e6878 | Tertiärtext: Metadaten, Hilfetexte, Uhrzeiten im Raster. 5,6:1 auf surface, 4,9:1 auf surface-2. |
| `--on-primary` | #ffffff | Text und Icons auf primary, danger und inverse. |

## Farbe · Linien

| token | hell | Verwendung |
| --- | --- | --- |
| `--line` | #dde1e7 | Haarlinien: Karten, Tabellenzeilen, Topbar und Sidebar. |
| `--line-muted` | #c3c9d2 | Gestrichelte Leerzustände, Tastenkürzel, Rahmen der Suche in der Topbar. |
| `--line-strong` | #8b94a3 | Rahmen von Eingabefeldern und sekundären Buttons. 3,1:1 auf surface. |

## Farbe · Primär

| token | hell | Verwendung |
| --- | --- | --- |
| `--primary` | #2346c8 | Handeln und Auswahl: primärer Button, Links, Fokus, aktiver Tab. Weiß darauf 7,6:1. Nie zur Dekoration. |
| `--primary-hover` | #1b379f | Hover des primären Buttons, Text des aktiven Navigationspunkts und von Info-Hinweisen. 8,7:1 auf primary-soft. |
| `--primary-soft` | #e9eefc | Aktiver Navigationspunkt, ausgewählter Filter, Info-Fläche, Avatar-Grund. |
| `--primary-200` | #bfcdf6 | Rahmen ausgewählter Filter und hervorgehobener Karten. |
| `--focus` | #2346c8 | Fokusring (2 px) bei Tastaturbedienung, mit 2 px Abstand. |

## Farbe · Status

| token | hell | Verwendung |
| --- | --- | --- |
| `--success` | #17663e | Erfolg: Text und Icon, z. B. 'Zugesagt'. 6,2:1 auf success-soft. |
| `--success-soft` | #e6f4ec | Fläche von Erfolgs-Badges und -Hinweisen. |
| `--warning` | #8a4b00 | Warnung: Text und Icon, z. B. 'Angefragt', 'Ort fehlt'. 6,1:1 auf warning-soft. Kein Gelb. |
| `--warning-soft` | #fdf1e1 | Fläche von Warn-Badges, -Hinweisen und offenen Dienstplan-Positionen. |
| `--danger` | #b3261e | Fehler und Destruktives: Fehlertext, Archivieren, Zähler offener Anfragen. 5,7:1 auf danger-soft. |
| `--danger-soft` | #fcebea | Fläche von Fehlerhinweisen und 'Abgesagt'-Badges. |
| `--inverse` | #14181f | Grund von Toasts. |

## Farbe · Eventgruppen

| token | hell | Verwendung |
| --- | --- | --- |
| `--group-1` | #2346c8 | Eventgruppe 1 (z. B. Gottesdienste): Punkt und Markierung. |
| `--group-1-soft` | #e9eefc | Fläche eines Termins der Eventgruppe 1. Text bleibt text. |
| `--group-2` | #5b3fc4 | Eventgruppe 2 (z. B. Rüstzeit). |
| `--group-2-soft` | #efebfb | Fläche der Eventgruppe 2. |
| `--group-3` | #0f7a6e | Eventgruppe 3 (z. B. Jugend). |
| `--group-3-soft` | #e3f3f1 | Fläche der Eventgruppe 3. |
| `--group-4` | #c2410c | Eventgruppe 4 (z. B. Kirchenmusik). |
| `--group-4-soft` | #fcede5 | Fläche der Eventgruppe 4. |
| `--group-5` | #a6337a | Eventgruppe 5 (z. B. Gemeindeleben). |
| `--group-5-soft` | #f8e8f2 | Fläche der Eventgruppe 5. |
| `--group-6` | #17663e | Eventgruppe 6 (z. B. Kinder). |
| `--group-6-soft` | #e6f4ec | Fläche der Eventgruppe 6. |

## Schrift

| token | Wert | Verwendung |
| --- | --- | --- |
| `--font-sans` | "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Arial, sans-serif | |
| `--font-mono` | "JetBrains Mono", ui-monospace, SFMono-Regular, Consolas, monospace | |
| `--type-display` | 700 30px/38px, Laufweite -0.02em | Große Einstiege, z. B. Anmeldeseite. |
| `--type-page-title` | 700 24px/32px, Laufweite -0.01em | Seitentitel, einmal pro Seite. |
| `--type-title-2` | 600 20px/28px, Laufweite 0 | Überschrift einer Abschnitts-Karte, Dialogtitel, Zeitraum im Kalender. |
| `--type-title-3` | 600 16px/24px, Laufweite 0 | Unterabschnitte, Titel in Karten. |
| `--type-body` | 400 14px/20px, Laufweite 0 | Fließtext, Tabellen, Eingaben. |
| `--type-body-strong` | 600 14px/20px, Laufweite 0 | Buttons, Navigation, Namen. |
| `--type-label` | 600 13px/18px, Laufweite 0 | Beschriftung über Formularfeldern und Detail-Feldern. |
| `--type-small` | 400 13px/18px, Laufweite 0 | Metadaten, Nebenzeilen, Termin-Chips. |
| `--type-caption` | 500 12px/16px, Laufweite 0 | Hilfetexte, Badges, Sidebar-Gruppen. |
| `--type-table-head` | 600 12px/16px, Laufweite 0 | Spaltenköpfe von Tabellen, in text-2 auf surface-2. |

## Abstände

| token | Wert | Verwendung |
| --- | --- | --- |
| `--space-1` | 4px | Abstand Icon–Text, enge Gruppen. |
| `--space-2` | 8px | Lücke zwischen Buttons und Chips. |
| `--space-3` | 12px | Zellen-Padding, Feldabstände. |
| `--space-4` | 16px | Abstand zwischen Seitenblöcken. |
| `--space-5` | 20px | Karten-Padding. |
| `--space-6` | 24px | Seitenränder des Inhaltsbereichs. |
| `--space-8` | 32px | Große Abstände zwischen Abschnitten. |
| `--space-10` | 40px | Standardhöhe von Buttons und Feldern. |
| `--space-12` | 48px | Seitenränder auf großen Flächen. |
| `--space-16` | 64px | Abstände auf Einstiegsseiten. |

## Radien

| token | Wert | Verwendung |
| --- | --- | --- |
| `--radius-sm` | 4px | Checkboxen, Tastenkürzel, Menüeinträge. |
| `--radius-md` | 6px | Buttons, Felder, Termin-Chips, Navigationspunkte. |
| `--radius-lg` | 8px | Hinweise, Menüs, Ansichtsumschalter, Tabellenrahmen. |
| `--radius-xl` | 12px | Karten. |
| `--radius-2xl` | 14px | Dialoge. |
| `--radius-full` | 999px | Badges, Avatare, Zähler. |

## Schatten

| token | Wert | Verwendung |
| --- | --- | --- |
| `--shadow-segment` | 0 1px 2px rgba(20,24,31,0.12) | Aktives Segment im Ansichtsumschalter. |
| `--shadow-1` | 0 1px 2px rgba(20,24,31,0.06), 0 4px 12px rgba(20,24,31,0.08) | Menüs und Auswahllisten. |
| `--shadow-2` | 0 8px 32px rgba(20,24,31,0.18) | Dialoge, Seitenpanel, Toasts. |
