# Projektanweisungen

Diese Regeln gelten für Menschen und KI-Agenten. Wo eine Regel maschinell geprüft wird, steht die Prüfung dabei. Ein Agent behebt einen Prüfungsfehler, statt die Prüfung abzuschwächen.

## Abschluss einer Änderung

- Eine Änderung ist erst fertig, wenn `pnpm check` ohne Fehler läuft.
- Bei Änderungen an API, Prisma, Commands oder Use Cases läuft zusätzlich `pnpm test:integration`, bei Änderungen an Oberflächenabläufen `pnpm test:e2e`.
- Bei Änderungen unter `deploy/` läuft zusätzlich `pnpm test:deployment`.
- Funktionale Änderungen brauchen einen Test, der ohne die Änderung fehlschlägt. Reine Regeln testest du als Unit-Test neben dem Code (`*.test.ts`), Abläufe über REST in `apps/api/test/`, Oberflächenabläufe in `tests/e2e/`.
- Nach einer Änderung an Verträgen oder Controllern führst du `pnpm api:generate` aus. `apps/api/openapi.json` und `apps/web/src/api.generated.ts` änderst du nie von Hand.
- Melde fehlgeschlagene, übersprungene oder nicht ausgeführte Prüfungen ausdrücklich.

## Wiederverwendung und Struktur

Suche vor jeder neuen Hilfsfunktion, jedem Composable, jedem Schema und jeder Konstante mit `semble search` oder `grep` nach einer vorhandenen Lösung. Erweitere sie, statt eine Kopie anzulegen. `pnpm dup:verify` (jscpd) meldet Duplikate.

Kanonische Bausteine:

| Zweck                                           | Baustein                                                                                            |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Eingabe prüfen                                  | `parseInput` aus `@gemeinde/foundation`                                                             |
| Schreibschutz bei Simulation, Rechte prüfen     | `assertWritable`, `requirePermission`, `requireAllowed` aus `@gemeinde/foundation`                  |
| Standardfehler und fehlende Datensätze          | `UseCaseError.invalid/forbidden/notFound/conflict`, `requireFound`, `errorMessages`                 |
| Veraltete Revision ablehnen                     | `assertRevision` aus `@gemeinde/foundation`                                                         |
| Zeiträume, Dauer, Kalendertag der Gemeinde, Uhr | `assertPeriod`, `minutes/hours/days`, `parishDay`, `Clock` aus `@gemeinde/foundation`               |
| Seitenweises Laden                              | `pageWindow`, `slicePage` aus `@gemeinde/foundation`, Blättern im Web mit `PageButtons.vue`         |
| Wiederholungsregel und Serien                   | `Recurrence`, `changedRule`, `seriesHorizon` aus `@gemeinde/foundation`, `RecurrenceFields.vue`     |
| Selbst definierte Formularfelder und ihre Werte | `updateFields`, `validateValues` aus `@gemeinde/foundation`, `FormFieldEditor.vue`                  |
| Text in der Datenbank ohne Groß/Klein finden    | `sameText` aus `apps/api/src/database.ts`                                                           |
| CSV-Datei erzeugen                              | `csvText` aus `@gemeinde/foundation`                                                                |
| PDF erzeugen                                    | `createPdf`, `wrapLines`, `printable` aus `apps/api/src/infrastructure/pdf.ts`                      |
| Schlüssel eines Objekts                         | `keysOf` aus `@gemeinde/foundation`                                                                 |
| Rechtegruppen für Web und Server                | `agendaPermissions`, `calendarPermissions` usw. aus `@gemeinde/contracts/access`                    |
| Command oder Query registrieren                 | `operation(schema, handler)` aus `apps/api/src/command-registry.ts`                                 |
| Optionale Bereiche und lokale Erweiterungen     | `features` aus `apps/api/src/config.ts`, `Plugin` aus `apps/api/src/plugin-api.ts`                  |
| Öffentliche Endpunkte begrenzen                 | `limited`, `rateLimits` aus `apps/api/src/rate-limits.ts`                                           |
| Datei-Upload im Controller                      | `singleFileUpload`, `@RequiredFile` aus `apps/api/src/upload.ts`                                    |
| Bilder einer Gruppe verwalten                   | `ImageLibrary.vue`, Adresse mit `imageUrl`, Dateien nur über `infrastructure/images/files.ts`       |
| Mehrere Dateien nacheinander hochladen          | `uploadEach` aus `apps/web/src/uploads.ts`                                                          |
| Datum und Zeit im Web anzeigen                  | `apps/web/src/date.ts`                                                                              |
| Lade- und Fehlerzustand im Web                  | `useTask()`                                                                                         |
| Nur die neueste Antwort übernehmen              | `useLatest()`                                                                                       |
| Rechte und Simulation im Web                    | `session.canAny()`, `session.readOnly`                                                              |
| Mit `APP_SECRET` verschlüsseln, Links ableiten  | `seal` und Token-Funktionen in `primitives.ts`, immer auch in `secret-rotation.ts`                  |
| Bestätigung vor einer Aktion                    | `useConfirm()`, nie `window.confirm` (ESLint `no-alert`)                                            |
| Dialog mit Eingaben, schützt vor Datenverlust   | `FormDialog.vue`, `q-dialog` nur für Dialoge ohne Formular                                          |
| Dienst oder Tausch absagen                      | `useConfirmDecline()`                                                                               |
| Anlegen und Bearbeiten in Verwaltungslisten     | `useEntityForm()`                                                                                   |
| Auswahl aus langen Listen (Personen, Gruppen …) | `SearchSelect.vue`, Einträge für Personen mit `personChoices` aus `apps/web/src/option-search.ts`   |
| Gestalteten Text schreiben, anzeigen und prüfen | `RichTextEditor.vue` (lazy), `RichTextView.vue`, `richText` aus `@gemeinde/contracts`, nie `v-html` |
| Wo Bilder in Texten erscheinen                  | `IMAGE_USAGE` in `apps/api/src/composition/tokens.ts`, je Bereich ein Eintrag                       |
| Mitgliedschaften einer Person heute             | `ownMemberships` aus `apps/api/src/primitives.ts`                                                   |
| Gruppen des Gemeindelebens erkennen             | `isParishGroup`, `isRunningParishGroup` aus `@gemeinde/contracts/groups`                            |
| Personen über Neues benachrichtigen             | `NOTIFIER` und je Bereich ein Eintrag in `NOTIFICATION_SOURCES` (`composition/tokens.ts`)           |
| Öffentlichen Link zeigen und kopieren           | `PublicLink.vue`, Hinweis auf fehlendes Impressum mit `PublicLinksHint.vue`                         |
| Bereich der öffentlichen Seiten                 | `publicAreaKeys` aus `@gemeinde/contracts/public-pages`, Anbieter unter `PUBLIC_AREAS`              |
| Liste mit einer Auswahl eingrenzen              | `SelectFilter.vue`, Einträge ohne Doppelte mit `uniqueNamed` aus `apps/web/src/unique.ts`           |
| Seiten für fremde Websites und Bildschirme      | `meta.frameless` in `main.ts`, Freigabe der Einbettung nur über `embeddingHeaders`                  |
| Planungsansicht auf einen Standort einschränken | `CampusFilter.vue`, `inCampus` aus `apps/web/src/campus-filter.ts`                                  |
| Aktionen am Ende von Formularen und Dialogen    | `FormActions.vue`                                                                                   |
| Verstecktes Feld gegen Programme (Honeypot)     | `HoneypotField.vue`                                                                                 |
| Gäste mit bekannten Personen vergleichen        | `guestsKnownAlready`, `possibleGuestDuplicates` aus `apps/api/src/known-people.ts`                  |
| Wer ein Recht für einen Bereich hat             | `access.holders(permission, target)`                                                                |
| Jemanden für ein Angebot anmelden               | `RegistrationDialog.vue`, Fragen je Person mit `RegistrationAnswers.vue`                            |

Pflege diese Tabelle, wenn ein neuer gemeinsamer Baustein entsteht.

Weitere Regeln:

- Lege keine zweite Liste an, die von Hand mit einer anderen synchron bleiben muss. Leite sie ab, oder sichere die Gleichheit mit einem Test.
- Reine Regeln ohne Port gehören nach `domain/` des Moduls. Eine Regel, die Web und Server brauchen, liegt einmal in `@gemeinde/contracts`.
- `@gemeinde/foundation` enthält nur technische Grundbausteine ohne Fachbezug.
- Benenne Konstanten statt Zahlen und Zeichenketten zu wiederholen. Zeitspannen schreibst du mit `minutes()`, `hours()` oder `days()`.

### Grenzen für Größe und Komplexität

ESLint prüft für Produktionscode höchstens 400 Zeilen pro Datei, 80 Zeilen pro Funktion, 4 Parameter, Verschachtelungstiefe 4, kognitive Komplexität 15, keine doppelten Funktionen und Zeichenketten und keine verschachtelten Bedingungsausdrücke. Tests dürfen höchstens 800 Zeilen pro Datei haben und warten nie eine feste Zeit.

`scripts/quality/legacy.mjs` listet Dateien, die eine Grenze noch überschreiten. Die Liste schrumpft nur. Ergänze sie nie, sondern teile oder vereinfache den neuen Code. Entferne eine Datei aus der Liste, sobald sie die Grenze einhält. `pnpm quality:config` prüft beides.

`eslint-disable` ist nur mit Begründung im selben Kommentar zulässig (`-- Grund`).

## Architektur

Für Backend-Module gilt der [Architekturumbau](docs/ARCHITEKTUR-UMSTELLUNG.md). Domain-Code verwendet seine eigenen Typen und Foundation. Application nutzt Domain, öffentliche Verträge und eigene Ports. Adapter verdrahten die konkreten Implementierungen am Composition Root. Importiere andere Module über ihren öffentlichen Einstiegspunkt. `pnpm arch:check` prüft das.

Neue Commands folgen dieser Form:

1. Vertragsschema mit Dokumentation (Eingabe, Rechte, Fehlercodes, Transaktionsgrenze) in `packages/contracts/src/<modul>.ts`.
2. Use Case mit der Signatur `(actor, command, port)` in `packages/backend/src/modules/<modul>/application/`. Er prüft Eingabe, Schreibschutz und Rechte selbst und deklariert die Rechte genau einmal.
3. Registrierung mit `operation(schema, handler)` im Operationsprovider des Moduls in `apps/api/src/composition/<modul>.ts`. Der Handler hat die Form `(actor, command)`, reicht den geparsten Command unverändert weiter und baut ihn nicht neu zusammen.
4. Unit-Test des Use Case mit In-Memory-Port und ein REST-Test für den Ablauf.

Prisma-Abfragen laufen im Datenbankkontext des zuständigen Moduls. Verwende für modulübergreifende Lesezugriffe einen vorhandenen Modulvertrag oder trage das Modell in `apps/api/src/database-model-reads.ts` als Lesefreigabe ein. Die fachliche Rechteprüfung und Feldfilterung bleiben im Use Case.

Neue Übergangskanten in `scripts/architecture/` brauchen einen Kommentar mit Begründung und Abbaukriterium.

## Datenbank

- Ändere nie eine bestehende Migration. Erzeuge neue Migrationen mit `pnpm --filter @gemeinde/api exec prisma migrate dev --name <name>`.
- Trage jedes neue Modell im Modellverzeichnis und in der Audit-Richtlinie ein. Ein Test prüft die Vollständigkeit.
- Personendaten müssen endgültig löschbar sein. Ein Modell mit Bezug zu `Person` gehört in `erasableModels` und in die Löschfunktion seines Moduls (`PERSON_ERASURE`). `person-deletion.test.ts` durchsucht die Datenbank nach Resten. Für die Datenauskunft liefert das Modul seine Daten unter `PERSON_DISCLOSURE`. `person-disclosure.test.ts` prüft, dass kein Modell fehlt.
- Beziehungen zwischen Datensätzen bekommen einen Fremdschlüssel, keine ID-Listen in Array-Spalten.

## Oberfläche

- Oberflächentexte stehen in `apps/web/src/i18n.ts` und den dort eingebundenen Dateien unter `apps/web/src/messages/` und werden mit `t()` oder `$t()` verwendet. ESLint `vue/no-bare-strings-in-template` prüft die Templates.
- DTO-Typen im Web kommen benannt aus `apps/web/src/types.ts`, nicht als `z.infer<…>` in Komponenten.
- Verwende die Tokens und Komponentenvorgaben aus `docs/design-system/`. Abstände, Schrift und Farben kommen ausschließlich aus den Tokens. `!important` ist nicht zulässig. `pnpm style:verify` (Stylelint) prüft das.
- Pflege anwendungsspezifische Anpassungen in `apps/web/src/style.css` oder in der jeweils betroffenen Komponente.
- Eine Seite lädt nur die Daten, die sie anzeigt. Teile Seiten mit mehreren Bereichen in Unterseiten oder Komponenten.

## Sprache und Commits

- Bezeichner, Code-Kommentare und Testnamen in Unit-Tests sind englisch. Oberfläche, Fehlermeldungen für Nutzer, Dokumentation und Commit-Nachrichten sind deutsch.
- Commit-Nachrichten stehen im Imperativ und beschreiben die Änderung, zum Beispiel „Schlagworte an Liedern speichern“. Nachrichten wie „Update“ sind nicht zulässig.
- Behebt ein Commit einen Befund aus `docs/FINDINGS.md` oder `docs/CODE-FINDINGS.md`, nennt er die ID und setzt dort den Status.
- Der Pre-Commit-Hook formatiert und prüft die geänderten Dateien. Umgehe ihn nicht mit `--no-verify`.

## Dokumentation

- Ergänze bei jeder für Nutzer sichtbaren Änderung im selben Änderungssatz die passende Seite der VitePress-Dokumentation unter `pages/`. Richte sie an Endnutzer aus. Beschreibe Abläufe, Menübezeichnungen, Berechtigungen und Voraussetzungen so, wie sie in der Oberfläche erscheinen.
- Interne Umbauten ohne sichtbare Wirkung brauchen keine Änderung unter `pages/`.
- Trage jede nennenswerte Änderung im selben Änderungssatz in `pages/changelog.md` ein. Neue Einträge stehen immer unter der Überschrift `## Unreleased`, getrennt nach `### Features`, `### Fehler`, `### Andere Themen` und `### Dependencies` in dieser Reihenfolge. Lass eine Rubrik ohne Einträge weg. Beschreibe die Wirkung aus Sicht der Nutzer oder des Betriebs. Unter `Dependencies` stehen neue, entfernte und aktualisierte Abhängigkeiten sowie geänderte Voraussetzungen für den Betrieb.
- `docs/ARCHITEKTUR-UMSTELLUNG.md` beschreibt Prinzipien, Grenzen und Entscheidungen. Details einzelner Commands stehen am Vertragsschema.

## Branches und Pull Requests

1. Arbeite nie direkt auf `master`. Lege für jede Änderung einen Branch an und öffne einen Pull Request.
2. Warte nach dem Öffnen fünf Minuten. Prüfe dann für den letzten Commit Reviews, Inline-Kommentare, offene Review-Threads, Bot-Kommentare und die Checks.
3. Prüfe jeden Befund am Code. Behebe berechtigte Befunde, führe die passenden Prüfungen aus und pushe auf denselben Pull Request. Begründe im Thread, warum ein Befund nicht zutrifft. Übergehe keinen Befund stillschweigend.
4. Warte nach jedem Push wieder fünf Minuten und prüfe erneut. Läuft ein Review noch, prüfe nach weiteren fünf Minuten.
5. Wiederhole das höchstens dreimal. Danach berichtest du den Stand mit Link und offenen Punkten und fragst nach dem weiteren Vorgehen.
6. Melde Erfolg nur, wenn keine berechtigten Befunde offen sind und kein Review mehr läuft. Nenne den Link und das Ergebnis. Ist nach fünf Minuten kein automatisches Review eingegangen, sage das ausdrücklich. Lassen sich Reviews nicht abrufen, melde das als Hindernis.
