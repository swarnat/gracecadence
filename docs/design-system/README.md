# Gemeindeplanung

Plattform, mit der Gemeinden Veranstaltungen planen – vor allem Gottesdienste, dazu Dienstpläne, Personen, Gruppen, Lieder und Dokumente. Die meisten Seiten sind **Listen** (Personen, Gruppen, Dienstplan) und **Detailseiten** (eine Person, eine Gruppe). Ruhig, klar und vertrauenswürdig: ein tiefes Waldgrün trägt die Marke, der Inhalt steht auf hellem, leicht grünstichigem Grund.

> Grundlage: Screenshots von Kalender, Dienstplan, Personen (Liste und Detail) und Gruppen mit Dialog (29. 11. 2026). Farben sind gemessene Pixelwerte; Schriftgrößen, Abstände und Radien sind daraus abgeschätzt. Die Schrift ist nicht bestätigt (siehe Typografie).

## Inhalt & Tonalität

- **Sprache:** Deutsch, Sie-neutral und sachlich. Labels sind Substantive („Kalender“, „Dienstplan“, „Lieddatenbank“), Aktionen Verb-Phrasen im Infinitiv („Event anlegen“, „Einzeltermin anlegen“, „Abmelden“).
- **Untertitel** erklären eine Seite in einer Zeile: „Termine und Gottesdienste im Überblick“.
- **Datum & Zeit** deutsch: „Sonntag, 29. November 2026“, Zeiträume mit Halbgeviertstrich „23.–29. November 2026“, Uhrzeit 24 h „10:00“. Wochentage im Raster zweistellig: Mo Di Mi Do Fr Sa So – Woche beginnt am Montag.
- Leere Felder zeigen einen Geviertstrich „—“, leere Abschnitte einen Satz in `ink-muted`: „Keine Einträge vorhanden.“
- Status als Partizip/Adjektiv im Badge: „Offen“, „Zugesagt“, „Aktiv“; Zähler kleingeschrieben „1 offen“.
- Datumsfelder im Formular `TT.MM.JJJJ`, Platzhalter „tt.mm.jjjj“; Zeitpunkte „05.12.2026, 10:00“.
- Keine Emojis, kein Ausrufezeichen in der UI.

## Visuelle Grundlagen

- **Layout:** feste Sidebar (`forest-900`, ca. 238 px) links, darüber nichts; rechts eine weiße Topbar mit Mandant („Gemeinde“) und Datum, darunter der Inhalt auf `bg` mit Seitenkopf (Titel `page-title`, Untertitel `body` in `ink-muted`) und rechts den Seitenaktionen.
- **Karten:** `surface` mit 1 px `border`, `radius-xl`, Padding `space-5`. Keine Schatten außer dem dezenten `shadow-segment`.
- **Linien statt Flächen:** Raster und Gliederung entstehen durch `border`-Haarlinien und `bg-subtle`-Köpfe.
- **Farbe sparsam:** `primary` nur für Aktionen und den aktiven Zustand. Status „heute“ wird mit `bg-today` getönt, nicht mit Farbe beschriftet.
- **Termine** sind Chips mit 3 px Akzentstreifen links in der Kategoriefarbe (`event-blue` auf `event-blue-bg` für Gebäude/Raum). Weitere Kategorien folgen demselben Muster: Streifen in voller Farbe, Fläche als helle Tönung.

## Seitenmuster

**Listenseite** (Personen, Gruppen): Seitenkopf mit Titel + Untertitel links, Aktionen rechts (Outline-Buttons, ganz rechts ein primärer „… anlegen“). Darunter eine **Filter-Karte**: Felder in einem 4-Spalten-Raster mit Label darüber, darunter „Suchen“ (Outline) und Optionen als Checkbox. Darunter die **Tabellen-Karte**: Kopfzeile `table-head` in `ink-muted`, Zeilen durch `border`-Haarlinien getrennt, Primärspalten (Vor-/Nachname) als Links in `primary`, unterstrichen.

**Detailseite** (Person): Breadcrumb-Link zur Liste über dem Titel (`detail-title`), Aktionen rechts daneben („Bearbeiten“ primär, „Archivieren“ Outline). Darunter gestapelte **Abschnitts-Karten**, Abstand `space-8`: zuerst ein Feld-Raster (5 Spalten, Label `field-label` über Wert, leer = „—“), dann Abschnitte mit `section-title` links und einer Aktion rechts; einklappbare Abschnitte („Verlauf“) zeigen rechts nur eine Text-Aktion „Anzeigen“.

**Matrix** (Dienstplan): Zeilen = Events, Spalten = Dienstkategorien („Gottesdienst · Predigt“). Jede Zelle hält Positions-Karten: besetzt (weiß, Badge „Zugesagt“, Name) oder offen (`warning-surface`, Badge „Offen“, Outline-Button „Person anfragen“ über die volle Breite).

**Dialog:** weiße Fläche über `overlay`, Titel `section-title`, Felder zweispaltig, unten links „Speichern“ (primär) und „Abbrechen“ (Text-Button).

## Farben – Regeln

| Vordergrund | Grund | Kontrast |
|---|---|---|
| `ink` | `surface` / `bg` | ≥ 14:1 |
| `ink-muted` | `bg-subtle` | 5,7:1 |
| `on-dark` | `forest-900` / `forest-700` / `primary` | ≥ 7:1 |
| `on-dark-muted` | `forest-900` | 8,2:1 |
| `ink` | `event-blue-bg` | 12:1 |
| `warning-ink` | `warning-bg` | 7,2:1 |
| `forest-800` | `success-bg` | 8,3:1 |
| `focus` | `forest-900` | 2,6:1 – unter 3:1, aus der Quelle übernommen, prüfen |

## Typografie

Eine Familie (`sans`). Im Screenshot sieht die Schrift wie Segoe UI (Windows-Systemschrift) aus – bitte bestätigen oder die tatsächliche Webfont nachreichen. Überschriften sehr fett (800) mit leicht negativer Laufweite; Bedienelemente 600–700; Text 400.

## Komponenten

Button (primär / Outline / Icon / Text), Sidebar, PageHeader mit Breadcrumb, FormField (Text, Datum, Select, Checkbox), FilterBar, DataTable, DetailFields, SectionCard, Badge, ShiftSlot (Dienstplan-Position), Dialog, SegmentedControl, Select, CalendarEvent, WeekCalendar. Klassen in `components/bundle.css`, Präfix `gp-`; Werte immer über Tokens (`var(--primary)`), nie als Hex.

## Ikonografie

Kleine, einfarbige Linien-/Glyphen-Icons (ca. 16 px) links in jedem Navigationspunkt, in `on-dark`. Die Original-Icons liegen nicht vor; noch kein Icon-Satz hinterlegt. Das Zeichen ist ein **christliches (lateinisches) Kreuz**, weiß auf einer quadratischen `forest-800`-Kachel (42 px, `radius-lg`), daneben der App-Name in `brand` und der Mandant in `caption`/`on-dark-muted`. Eine Logodatei liegt nicht vor; die Sidebar-Vorschau zeichnet das Kreuz als einfache SVG-Form nach (Querbalken im oberen Drittel). Für die Originaldatei bitte die SVG nachreichen.
