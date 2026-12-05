# Kompass – Designsystem Gemeindeplanung

Plattform, mit der Gemeinden Veranstaltungen planen – vor allem Gottesdienste, dazu Dienstpläne, Personen, Gruppen, Lieder und Dokumente. Die meisten Seiten sind **Listen** (Personen, Gruppen, Dienstplan) und **Detailseiten** (eine Person, ein Event). Kompass ist ruhig, klar und dicht: neutrale graue Flächen, ein Tintenblau für Handeln und Auswahl, Inter mit tabellarischen Ziffern.

> Quelle: Claude-Design-Canvas „Kompass – Designsystem Gemeindeplanung“ (05.12.2026) mit Grundlagen, Komponenten und den Beispielseiten Kalender, Personen, Event anlegen und Verwaltung. Werte stehen in `tokens.json` und `tokens.css`; die Referenz liegt in `api/tokens.md`.

## Prinzipien – in dieser Rangfolge

1. **Effizienz** – häufige Aufgaben in möglichst wenigen Schritten, für Büro und Ehrenamt: Anlegen im Kontext, dichte Listen, sinnvolle Vorbelegungen (der Ort folgt der Eventgruppe).
2. **Verständlichkeit** – klare Sprache, feste Muster, sichtbarer Status: ein Begriff pro Sache (Termin, Event, Dienst), eine Primäraktion pro Ansicht rechts oben, leere Felder sagen, was fehlt und wie man es behebt, Navigation nach Aufgaben gruppiert.
3. **Erreichbarkeit** – mit Maus, Tastatur, Screenreader und Handy: Kontrast ≥ 4,5 : 1 für Text und ≥ 3 : 1 für Ränder, sichtbarer Fokus, Status nie nur über Farbe, Zielflächen ≥ 40 px (Touch ≥ 44 px).

## Inhalt & Tonalität

- **Sprache:** Deutsch, du-Form, sachlich. Labels sind Substantive („Kalender“, „Dienstplan“), Aktionen Verb-Phrasen („Event anlegen“, „Abmelden“), nie in Großbuchstaben.
- **Untertitel** erklären eine Seite in einer Zeile: „Termine und Gottesdienste im Überblick“.
- **Datum & Zeit** deutsch: „Samstag, 5. Dezember 2026“, Zeiträume „30. Nov – 6. Dez 2026“, Uhrzeit 24 h „10:00“. Wochentage zweistellig (Mo … So), Woche beginnt am Montag. Formularfelder `TT.MM.JJJJ`.
- Leere Felder zeigen „—“, leere Abschnitte einen Satz, was fehlt, und eine Aktion.
- Status als Wort im Badge: „Zugesagt“, „Angefragt“, „Abgesagt“, „Unbesetzt“.
- Keine Emojis, kein Ausrufezeichen in der UI.

## Visuelle Grundlagen

- **Layout:** helle Sidebar (`surface`, 232 px, Linie `line`) links mit Gruppen *Planen*, *Gemeinde*, *Administration*; rechts eine weiße Topbar (56 px) mit Mandant und Datum; darunter der Inhalt auf `bg` über die volle Breite mit 24 px Rand.
- **Farbe:** Neutral für Flächen, Text und Linien. `primary` (#2346C8) steht ausschließlich für Handeln und Auswahl, nie für Dekoration. Status immer mit Wort und Punkt/Icon: Erfolg `success`, Warnung `warning` (textfähiges Braun, kein Gelb), Fehler `danger`, Info `primary-hover`.
- **Eventgruppen** haben eine Kategoriefarbe (`group-1` … `group-6`). Sie markiert nur – Punkt und helle Fläche –, der Text bleibt `text`.
- **Karten:** `surface`, 1 px `line`, `radius-xl`, Padding `space-5`, kein Schatten. Schatten nur für Menüs (`shadow-1`), Dialoge, Seitenpanel und Toasts (`shadow-2`).
- **Dichte:** Standard 40 px (Formulare, Buttons), dicht 32 px (Filterleisten, Toolbars), Tabellenzeilen 44 px.
- **Fokus:** 2 px `focus` mit 2 px Abstand, nur bei Tastaturbedienung (`:focus-visible`). Eingabefelder zeigen den Fokus als 2-px-Rand in `primary`.

## Typografie

Eine Familie: **Inter** (variabel, selbst gehostet über `@fontsource-variable/inter`, keine Anfrage an Google), tabellarische Ziffern an. Stile als Tokens `--type-*`:

| Token | Wert | Verwendung |
|---|---|---|
| `display` | 30/38 · 700 | große Einstiege |
| `page-title` | 24/32 · 700 | Seitentitel |
| `title-2` | 20/28 · 600 | Abschnitts-Karten, Zeitraum im Kalender |
| `title-3` | 16/24 · 600 | Unterabschnitte, Dialogtitel |
| `body` | 14/20 · 400 | Standard |
| `body-strong` | 14/20 · 600 | Buttons, Navigation, Namen |
| `label` | 13/18 · 600 | Feldbeschriftungen |
| `small` | 13/18 · 400 | Metadaten, Tabellen |
| `caption` | 12/16 · 500 | Hilfetexte, Badges |
| `table-head` | 12/16 · 600 | Spaltenköpfe |

## Seitenmuster

**Listenseite** (Personen, Gruppen): Seitenkopf mit Titel und Untertitel links, sekundäre Aktionen und ganz rechts die primäre „… anlegen“. Darunter Filter (Karte oder dichte Leiste), dann die Tabellen-Karte mit grauem Kopf (`surface-2`) und Namen als fette Links in `text`.

**Detailseite** (Person, Event): Breadcrumb über dem Titel, Aktionen rechts. Darunter Abschnitts-Karten mit `space-4` Abstand; Stammdaten als Label-über-Wert-Raster.

**Matrix** (Dienstplan): Zeilen = Events, Spalten = Dienstkategorien. Positionen besetzt (weiß, „Zugesagt“) oder offen (`warning-soft`, „Offen“, „Person anfragen“).

**Dialog:** weiße Fläche über `overlay`, `radius-2xl`, `shadow-2`; Aktionen rechts unten, „Abbrechen“ ruhig links neben der Hauptaktion.

## Farben – Kontraste

| Vordergrund | Grund | Kontrast |
|---|---|---|
| `text` | `surface` | 17,8 : 1 |
| `text-2` | `surface` | 7,8 : 1 |
| `text-3` | `surface` | 5,6 : 1 |
| `line-strong` (Ränder) | `surface` | 3,1 : 1 |
| `on-primary` | `primary` | 7,6 : 1 |
| `primary-hover` | `primary-soft` | 8,7 : 1 |
| `success` | `success-soft` | 6,2 : 1 |
| `warning` | `warning-soft` | 6,1 : 1 |
| `danger` | `danger-soft` | 5,7 : 1 |

## Quasar

`apps/web/src/style.css` übersetzt Kompass auf Quasar: `--q-primary` = `primary`, `--q-positive` = `success`, `--q-negative` = `danger`, `--q-warning` = `warning`. Buttons `no-caps`, ohne Schatten; `outline` wird zum sekundären Button (Rahmen `line-strong`, Text `text`), `flat` zum ruhigen Button in `primary`. Der Ansichtsumschalter (`q-btn-toggle.segmented-control`) zeigt das aktive Segment weiß auf `surface-2`.

## Komponenten

Button, Sidebar, PageHeader, FormField, FilterBar, DataTable, DetailFields, SectionCard, Badge, ShiftSlot, Dialog, SegmentedControl, Select, CalendarEvent, WeekCalendar. Klassen in `components/bundle.css`, Präfix `gp-`; Werte immer über Tokens (`var(--primary)`), nie als Hex.

## Ikonografie

Einfarbige Linien-Icons (18 px) links in jedem Navigationspunkt, in `text-2`, beim aktiven Punkt in `primary-hover`. Ein Icon-Satz ist noch nicht hinterlegt; die App nutzt vorerst Glyphen. Das Zeichen ist ein **christliches (lateinisches) Kreuz**, weiß auf einer quadratischen `primary`-Kachel (32 px, `radius-lg`), daneben der App-Name und der Mandant.

## Noch nicht umgesetzt

Der Canvas zeigt Muster, die über eine Umgestaltung hinausgehen und als eigene Funktionen geplant werden müssen: globale Suche und Befehle mit Strg + K, ein Seitenpanel zum Anlegen von Events, gespeicherte Ansichten als Tabs, Massenaktionen in Tabellen, Toasts mit „Rückgängig“, Zähler offener Anfragen in der Navigation und Initialen-Stapel bei Diensten.
