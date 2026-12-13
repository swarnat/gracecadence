# Prüfbericht: Codequalität, DRY, KISS und Regeln für KI-Agenten

Stand: 12.12.2026. Grundlage ist Commit `4814629` auf `master`.

Dieser Bericht ergänzt den [Prüfbericht zu Fehlern und Sicherheit](FINDINGS.md). Die Wartbarkeitsbefunde `W-01` bis `W-20` aus diesem Bericht werden hier nicht neu beschrieben. Ist einer noch offen, steht der aktuelle Stand in der Tabelle [Bekannte Befunde](#stand-der-bekannten-befunde-w-xx). Neue Befunde tragen die Kennung `C-xx` für Code und `H-xx` für die Regeln der KI-Agenten (Harness).

## Vorgehen

- Gelesen wurden `apps/api/src` mit den Adaptern unter `infrastructure/`, `packages/backend`, `packages/contracts`, `packages/shared`, `packages/foundation`, `apps/web/src`, alle Tests, die Skripte unter `scripts/`, die CI und die Konfigurationen.
- Zählungen stammen aus `grep` und einem AST-Scan. Jede Fundstelle wurde am Code gegengeprüft.
- Ergebnis der vorhandenen Prüfungen:
  - `pnpm knip` läuft ohne Befund.
  - `pnpm arch:verify` läuft ohne Befund.
  - `pnpm lint:verify` **schlägt fehl**. Prettier bemängelt `AGENTS.md` (siehe H-01).

## Ursachen

Die Einzelbefunde haben wenige gemeinsame Ursachen. An ihnen setzen die Gegenmaßnahmen an.

1. **Die Prüfungen messen keine Größe und keine Duplikate.** Aktiv sind nur `sonarjs/cognitive-complexity` (25), `no-identical-conditions` und `no-identical-expressions`. Dateien mit über 1.000 Zeilen, Funktionen mit 20 Parametern und 44 kopierte Blöcke bleiben deshalb grün.
2. **Vorhandene Hilfen werden nicht gefunden.** Es gibt bereits einen Validierungshelfer (`accounts/application/input.ts`), `useTask()` im Web und `date.ts`. Andere Module bauen dieselbe Logik trotzdem neu. Keine Regel verlangt, vor dem Schreiben nach einer vorhandenen Lösung zu suchen.
3. **Parallele Listen werden von Hand synchron gehalten.** Dazu gehören:
   - Rechte in `@Require`, in der Registry und im Use Case,
   - `options[n]`,
   - Audit-Projektionen in `database.ts`,
   - Fehlerstatus und Fehlertexte in `http.ts`.

   Jede neue Funktion verlangt Änderungen an vielen Stellen (Shotgun Surgery). Am letzten Liedcommit ist das gut zu sehen: 31 Dateien, darunter die zentrale `database.ts`.
4. **`packages/shared` ist ein Sammelbecken geworden.** Was keinen klaren Ort hat, landet dort: Schemas, Rechtegruppen, Seed-Daten und UI-Labels.
5. **Regeln stehen nur als Prosa in `AGENTS.md`.** Kein Hook und keine Prüfung setzt sie durch. Mehrere Vorgaben werden deshalb bereits verletzt, zum Beispiel das Designsystem, i18n und der PR-Ablauf.

## Übersicht

| ID   | Schwere | Bereich      | Kurzbeschreibung                                                                         | Status |
| ---- | ------- | ------------ | ---------------------------------------------------------------------------------------- | ------ |
| C-01 | hoch    | Backend      | Eingabeprüfung und Simulationssperre 44- bzw. 18-mal kopiert und doppelt ausgeführt       | behoben: `parseInput`, `assertWritable` und Standardfehler aus `foundation`; ESLint verbietet `.issues` in Use Cases. Bewusst so belassen: Registry und Use Case parsen beide, weil Worker und andere Module Use Cases ohne Registry aufrufen (AGENTS.md); `agenda.reassign-person` behält seine eigene Meldung für die interne Umbuchung |
| C-02 | hoch    | Backend      | `Database` kennt Modulwissen; Audit-Regeln auf drei Mechanismen verteilt                  | behoben: Audit-Richtlinie pro Modell mit dmmf-Test, Roh-SQL in Lied- und Ablaufadapter, `retryableConflicts` |
| C-03 | hoch    | API          | `Mail` ist eine God-Klasse für SMTP, Jobs und Dienstplanungslogik                         | behoben: `JobQueue`, `MailTransport`, `MailOutbox`; Dienstplanungstexte im Dienstplanungsadapter; Stapel von 10 Mails mit Einzelabschluss |
| C-04 | hoch    | API/Backend  | Durchreich-Kette: Command-Name steht 4- bis 5-mal pro Aktion im Code                      | behoben: `operation(schema, handler)` reicht den geparsten Command unverändert an den Use Case; keine Namens-Neubauten und Durchreich-Schnittstellen mehr |
| C-05 | hoch    | Web          | `AdminPage.vue` (1.053 Zeilen) mit neun Bereichen und kopierter Anlege-/Speicherlogik    | behoben |
| C-06 | hoch    | Tests        | Test-Hilfsfunktionen in API- und E2E-Tests kopiert statt geteilt                          | behoben |
| C-07 | hoch    | Tooling      | Keine Grenzen für Größe, Parameter und Duplikate; keine Mindest-Coverage                  | behoben: Grenzen in ESLint, Altlastenliste leer, jscpd und Coverage-Schwellen. Bewusst nicht: `no-magic-numbers` (zu viele Fehlalarme bei Schemas und Tests; `no-duplicate-string` und die Zeitspannen-Regel decken den Kern ab) |
| C-08 | mittel  | Backend      | Fehler nach dem Commit (`afterCommit`) brechen folgende Effekte ab                        | behoben: Effekte einzeln mit Protokoll, `transactionPolicy`, `prismaErrorCodes` |
| C-09 | mittel  | API          | Uneinheitliche Fehlertypen und Fehlerformate                                              | behoben: Controller und `security.ts` werfen `UseCaseError`; ESLint verbietet Nest-Exceptions in `apps/api/src` außer `http.ts` |
| C-10 | mittel  | API          | Rate-Limits, Uploads und Session-Cookie mit Magic Values und Kopien                       | behoben: benannte Profile in `rate-limits.ts` mit `limited()`, `singleFileUpload`/`@RequiredFile` in `upload.ts`, `ApiSession()`; ESLint verbietet den Cookienamen außerhalb von `config.ts` |
| C-11 | mittel  | API          | Controller-Parameter von Hand typisiert, nicht aus dem Vertrag abgeleitet                 | behoben: `Input<typeof schema>`; ESLint verbietet Typliterale an `@Input`-Parametern |
| C-12 | mittel  | API          | Uneinheitliche Handler- und Use-Case-Signaturen                                           | behoben: jeder Handler hat die Form `(actor, command)`, Adapter exportieren Pfeil-Eigenschaften ohne `.bind()` |
| C-13 | mittel  | API          | `app.ts` mischt Composition Root und HTTP-Setup; globaler Zustand in `queries.ts`         | behoben: Provider pro Modul in `composition/`, Nebenwirkungen als Lifecycle-Hooks, `AssignmentStreamService` statt globaler Map |
| C-14 | mittel  | Pakete       | `packages/shared` ist keine Kompatibilitätsfassade mehr, sondern ein Sammelbecken         | behoben: `packages/shared` aufgelöst; Schemas und Rechtegruppen in `@gemeinde/contracts`, Startbündel in `apps/api/src/default-bundles.ts`, Farben und Stufenbeschriftungen im Web; dependency-cruiser `no-shared-package` |
| C-15 | mittel  | Backend      | Zeit-, Zeitraum- und Paginierungslogik mehrfach neu gebaut                                | weitgehend behoben: Zeiträume, Dauer, Kalendertag und Paginierung aus `foundation`, kein `new Date()` in `packages/backend`. Offen mit Grund: `Clock` ist in den Adaptern von `apps/api` noch nicht verdrahtet (eigener Umbau mit pg-boss-Jobs) |
| C-16 | mittel  | Backend      | `public.ts` exportiert 20 ungenutzte Interna; knip erkennt das nicht                     | behoben: Exporte entfernt; knip prüft `public.ts` mit `includeEntryExports` |
| C-17 | mittel  | Backend      | God-Factories und 18 Funktionen mit fünf oder mehr Parametern                             | behoben: `createCommands`/`createQueries` nehmen ein Objekt, `max-params` 4 ohne Ausnahme. Bekannte Restschuld: fünf Adapter-Factories erhalten ihre Nest-Abhängigkeiten als Rest-Tupel (`useFactory`-Reihenfolge) |
| C-18 | mittel  | Lieder       | Liedfunktion (HEAD): Regeln in Application, Duplikate, Tags ohne Fremdschlüssel          | behoben: Schlagworte in `SongTagAssignment`, Spalte `Song.tagIds` per Migration entfernt |
| C-19 | mittel  | Web          | Simulations- und Rechteprüfungen im Web 36-mal bzw. dreifach von Hand                     | behoben: Rechtegruppen in `@gemeinde/contracts/access`, Navigation nutzt `session.hasAny` |
| C-20 | mittel  | Web          | Schutz vor veralteten Antworten 9-mal in 4 Varianten                                      | behoben |
| C-21 | mittel  | Web          | Abweichungen vom Designsystem: `!important`, Rohwerte, `window.confirm`, Knopfreihenfolge | behoben |
| C-22 | mittel  | Web          | Datumsformatierung an `date.ts` vorbei                                                    | behoben |
| C-23 | mittel  | Tests        | `api.test.ts`: 5.474 Zeilen, ein `describe`, Tests mit bis zu 596 Zeilen                  | behoben: `api.test.ts` nach Fachbereichen geteilt, größte Testdatei 617 Zeilen, ESLint-Grenze 800 Zeilen |
| C-24 | mittel  | Tests        | Feste Wartezeiten und Abhängigkeit vom echten Datum                                       | weitgehend behoben: keine festen Wartezeiten, Datumshelfer in `apps/api/test/support/dates.ts` statt Millisekunden-Rechnung, Kalender-E2E wartet auf das Ende des Ladens. Bewusst nicht: Testuhr per Umgebungsvariable (braucht die `Clock`-Verdrahtung aus C-15) |
| C-25 | mittel  | CI           | CI kopiert Skriptlogik und hängt von Nebenwirkungen früherer Schritte ab                  | behoben: CI ruft nur Paketskripte auf; `config.test.mjs` prüft das |
| C-26 | niedrig | Backend      | Uneinheitliche Fehlermeldungen (`"Forbidden"` 13-mal, 71 Kopien „nicht gefunden“)       | behoben: `UseCaseError.forbidden/notFound` mit Standardtexten; ESLint-Wächter für Backend und Adapter |
| C-27 | niedrig | Backend      | Typ-Casts verdecken Fehler (`as Permission[]`, `Object.keys(...) as`)                     | behoben: `satisfies` und `keysOf`; Rest mit Grund: zwei `Object.keys(...) as [...]` für `z.enum` in `contracts` (zod verlangt ein Tupel) |
| C-28 | niedrig | API          | Pseudo-Commands, tote Parameter und doppelte Funktionsnamen in der Registry               | behoben: Pseudo-Commands sind Methodenaufrufe, ein Name pro Funktion; ein Test prüft alle versionierten Namen in `apps/api/src` |
| C-29 | niedrig | Pakete       | Fachregel `agendaTimeline` in `foundation`; Status-Enums ohne Abgleich                    | behoben: `agendaTimeline` in `contracts`, Status-Abgleich per `expectTypeOf` für Buchungen und Dienstpositionen |
| C-30 | niedrig | Tests        | Tests nach Meilensteinen benannt, Aufrufzählungen statt Ergebnisse geprüft                | behoben: Dateien nach Fachbereich benannt (`series-date-reconciliation.test.ts`), Unit-Testnamen englisch, Absage- und Ablauf-Tests prüfen den Endzustand. Bewusst ohne Regel gegen `toHaveBeenCalledTimes`: Cache- und Wiederholungstests prüfen dort die Aufrufzahl als Verhalten |
| C-31 | niedrig | Tooling      | Mehrfache Builds, Versionsdrift, Playwright ohne CI-Schutz                                | teilweise: Versionskatalog mit Drift-Test, `forbidOnly`/`allowOnly` in CI. Offen mit Grund: inkrementeller Build (`tsc -b`) und Entdoppelung der CI-Builds sind ein eigener Umbau |
| H-01 | hoch    | Harness      | `AGENTS.md` ist nicht formatiert; `lint:verify` auf `master` rot                          | behoben |
| H-02 | hoch    | Harness      | Keine Definition of Done mit Prüfbefehlen                                                 | behoben: Abschnitt „Abschluss einer Änderung“ |
| H-03 | hoch    | Harness      | Keine Regeln für Wiederverwendung, Größe und Duplikate                                    | behoben: Bausteintabelle und Größengrenzen in AGENTS.md |
| H-04 | hoch    | Harness      | Regeln werden nicht maschinell durchgesetzt (keine Hooks)                                 | behoben: Pre-Commit-Hook (lint-staged) und PostToolUse-Hook für Agenten. Ohne Prüfung bleiben Commit-Format, Branch-Pflicht und unveränderte Migrationen |
| H-05 | mittel  | Harness      | PR-Regel ohne Branch-Pflicht und ohne Abbruchgrenze; Feature direkt auf `master`          | behoben |
| H-06 | mittel  | Harness      | Dokumentationspflicht zu breit und als wachsende Prosa angelegt                           | behoben |
| H-07 | mittel  | Harness      | Fehlende Regeln zu i18n, generierten Dateien, Migrationen und Commit-Nachrichten          | behoben |
| H-08 | niedrig | Harness      | Übergangskanten ohne Regel für neue Kanten; Befundpflege ungeregelt                       | behoben als Regel; die Begründung der bestehenden Kanten steht unter W-05 aus |

## Querschnitt Backend

### C-01: Eingabeprüfung und Simulationssperre kopiert und doppelt ausgeführt

- **Ort:**
  - Der Block `safeParse` → `parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig."` steht 42- bis 44-mal in `packages/backend/src/modules/**`. Beispiele: `groups/application/commands.ts:118-123`, `:172-177`, `:227-232`, `songs/application/song-details.ts:68-73`, `songs/application/use-cases.ts:58-63`.
  - Ein passender Helfer existiert bereits in `accounts/application/input.ts:3`. Die anderen 12 Module nutzen ihn nicht.
  - `apps/api/src/command-registry.ts:17-22` parst denselben Command schon vor dem Use Case.
  - Die Simulationssperre steht in `security.ts:56-59`, `commands.ts:672-677` und 16 Use Cases. `assertWritable` ist dreimal implementiert (`event-data/application/commands.ts:30`, `groups/application/commands.ts:103`, `events/application/standalone-appointments.ts:47`), dazu `writable` in `resources/application/resources.ts:97`.
  - „Für diese Aktion fehlt die Berechtigung.“ steht 33-mal im Code.
- **Prinzip:** DRY. Kopien laufen auseinander, sobald eine davon angepasst wird.
- **Behebung:** `parseInput(schema, value)`, `assertWritable(actor)` und die Standardfehler aus C-26 nach `@gemeinde/foundation` verschieben. Pro Command nur einmal parsen. Entweder parst die Registry und der Use Case erhält einen typisierten Command, oder der Use Case parst und die Registry nicht.
- **Vorbeugung:**
  - ESLint `no-restricted-syntax` gegen `MemberExpression[property.name="issues"]` und `CallExpression[callee.property.name="safeParse"]` in `packages/backend/src/modules/**/application/**`, ausgenommen den Helfer.
  - `sonarjs/no-duplicate-string` mit Schwelle 3 für `apps/api/src` und `packages/backend/src`.
  - jscpd in der CI (C-07).
  - Regel in `AGENTS.md` zur Suche nach vorhandenen Hilfen (H-03).

### C-02: `Database` kennt Modulwissen; Audit-Regeln auf drei Mechanismen verteilt

- **Ort:** `apps/api/src/database.ts`.
  - Der Callback `$allOperations` (`:135-240`) umfasst über 100 Zeilen.
  - Die Audit-Projektion pro Modell ist eine verschachtelte Ternary-Kette für `DocumentFile`, `Song` und `SongArrangement` (`:164-191`). Der Liedcommit musste deshalb die zentrale Datenbankklasse ändern.
  - Die geschützten Felder liegen in zwei weiteren Listen: `secrets` (`:53-60`) und `customDataSecrets` (`:62-69`).
  - Das Dateneigentum liegt getrennt in `database-model-owners.ts`.
  - Modulwissen in der zentralen Klasse:
    - der Constraint-Name `Booking_confirmed_resource_period_excl` zusammen mit `owner === "events"` (`:419-422`),
    - Lied-SQL in `searchSongIndex` (`:310-349`),
    - Ablauf-SQL in `agendaIdsForPerson` (`:298`).

    Laut [Architekturumbau](ARCHITEKTUR-UMSTELLUNG.md) gehört `searchSongIndex` zum Liedadapter.
  - Kopien:
    - der BigInt-Replacer dreimal (`:77`, `:216`, `:219`),
    - die Meldung „Raw database writes …“ dreimal (`:110`, `:115`, `:130`),
    - die Ableitung des Delegate-Namens zweimal (`database.ts:90`, `database-model-owners.ts:94`).
- **Risiko:** Die Schwärzung im Audit arbeitet mit einer Sperrliste. Eine neue geheime Spalte landet deshalb im Klartext im Audit-Protokoll, solange niemand sie in `database.ts` nachträgt.
- **Prinzip:** SRP, Open/Closed, KISS.
- **Behebung:**
  - Eine Audit-Richtlinie pro Modell neben dem Modellverzeichnis anlegen, zum Beispiel `auditPolicy: Record<Prisma.ModelName, { select?: …; redact?: readonly string[] }>`. Mit `satisfies` muss jedes Modell genau einen Eintrag haben.
  - Roh-SQL in die Adapter der Module verschieben.
  - Retry-fähige Konflikte über die Module registrieren.
  - Den Hook in `classifyOperation()` und `auditWrite()` teilen.
- **Vorbeugung:**
  - Ein Unit-Test gleicht `Prisma.dmmf` mit der Richtlinie ab: jedes Modell hat einen Eintrag, und jedes Feld vom Typ `Json` oder `Bytes` und jedes Feld mit `secret`, `token`, `hash` oder `digest` im Namen ist bewusst eingestuft.
  - `sonarjs/no-nested-conditional`.
  - `max-lines-per-function` (C-07).

### C-03: `Mail` ist eine God-Klasse

- **Ort:** `apps/api/src/mail.ts` (439 Zeilen). Die Klasse vereint mehrere Zuständigkeiten:
  - SMTP,
  - pg-boss für Mails, Erinnerungen, Tauschfristen und Serien (`:135`, `:181-213`),
  - Dienstplanungstexte und eine Prisma-Abfrage auf `assignmentAttempt` (`:258-285`, `:373-416`).

  Einzelheiten:
  - `retryLimit: 5` steht viermal als Literal, obwohl `MAIL_RETRY_LIMIT` existiert.
  - Der Queue-Name `gemeinde-calendar-series` (`:182`) und die Präfixe `reminder:` und `message:` (`:326`, `:428`) sind lose Strings.
  - `boss.on("error", () => …)` verwirft das Fehlerobjekt (`:123-125`).
  - `JSON.parse(...) as Message` läuft ohne Validierung (`:318-320`).
- **Prinzip:** SRP. Fachlogik der Dienstplanung liegt im Transportadapter.
- **Behebung:** Die Klasse in `JobQueue`, `MailTransport` und `MailOutbox` teilen. Die Dienstplanungstexte gehören in das Modul `service-planning` und werden über die Mailarten registriert. Für `Message` ein zod-Schema anlegen. Den Fehler protokollieren.
- **Vorbeugung:**
  - `max-lines` (C-07).
  - Eine dependency-cruiser-Regel: Dateien direkt unter `apps/api/src/*.ts` außer `database.ts` dürfen `@prisma/client` nicht als Wert importieren.

### C-04: Durchreich-Kette pro Command

- **Ort am Beispiel `songs.tags.list.v1`:**
  1. Der Controller baut den Command (`songs.controller.ts:57`).
  2. Die Registry parst ihn und zerlegt ihn in `songs.tags(actor)` (`queries.ts:465-468`).
  3. Das Interface `song-use-cases.ts:41-58` reicht nur durch.
  4. Der Adapter baut den Command neu zusammen (`infrastructure/songs/use-cases.ts:50`, analog `:56`).
  5. Der Use Case ignoriert ihn (`song-details.ts:86`, Parameter `_query`).

  Der Name steht so 4- bis 5-mal als String im Code. Über alle Module gibt es 45 `Symbol(...)`-Tokens für solche Zwischenschichten.
- **Prinzip:** KISS. Jede Schicht ohne eigene Aufgabe ist eine weitere Stelle, die bei jeder Änderung mitgepflegt werden muss.
- **Behebung:** Die Registry ruft den Use Case direkt mit dem geparsten Command auf: `(ctx, cmd) => useCase(actorFor(ctx), cmd)`. Reine Durchreich-Interfaces wie `SongUseCases` entfallen.
- **Vorbeugung:**
  - Command-Vorlage in `AGENTS.md` (H-03).
  - ESLint `no-restricted-syntax` gegen Objektliterale mit `name: /\.v\d+$/` in `apps/api/src/infrastructure/**`.

### C-08: Fehler nach dem Commit brechen folgende Effekte ab

- **Ort:** `database.ts:434`: `for (const effect of state?.afterCommit ?? []) effect();` läuft ohne `try`. Wirft ein Effekt, entfallen die folgenden. Der Aufrufer erhält einen Fehler, obwohl die Transaktion bereits gespeichert ist.
- **Magic Values:** `attempt >= 4`, `15 * (attempt + 1)`, `timeout: 30000` und `"P2034"` (`:416-430`). `"P2034"` steht zusätzlich in `http.ts:308`.
- **Behebung:** Jeden Effekt einzeln in `try/catch` ausführen und den Fehler protokollieren. Die Werte in eine Konstante `transactionPolicy` und eine gemeinsame `prismaErrorCodes` verschieben.
- **Vorbeugung:** Ein Unit-Test prüft: Ein werfender Effekt blockiert weder die anderen Effekte noch das Ergebnis.

### C-15: Zeit-, Zeitraum- und Paginierungslogik mehrfach neu gebaut

- **Ort:**
  - „Ende nach Beginn“ dreimal: `resources/domain/booking.ts:6`, `groups/domain/membership.ts:37`, `events/domain/schedule.ts:19`.
  - Die Grenze von 93 Tagen zweimal mit unterschiedlicher Rechnung: `events/domain/calendar-period.ts:7`, `resources/application/resources.ts:174`.
  - `dayLength = 86400000` zweimal: `events/domain/recurrence.ts:27`, `events/application/series.ts:66`.
  - Rohe Millisekunden an etwa 20 Stellen.
  - Ein Berlin-Formatter zweimal: `recurrence.ts:18`, `apps/api/src/primitives.ts:22`.
  - `resources.ts:122` ruft `new Date()` direkt auf. In derselben Datei bekommt `:145` die Zeit über `now` übergeben.
  - Paginierung: Songs mit 30 bzw. 31 als Magic Number im Adapter (`infrastructure/songs/catalog.ts:35-55`). Event-Data mit Prisma-Begriffen `skip`/`take` im Port (`event-data/application/queries.ts:125-141`).
- **Behebung:**
  - In `foundation` anlegen: `Period.of(start, end, { maxDays })`, Dauer-Hilfen wie `days(n)`, `berlinDate()` und einen Clock-Port, den der Architekturumbau ohnehin vorsieht.
  - Paginierung: `page(query, size)` liefert `{ offset, limit }`, `slicePage(rows, size)` liefert `{ items, hasMore }`.
- **Vorbeugung:**
  - `no-magic-numbers` mit `ignore: [0, 1, -1]` für `packages/backend/src` und `apps/api/src`.
  - `no-restricted-syntax` gegen `NewExpression[callee.name="Date"][arguments.length=0]` in `packages/backend`.
  - `no-restricted-syntax` gegen die Schlüssel `skip`, `take` und `orderBy` in `packages/backend`.

### C-16: `public.ts` exportiert ungenutzte Interna

- **Ort:** 20 Exporte werden außerhalb des eigenen Moduls nirgends genutzt. Beispiele:
  - `service-planning/public.ts:61,63` (`swapApproval`, `swapResponse`, beide aus der Domain),
  - `resources/public.ts:4` (`bookingDecision`),
  - `AgendaWritePort`, `SongToStore`, `SongDetailsToStore`, `AccountPorts`.

  knip meldet sie nicht, weil `knip.jsonc` alle `src/modules/*/public.ts` als Einstiegspunkt führt.
- **Behebung:** Die Exporte entfernen.
- **Vorbeugung:**
  - In `knip.jsonc` für `packages/backend` `includeEntryExports: true` setzen.
  - Eine dependency-cruiser-Regel: `public.ts` darf nur ausdrücklich freigegebene Domain-Dateien exportieren.

### C-17: God-Factories und lange Parameterlisten

- **Ort:**
  - `infrastructure/events/event-commands.ts:192` (`createEventCommands`): 11 Parameter, 304 Zeilen.
  - `events/application/event-commands.ts:173` (`applyScheduleChange`): 7 Parameter, darunter das Flag `reconfirm`.
  - `infrastructure/resources/resources.ts:281`: 239 Zeilen.
  - `infrastructure/service-planning/queries.ts:23`: 218 Zeilen.
  - `accounts/application/account-links.ts:36`: 205 Zeilen.
  - Insgesamt 18 Funktionen mit fünf oder mehr Parametern.
  - Dazu bekannt aus W-08: `createCommands` hat 20 Parameter, `createQueries` 21.
- **Behebung:** Abhängigkeiten als Objekt übergeben (`deps: { db, mail, … }`). Factories pro Command teilen. Flag-Parameter durch ein Optionsobjekt oder eigene Funktionen ersetzen.
- **Vorbeugung:** `max-params: 4` und `max-lines-per-function: 120` (C-07).

### C-26: Uneinheitliche Fehlermeldungen

- **Ort:**
  - Das englische `"Forbidden"` steht 13-mal, zum Beispiel in `agenda/application/read-agenda.ts:182-229` und `event-data/application/queries.ts:131`.
  - „Eintrag nicht gefunden.“ steht 71-mal.
  - Lokale Helfer `forbidden` und `missing` gibt es in fünf Dateien.
- **Behebung:** Factory-Methoden `UseCaseError.forbidden()` und `UseCaseError.notFound()` mit deutschen Standardtexten in `foundation`.
- **Vorbeugung:** ESLint `no-restricted-syntax` gegen `NewExpression[callee.name="UseCaseError"]` mit `"forbidden"` oder `"not_found"` als erstem Argument.

### C-27: Typ-Casts verdecken Fehler

- **Ort:**
  - `shared/src/permissions.ts:91,109,123` mit `[...] as Permission[]`. Ein Tippfehler im Rechtenamen kompiliert trotzdem.
  - Ein gecastetes Objektliteral in `infrastructure/events/event-commands.ts:373`.
  - `Object.keys(...) as …` in `people/application/queries.ts:21`, `import-people.ts:41` und `access/application/resolve-effective.ts:12`, dazu fünfmal im Web.
  - `event.target as HTML…Element` zehnmal im Web.
- **Behebung:**
  - `satisfies readonly Permission[]` statt Cast.
  - Ein typisierter Helfer `keysOf()` in `foundation`.
  - Im Web `v-model` oder typisierte Handler.
- **Vorbeugung:** `@typescript-eslint/consistent-type-assertions` mit `objectLiteralTypeAssertions: "never"`. Dazu `no-restricted-syntax` gegen `TSAsExpression` auf `Object.keys(...)`.

## API-Adapter

### C-09: Uneinheitliche Fehlertypen und Fehlerformate

- **Ort:**
  - Nest-HTTP-Exceptions in `access.ts:59`, `security.ts:48-142` und `songs.controller.ts:172,278`, an anderer Stelle `UseCaseError`.
  - `parseInput` (`http.ts:210-216`) liefert `details[]`. Die Registry liefert nur die erste Meldung.
  - `rate_limited` liefert einen String statt eines Objekts (`http.ts:280-282`).
  - Nur `conflict` hat ein Feld `code` (`:289`).
  - Die Maps `statuses` und `labels` (`http.ts:259-278`) werden parallel von Hand gepflegt.
- **Behebung:**
  - Eine einzige Map `{ [code]: { status, label } }` für Status und Text.
  - Ein Fehlerformat mit `details` für beide Validierungswege.
  - Außerhalb von `http.ts` und `security.ts` nur `UseCaseError` werfen.
- **Vorbeugung:**
  - `no-restricted-imports` für die `*Exception`-Klassen aus `@nestjs/common` in Controllern und `access.ts`.
  - Ein Snapshot-Test der Fehlerantwort für jeden Code.

### C-10: Rate-Limits, Uploads und Session-Cookie mit Magic Values und Kopien

- **Rate-Limits:**
  - Sechs Aufrufstellen: `queries.ts:543,552,564,591` und `credential-commands.ts:35,82`.
  - Zwei davon mit dem Literal `120, 60000`.
  - Die Schlüsselpräfixe sind lose Strings.
  - `context.ip ?? ""` legt alle Anfragen ohne IP in einen gemeinsamen Bucket.
- **Uploads:**
  - Drei Konfigurationen von `FileFieldsInterceptor`: `songs.controller.ts:149-156` und `:253-260` sind fast gleich, `documents.controller.ts:44-108` hat einen eigenen Stream.
  - `files?.file?.[0]` mit `BadRequestException` steht zweimal.
  - Die Texte „3 MiB“ und „15 MiB“ (`documents.controller.ts:70-72`) sind von den Limits in `dto` entkoppelt.
- **Cookie:** `@ApiCookieAuth("gemeinde_session")` steht in 12 Controllern. Nur `auth.controller.ts:33` nutzt `COOKIE` aus `config.ts:7`.
- **Behebung:**
  - Benannte Profile `rateLimits = { publicFile, link, … }` und eine Hülle `limited(profile, key, handler)`.
  - `singleFileUpload({ field, limit })` und `@RequiredFile("file")`. Den Meldungstext aus dem Limit formatieren.
  - Einen Decorator `ApiSession()`.
- **Vorbeugung:** `no-magic-numbers` und `sonarjs/no-duplicate-string`. Dazu `no-restricted-syntax` gegen das Literal `"gemeinde_session"` außerhalb von `config.ts`.

### C-11: Controller-Parameter nicht aus dem Vertrag abgeleitet

- **Ort:** 112 Parameter mit `@Input(...)` sind von Hand typisiert, zum Beispiel `{ id }: { id: string }` 21-mal in `planning.controller.ts` und 11-mal in `people.controller.ts`. Nur 81 nutzen `z.infer`. Ändert sich das Schema in `@Contract`, bleibt der Typ unbemerkt falsch.
- **Behebung:** Ein Helfer `Input<typeof contract>`, mindestens aber `z.infer<typeof schema>`.
- **Vorbeugung:** `no-restricted-syntax` gegen `TSTypeLiteral` als Typ eines `@Input`-Parameters.

### C-12: Uneinheitliche Handler- und Use-Case-Signaturen

- **Ort:**
  - `commands.ts` hat 78-mal `.bind()` und 26 Arrow-Funktionen, `queries.ts` 70 Arrow-Funktionen.
  - Die Reihenfolge ist teils `(command, actor)` statt `(actor, command)`: `commands.ts:661,666,671` und `queries.ts:448,519`.
  - Manche Use Cases nehmen positionale Parameter mit optionaler ID am Ende, zum Beispiel `availability.save(actor, personId, input, absenceId)`.
- **Behebung:** Eine verbindliche Signatur `useCase(actor, command)`.
- **Vorbeugung:**
  - `max-params: 3` für `packages/backend/src/**/application/**`.
  - Command-Vorlage in `AGENTS.md` (H-03).

### C-13: `app.ts` mischt Aufgaben; globaler Zustand in `queries.ts`

- **`app.ts` (617 Zeilen)** vereint:
  - DI-Verdrahtung,
  - Security-Header (`:516-543`),
  - SPA-Fallback (`:600-612`),
  - Swagger und HSTS.

  Weitere Punkte:
  - Die Pfad-Regex für `/api` und `/health` steht doppelt (`:538`, `:602`).
  - `process.env.NODE_ENV` umgeht `AppConfig` (`:592`), ebenso `seed.ts:51-60`. Dort wird `PASSWORD_MIN_LENGTH` ein zweites Mal geparst.
  - Die Version `"0.2.0"` ist hart kodiert (`:559`).
  - Einige Provider existieren nur für Nebenwirkungen und geben `true` zurück (`:194`).
- **`queries.ts:63-94`** hält eine modulweite, veränderliche Map `openStreams`, dazu `streamsPerAccount = 5` und `timer(300000)`. Der Rechte-Cache in `access.ts:295-296` nutzt die Magic Values `1000` und `5000`.
- **Behebung:**
  - `app.module.ts`, `http-hardening.ts` und `spa.ts` trennen.
  - Die Version aus `package.json` lesen.
  - Die Nebenwirkungs-Provider durch `onApplicationBootstrap` ersetzen.
  - Einen injizierbaren `AssignmentStreamService` bauen.
- **Vorbeugung:**
  - `max-lines` (C-07).
  - `n/no-process-env` mit Ausnahme von `config.ts`.
  - `eslint-comments/require-description` für jedes `eslint-disable`.

### C-28: Pseudo-Commands, tote Parameter und doppelte Namen

- **Ort:**
  - `{ name: "accounts.check-session.v1" }`, `"accounts.resolve-session.v1"`, `"accounts.simulate-account.v1"` und `"access.resolve-effective.v1"` (`queries.ts:74`, `security.ts:45,64,133`, `access.ts:261`) sind nicht registriert. Die Objekte täuschen einen versionierten Vertrag vor.
  - `Require(…, scopeResolver = () => ({}))` (`http.ts:85-88`): Kein Aufrufer übergibt den zweiten Parameter.
  - Der Metadatentyp steht in `security.ts:72-78` ein zweites Mal.
  - `command-registry.ts:67-70` exportiert Aliase. `registerCommand` und `registerOperation` sowie `createCommandRegistry` und `createOperationRegistry` meinen jeweils dieselbe Funktion.
- **Behebung:** Interne Methoden ohne Command-Objekt aufrufen. Den toten Parameter entfernen. Pro Funktion einen Namen verwenden.
- **Vorbeugung:** Ein Test prüft: Jedes Literal `*.v1` in `apps/api/src` ist in einer Registry eingetragen.

## Pakete und Lieder

### C-14: `packages/shared` als Sammelbecken

- **Ort:**
  - `shared/src/contracts.ts` hat 387 Zeilen. Etwa 20 Schemas gibt es nur dort, nicht in `contracts`, zum Beispiel `eventItem`, `service`, `position`, `positionState`, `eventDetail`, `agendaResult` und `idParam`.
  - Rechtegruppen liegen teils in `shared/src/permissions.ts:21-43`, teils in `contracts`.
  - In `shared` liegen außerdem Seed-Daten (`defaultBundles`) und UI-Labels (`fieldLevels`).
  - Sieben Adapterdateien und `command-registry.ts` importieren aus `shared`.
  - Der Liedcommit hat drei weitere Re-Exports ergänzt.
  - dependency-cruiser regelt `shared` nicht.
- **Prinzip:** Der Architekturumbau beschreibt `shared` als Übergangsfassade. Tatsächlich wächst es weiter.
- **Behebung:**
  - Antwortschemas nach `contracts/<modul>.ts` verschieben, ebenso die Rechtegruppen.
  - `defaultBundles` nach `seed` bzw. `access` verschieben, `fieldLevels` ins Web.
  - Danach `shared` auflösen.
- **Vorbeugung:**
  - Eine dependency-cruiser-Regel verbietet `packages/backend` und `apps/api/src/infrastructure` den Import aus `packages/shared`.
  - Eine Konfigurationsprüfung erlaubt in `shared` keine neuen `export const … = z.`.

### C-18: Liedfunktion (Commit `4814629`)

- **Ort:**
  - Die Normalisierung `songTagKey` (`song-details.ts:28-31`) steht teilweise noch einmal in `normalizeSongTags` (`:39`) und komplett im Web als `tagKey` (`SongDetails.vue:33-34`).
  - `songSelectLink` und die Normalisierung sind reine Regeln, liegen aber in `application/` statt in `domain/`.
  - `songSelectBase` (`:18`) wiederholt Hostwissen aus `contracts/songs.ts:35`.
  - Der Typ `Actor` ist doppelt definiert: `song-details.ts:11`, `use-cases.ts:22`.
  - Die Bearbeitung nutzt die Fähigkeit `canImport`, im Web als `:writable="canImport"`.
  - `usedSongTags` lädt die `tagIds` aller Lieder (`catalog.ts:60-69`).
  - `Song.tagIds String[]` hat keinen Fremdschlüssel (`schema.prisma:612`). Verwaiste IDs werden stillschweigend übersprungen (`catalog.ts:30`).
  - Tags werden einzeln in einer Schleife per `upsert` angelegt (`use-cases.ts:70-78`).
  - Das Web lädt `GET /api/songs/tags` doppelt (`SongsPage.vue:55`, `SongDetails.vue:36`).
  - Liste und CSS der Schlagwörter stehen doppelt (`.song-tags`, `.song-details__tags`).
  - `SongDetails.vue` enthält rund 15 deutsche Texte ohne `$t`.
- **Behebung:**
  - `songTagKey` aus `contracts/songs.ts` in Backend und Web verwenden.
  - Die Regeln nach `songs/domain/` verschieben.
  - `canImport` in `canEdit` umbenennen.
  - Eine Zuordnungstabelle `SongTagAssignment` mit Fremdschlüssel anlegen.
  - Eine Komponente `TagList.vue` bauen und die Tags als Prop übergeben.
- **Vorbeugung:** Regel in `AGENTS.md`: Reine Funktionen ohne Port gehören nach `domain/`. Eine Regel, die Client und Server gemeinsam brauchen, liegt einmal in `contracts` (H-03).

### C-29: Fachregel in `foundation`; Status-Enums ohne Abgleich

- **Ort:**
  - `packages/foundation/src/agenda-timeline.ts` ist eine fachliche Regel. Laut Architekturumbau enthält `foundation` nur technische Grundtypen. `shared/src/agenda.ts:1` exportiert sie zusätzlich.
  - `resources/domain/booking.ts:11,16` dupliziert die Status aus `contracts/resources.ts:6,15`.
  - `positionState` liegt nur in `shared`, im Adapter steht der Wert als String-Literal.
- **Behebung:**
  - `agendaTimeline` nach `contracts/agenda.ts` verschieben.
  - Gleichheit der Status per `expectTypeOf<…>().toEqualTypeOf<…>()` absichern.
- **Vorbeugung:** dependency-cruiser bzw. ein Konfigurationstest mit einer Liste erlaubter Dateien in `packages/foundation/src`.

## Web

### C-05: `AdminPage.vue` als God-Komponente

- **Ort:** `apps/web/src/pages/AdminPage.vue` hat 1.053 Zeilen.
  - Neun Verwaltungsbereiche hängen an einer `v-if`-Kette über `current.key` (`:552-934`).
  - Die Seite enthält 23 API-Aufrufe und 19 `ref`s.
  - `load()` sendet neun GET-Anfragen, und das nach jedem einzelnen Speichern.
  - `:345-437` enthält vier fast gleiche Paare `setX`/`saveX`. Jedes folgt demselben Muster: `if (id) PATCH else POST`, Reset, `load()`, Meldung. `named()` (`:303-336`) wiederholt das Muster zweimal.
  - Weitere große Seiten: `AgendaPage.vue` (802 Zeilen, Template bis 12 Ebenen tief), `Calendar.vue` (735) und `AccessPage.vue` (707).
- **Prinzip:** SRP und DRY.
- **Behebung:**
  - Kindrouten `/verwaltung/:bereich` mit je einer Komponente, die nur ihre eigenen Daten lädt.
  - Ein Composable `useEntityForm({ empty, fromItem, create, update, reload })`, das `{ id, draft, edit(item?), save() }` liefert.
- **Vorbeugung:**
  - `max-lines` 400 für `.vue`.
  - `vue/max-lines-per-block` mit 250 für das Template und 200 für das Script.
  - `vue/max-template-depth` 8.
  - `sonarjs/no-identical-functions`.

### C-19: Simulations- und Rechteprüfungen im Web von Hand

- **Ort:**
  - `!session.actor?.simulation` steht 36-mal im Code, unter fünf Namen: `writable`, `write`, `owns` und inline.
  - Die Rechte für Kalender und Events stehen dreimal von Hand: `App.vue:28-33`, `Calendar.vue:160-163` und `EventGroupPage.vue:34-41`.
  - `xPermissions.some(p => session.can(p))` steht sechsmal.
- **Behebung:**
  - Den Getter `session.readOnly` und `session.canAny(list, target?)` einführen.
  - Die Rechtegruppen einmal in `contracts` ablegen (C-14).
- **Vorbeugung:** `no-restricted-syntax` gegen `MemberExpression[property.name='simulation']` außerhalb von `session.ts`.

### C-20: Schutz vor veralteten Antworten in vier Varianten

- **Ort:**
  - Zähler: `Calendar.vue:153`, `ServicePlan.vue:69`, `PeopleList.vue:55`, `ResourcesPage.vue:112`, `MailPage.vue:47/67`, `GroupsPage.vue:93`.
  - Flag: `EventGroupPage.vue:46`.
  - `AbortController`: `ScheduleForm.vue:115` und `App.vue:147`. Nur diese beiden brechen die Anfrage wirklich ab.
- **Behebung:** Ein Composable `useLatest(fetcher: (signal) => Promise<T>)`, das das Signal an `openapi-fetch` weitergibt.
- **Vorbeugung:** `no-restricted-syntax` gegen hochgezählte Variablen mit den Namen `*Request`, `*Version` oder `queryId`.

### C-21: Abweichungen vom Designsystem

- **Ort:**
  - 11-mal `!important` in `style.css` (`:348-401`, `:665`).
  - 18 rohe `font:`-Kurzformen, obwohl es `--type-*`-Tokens gibt. Ein Beispiel: `style.css:339` `600 13px/18px` entspricht `--type-label`.
  - 35 rohe Abstände, teils außerhalb des 4-px-Rasters, zum Beispiel `10px` oder `3px`.
  - 14-mal `confirm(` statt eines Dialogs nach der Dialogvorgabe, darunter `ServicePlan.vue:97`, `PersonPage.vue:107,123`, `EventPage.vue:197,212`, `AccountPage.vue:27` und `AccessPage.vue:164`.
  - 22 Stellen mit „Abbrechen“ nach der Hauptaktion, entgegen der Dialogvorgabe. Ein Beispiel ist `SongDetails.vue:227-240`.
- **Prinzip:** Die Regel in `AGENTS.md` verlangt Tokens und Komponentenvorgaben. Kein Werkzeug setzt sie durch.
- **Behebung:**
  - Rohwerte auf `--space-*` und `--type-*` umstellen.
  - Quasar-Anpassungen in eine dokumentierte Override-Schicht verschieben.
  - `useConfirm()` auf Basis von `QDialog` und eine Komponente `FormActions.vue` mit fester Reihenfolge einführen.
- **Vorbeugung:**
  - stylelint mit `stylelint-config-standard`, `postcss-html` für `.vue`, `declaration-no-important` und `stylelint-declaration-strict-value` für `color`, `font`, `gap`, `padding` und `margin`.
  - ESLint `no-alert: "error"`.

### C-22: Datumsformatierung an `date.ts` vorbei

- **Ort:** Fünf eigene `new Intl.DateTimeFormat("de-DE", …)` in `DocumentsPage.vue:48`, `Calendar.vue:101,106`, `ResourcesPage.vue:61` und `App.vue:269`.
  - Die in `App.vue` und `Calendar.vue` werden bei jedem Rendern oder jeder Neuberechnung neu angelegt.
  - Die Sprache ist hart kodiert.
  - Die Zeitzone wechselt zwischen `Europe/Berlin` und `UTC`.
- **Behebung:** Die fehlenden Formatierer in `date.ts` ergänzen.
- **Vorbeugung:** `no-restricted-syntax` gegen `NewExpression[callee.object.name='Intl']` außerhalb von `date.ts`.

Bekannt und noch offen: W-14 (282 harte Texte in 40 von 44 Dateien) und W-15 (132-mal `z.infer<typeof dto.*>` in 36 Dateien, generierte Typen nur in `api.ts`).

## Tests

### C-06: Test-Hilfsfunktionen kopiert

- **Ort:**
  - `api.test.ts:38-107` (`client`, `call`, `json`, `login`, `person`) ist bis auf eine Leerzeile gleich mit `series-review-regression.test.ts:10-80`.
  - `tokenFrom` steht in `api.test.ts:160` und `service-scope-reconfirmation.test.ts:43`.
  - `group`, `member`, `grant`, `invite` und `login` stehen ein drittes Mal in `tests/e2e/roadmap.spec.ts:35-124`.
  - Die Browser-Anmeldung ist in mehreren Specs kopiert.
  - `const url = () => requireFixture(process.env.GEMEINDE_E2E_URL)` steht in vier Specs.
- **Behebung:**
  - Hilfen in `apps/api/test/support/{http-client,builders}.ts` sammeln.
  - Eine Playwright-Fixture `test.extend({ adminPage, api })` anlegen und `storageState` statt einer UI-Anmeldung pro Test nutzen.
- **Vorbeugung:** jscpd in der CI deckt auch die Tests ab (C-07).

### C-23: `api.test.ts` ist zu groß

- **Ort:** 5.474 Zeilen, ein `describe` (`:189`) und 37 Tests. Im Schnitt hat ein Test 148 Zeilen, der längste 596 (`:3926`). Namen verketten mehrere Verhalten mit „und“. Alle Tests teilen einen Zustand aus `beforeAll` und hängen damit von ihrer Reihenfolge ab. Bekannt als W-11, inzwischen weiter gewachsen.
- **Behebung:** Die Datei nach Modulen teilen. Pro Verhalten einen Test schreiben, mit eigenen Fixtures.
- **Vorbeugung:** Für Tests `max-lines` 800 und `max-lines-per-function` 120. `api.test.ts` steht dabei zunächst auf einer schrumpfenden Ausnahmeliste.

### C-24: Feste Wartezeiten und echtes Datum

- **Ort:**
  - `api.test.ts:4894` wartet mit `await delay(1700)` vor einer **negativen** Prüfung („keine zweite Erinnerung“). Läuft der Worker langsamer, besteht der Test zufällig.
  - Die E2E-Tests rechnen mit dem echten Datum (`roadmap.spec.ts:28-29,492`). Dazu kommen zehn weitere Stellen mit `new Date()` oder `Date.now()` in `api.test.ts`. Das riskiert Fehler an Tages- und Jahresgrenzen und bei der Zeitumstellung.
- **Behebung:**
  - Auf ein festes Signal warten, zum Beispiel `expect.poll(() => jobState(id)).toBe("completed")`, und erst dann die Abwesenheit der Mail prüfen.
  - Eine Testuhr per Umgebungsvariable einspeisen.
- **Vorbeugung:**
  - `no-restricted-syntax` gegen `delay(` in Tests und gegen `waitForTimeout` in E2E.
  - `eslint-plugin-playwright`.

### C-30: Benennung und Prüfgegenstand von Tests

- **Ort:**
  - Titel in `roadmap.spec.ts` beginnen mit `M0 ·` bis `M4 ·`.
  - Die Dateinamen `series-review-regression.test.ts` und `series-date-regression.test.ts` nennen den Anlass statt des Verhaltens.
  - Die Sprache wechselt: `api.test.ts:993` und `series-edit.spec.ts:37` sind englisch, der Rest deutsch.
  - `cancellation-grouping.test.ts:49-108` und `save-agenda.test.ts:59,88` prüfen Aufrufzahlen von Repository-Methoden statt des Ergebnisses.
- **Behebung:**
  - Dateien nach Fachbereich benennen.
  - In-Memory-Fakes verwenden wie in `series*.test.ts` und den Endzustand prüfen.
- **Vorbeugung:** Die Regel `no-restricted-properties` gegen `toHaveBeenCalledTimes` in Tests als Warnung.

## Tooling und CI

### C-07: Keine Grenzen für Größe, Duplikate und Coverage

- **Ort:**
  - `eslint.config.mjs` begrenzt nur die kognitive Komplexität.
  - Es fehlen `max-lines`, `max-params`, `max-lines-per-function` und eine Duplikaterkennung.
  - `vitest.unit.config.mjs` hat keine `coverage.thresholds`.
  - `scripts/quality/coverage-summary.mjs` schlägt nur fehl, wenn Daten fehlen.
  - Die Unit-Coverage liegt bei 11,3 % der Zeilen. Im Web sind es 1,4 % der Zeilen und 0,5 % der Zweige. Es gibt drei Testdateien und keinen Komponententest.
- **Behebung und Vorbeugung:**
  - ESLint-Grenzen mit einer schrumpfenden Ausnahmeliste für bestehende große Dateien. So greifen die Grenzen sofort für neuen Code:

    ```js
    // eslint.config.mjs
    const legacyLarge = [
      "apps/web/src/pages/AdminPage.vue",
      "apps/web/src/pages/AgendaPage.vue",
      "apps/web/src/pages/Calendar.vue",
      "apps/web/src/pages/AccessPage.vue",
      "apps/api/src/planning.controller.ts",
      "apps/api/src/commands.ts",
      "apps/api/src/queries.ts",
      "apps/api/src/app.ts",
      // nur entfernen, nie ergänzen
    ];
    export default [
      // …
      {
        files: ["{apps,packages}/*/src/**/*.{ts,vue}"],
        ignores: ["**/*.test.ts", "**/api.generated.ts", ...legacyLarge],
        rules: {
          "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
          "max-lines-per-function": ["error", { max: 80, skipBlankLines: true, skipComments: true }],
          "max-params": ["error", 4],
          "max-depth": ["error", 4],
          "sonarjs/no-identical-functions": "error",
          "sonarjs/no-duplicate-string": ["error", { threshold: 3 }],
          "sonarjs/no-nested-conditional": "error",
          "no-magic-numbers": ["error", { ignore: [0, 1, -1], ignoreDefaultValues: true, ignoreArrayIndexes: true }],
        },
      },
    ];
    ```

  - Ein Konfigurationstest in `scripts/quality/config.test.mjs` prüft, dass `legacyLarge` nur schrumpft: Jede Datei darin muss die Grenze noch überschreiten.
  - jscpd als festgelegte devDependency mit dem Skript `dup:verify`, aufgerufen in `quality`:

    ```json
    "dup:verify": "jscpd --threshold 3 --min-tokens 60 --ignore \"**/api.generated.ts,**/dist/**,**/migrations/**\" --reporters console apps packages tests"
    ```

  - Eine Coverage-Ratsche in `vitest.unit.config.mjs`:

    ```js
    coverage: {
      thresholds: {
        autoUpdate: true,
        lines: 11, branches: 8, functions: 9, statements: 11,
        "packages/backend/src/**": { lines: 18, branches: 19 },
      },
    },
    ```

  - Für Komponententests `@vue/test-utils` mit `happy-dom` aufnehmen.

### C-25: CI kopiert Skriptlogik

- **Ort:**
  - `.github/workflows/ci.yml` führt die Integrationstests mit einer eigenen `vitest`-Zeile aus, einer Kopie von `test:integration` ohne `pnpm build`.
  - Das klappt nur, weil der vorherige Schritt `api:generate` nebenbei `dist/` baut.
  - `pnpm exec playwright test` umgeht `test:e2e` auf dieselbe Weise.
- **Behebung:** Einmal `pnpm build` ausführen, danach nur Skripte ohne erneuten Build aufrufen, etwa `test:integration:verify` und `test:e2e:verify`.
- **Vorbeugung:** Ein Konfigurationstest liest `ci.yml` und erlaubt als Schritte nur `pnpm <skript>` mit einem Skript aus `package.json`.

### C-31: Mehrfache Builds, Versionsdrift, Playwright ohne CI-Schutz

- **Ort:**
  - `core:build` steht in zehn Skripten. Es gibt keinen inkrementellen Build mit `composite` oder `tsc -b`. `*.tsbuildinfo` steht zwar in `.gitignore`, wird aber nie erzeugt.
  - Versionsdrift:
    - `vite` liegt im Root auf `6.4.6`, im Web auf `^6.3.6`.
    - `zod` liegt in der API auf `^4.1.12`, im Web auf `^4.6.7`.
    - `testcontainers` und `@testcontainers/postgresql` haben unterschiedliche Bereiche.
    - Die `test`-Skripte der Workspaces laufen ohne die Root-Aliase.
  - `playwright.config.ts` hat weder `forbidOnly` noch `retries` noch einen CI-Reporter. Dazu kommen 21 Locatoren über CSS-Klassen.
- **Behebung:**
  - Gemeinsame Versionen über einen pnpm-`catalog:`.
  - Workspace-Skripte, die von der Root-Konfiguration abweichen, entfernen.
  - In Playwright `forbidOnly: !!process.env.CI` setzen und in Vitest `allowOnly: !process.env.CI`.
- **Vorbeugung:** `syncpack lint` in `quality` und `eslint-plugin-playwright` mit `no-raw-locators`.

## Regeln für KI-Agenten (Harness)

Geprüft wurden `AGENTS.md`, die globalen Anweisungen, das Projektgedächtnis, die Commit-Historie und die Frage, wie die Regeln durchgesetzt werden. Ein `.claude/`-Verzeichnis mit Hooks oder Berechtigungen gibt es im Projekt nicht.

### H-01: `AGENTS.md` ist nicht formatiert

- **Problem:** Commit `20202fe` hat `AGENTS.md` ohne Prettier eingecheckt. `pnpm lint:verify` und damit `pnpm check` und die CI sind auf `master` rot. Ein Agent, der danach `pnpm check` ausführt, sieht einen Fehler, den er nicht verursacht hat.
- **Behebung:** `pnpm exec prettier --write AGENTS.md`.
- **Vorbeugung:** Pre-Commit-Hook (H-04).

### H-02: Keine Definition of Done

- **Problem:** `AGENTS.md` nennt als Prüfbefehl nur `pnpm arch:check`. Es fehlt eine Angabe, welche Prüfungen vor dem Abschluss grün sein müssen. Agenten melden Arbeit deshalb nach eigenem Ermessen als fertig. Ein Beleg dafür ist H-01.
- **Behebung:** Einen Abschnitt „Abschluss einer Änderung“ ergänzen (Vorschlag unten).

### H-03: Keine Regeln für Wiederverwendung, Größe und Duplikate

- **Problem:** Viele C-Befunde entstehen, weil ein Agent eine vorhandene Lösung nicht kennt (C-01, C-15, C-18, C-19, C-20, C-22) oder eine weitere Kopie anlegt (C-05, C-06). `AGENTS.md` verlangt weder eine Suche nach vorhandenen Hilfen noch nennt sie die kanonischen Bausteine.
- **Behebung:** Einen Abschnitt „Wiederverwendung und Struktur“ mit einer Liste der kanonischen Hilfen und einer Command-Vorlage ergänzen (Vorschlag unten). Die Liste muss gepflegt werden, wenn ein neuer gemeinsamer Helfer entsteht.

### H-04: Regeln werden nicht maschinell durchgesetzt

- **Problem:** Die Regeln zum Designsystem, zu i18n und zur Architektur stehen nur als Prosa da. C-21 und W-14 zeigen, dass sie verletzt werden. Es gibt keinen Git-Hook und keinen Claude-Code-Hook.
- **Behebung:**
  - Git: `simple-git-hooks` mit `lint-staged`. Für `*.{ts,vue,mjs}` läuft `eslint --max-warnings 0 --fix` und `prettier --write`, für `*.{md,json,yml,css}` nur `prettier --write`.
  - Claude Code: Eine geteilte `.claude/settings.json` mit einem `PostToolUse`-Hook für `Edit|Write`, der die geänderte Datei mit Prettier formatiert und ESLint auf sie anwendet. Fehler gehen an den Agenten zurück.
  - Jede Regel in `AGENTS.md` erhält, soweit möglich, eine zugehörige Prüfung aus C-07, C-21 oder C-25. Prosa bleibt nur für Regeln, die sich nicht prüfen lassen.

### H-05: PR-Regel ohne Branch-Pflicht und Abbruchgrenze

- **Problem:**
  - Der Abschnitt zur Review-Nachverfolgung setzt einen PR voraus, schreibt aber keinen Branch vor. Die Liedfunktion kam als Commit `4814629` mit der Nachricht „Update“ (31 Dateien, Migration) direkt auf `master`, ohne PR und ohne automatisches Review.
  - Die Schleife „bis keine Befunde mehr offen sind“ hat keine Obergrenze. Ein Bot, der bei jedem Push neue Kleinigkeiten meldet, hält den Agenten beliebig lange fest.
  - Der Abschnitt ist englisch, der Rest der Datei deutsch.
- **Behebung:** Branch-Pflicht und eine Obergrenze von drei Durchläufen. Danach berichtet der Agent den Stand und fragt nach. Den Abschnitt auf Deutsch fassen.

### H-06: Dokumentationspflicht zu breit und als Prosa angelegt

- **Problem:**
  - „Bei jeder Projektänderung“ verlangt auch für Refactorings, Tests und Tooling eine Änderung am Benutzerhandbuch. Das führt zu Füllinhalten oder dazu, dass die Regel ignoriert wird.
  - „Dokumentiere bei neuen Commands …“ nennt keinen Ort. Agenten hängen deshalb Fließtext an `ARCHITEKTUR-UMSTELLUNG.md` an. Die Datei hat inzwischen 402 Zeilen und ist mehr Änderungsprotokoll als Architektur. Ein Beispiel ist der Absatz zu `songs.update-details.v1`.
- **Behebung:**
  - Die Pflicht auf für Nutzer sichtbare Änderungen beschränken.
  - Commands am Vertragsschema per JSDoc dokumentieren (Eingabe, Rechte, Fehlercodes, Transaktion) oder in einer Tabelle pro Modul. Die Architekturdatei beschreibt nur Prinzipien und Grenzen.

### H-07: Fehlende Regeln

`AGENTS.md` regelt folgende Punkte nicht, die im Code bereits Probleme verursachen:

- **i18n:** W-14 wächst weiter. `SongDetails.vue` ist neu und enthält kein einziges `$t`.
- **Generierte Dateien:** `openapi.json` und `api.generated.ts` werden nur über `pnpm api:generate` geändert. Die CI prüft das, aber erst nach dem Push.
- **Migrationen:** Eine bestehende Migration wird nie geändert. Name und Erzeugung erfolgen über `prisma migrate dev`.
- **Commit-Nachrichten:** Die Nachrichten „Update“ und „initial“ machen die Historie unbrauchbar. Die übrigen Commits zeigen bereits eine gute Konvention: deutsch, Imperativ, ggf. Befund-ID.
- **Sprache:** Bezeichner und Kommentare englisch, Oberfläche, Fehlermeldungen und Dokumentation deutsch. Heute ist das gemischt (C-26, C-30).

### H-08: Übergangskanten und Befundpflege

- **Problem:**
  - „Bestehende Übergangskanten sind in der Architekturprüfung benannt“ verbietet keine neuen Kanten. W-05 (Kanten ohne Begründung und ohne Abbaukriterium) bleibt offen.
  - Es ist nicht geregelt, wo Befunde stehen und wer ihren Status pflegt. Mit diesem Bericht gibt es zwei Befunddateien.
- **Behebung:** Neue Übergangskanten nur mit Begründung und Abbaukriterium im Kommentar. Behebt ein Commit einen Befund, nennt er die ID und setzt den Status in der jeweiligen Datei.

### Vorschlag für `AGENTS.md`

Die folgenden Abschnitte ergänzen die bestehenden Regeln. Die PR-Nachverfolgung ersetzt den englischen Abschnitt.

```markdown
## Abschluss einer Änderung

Eine Änderung ist erst fertig, wenn `pnpm check` ohne Fehler läuft. Bei Änderungen an API, Prisma oder Commands läuft zusätzlich `pnpm test:integration`, bei Änderungen an Oberflächenabläufen `pnpm test:e2e`. Nach einer Änderung an Verträgen oder Controllern führe `pnpm api:generate` aus. Bearbeite `apps/api/openapi.json` und `apps/web/src/api.generated.ts` nie von Hand. Melde fehlgeschlagene oder ausgelassene Prüfungen ausdrücklich.

## Wiederverwendung und Struktur

Suche vor jeder neuen Hilfsfunktion, jedem Composable und jedem Schema mit `semble search` oder `grep` nach einer vorhandenen Lösung. Erweitere sie, statt eine Kopie anzulegen. Kanonische Bausteine:

- Eingabeprüfung, Schreibschutz bei Simulation und Standardfehler: `@gemeinde/foundation`
- Zeiträume, Dauer, Berliner Datum und Paginierung: `@gemeinde/foundation`
- Datumsformatierung im Web: `apps/web/src/date.ts`
- Lade- und Fehlerzustand im Web: `useTask()`; veraltete Antworten: `useLatest()`
- Rechte und Simulation im Web: `session.canAny()`, `session.readOnly`
- Bestätigungen: `useConfirm()`; Formularaktionen: `FormActions.vue`

Lege keine zweite Liste an, die von Hand mit einer anderen synchron bleiben muss. Leite sie ab oder prüfe die Gleichheit mit einem Test. Reine Regeln ohne Port gehören nach `domain/`. Eine Regel, die Web und Server brauchen, liegt einmal in `@gemeinde/contracts`. Neue Inhalte gehören nicht nach `packages/shared`.

Neue Commands folgen dieser Form: Vertragsschema in `packages/contracts/src/<modul>.ts`, Use Case `(actor, command)` in `packages/backend/src/modules/<modul>/application/`, Registrierung ohne erneutes Zusammenbauen des Commands. Rechte werden genau einmal im Use Case deklariert.

Halte die ESLint-Grenzen für Datei- und Funktionsgröße, Parameter und Duplikate ein. Ergänze die Ausnahmeliste `legacyLarge` nie. Setze `eslint-disable` nur mit Begründung im selben Kommentar.

## Oberfläche

Oberflächentexte stehen in `apps/web/src/i18n.ts` und werden mit `$t` verwendet. Bestätigungen verwenden `useConfirm()`, nie `window.confirm`. Abstände, Schrift und Farben kommen ausschließlich aus den Tokens des Designsystems. `!important` ist nicht zulässig.

## Datenbank

Ändere nie eine bestehende Migration. Erzeuge neue Migrationen mit `pnpm --filter @gemeinde/api exec prisma migrate dev --name <name>`. Trage jedes neue Modell im Modellverzeichnis und in der Audit-Richtlinie ein.

## Sprache, Commits und Befunde

Bezeichner und Code-Kommentare sind englisch. Oberfläche, Fehlermeldungen für Nutzer und Dokumentation sind deutsch. Commit-Nachrichten sind deutsch, im Imperativ und beschreiben die Änderung, zum Beispiel „Schlagworte an Liedern speichern“. Nachrichten wie „Update“ sind nicht zulässig. Behebt ein Commit einen Befund aus `docs/FINDINGS.md` oder `docs/CODE-FINDINGS.md`, nennt er die ID und setzt dort den Status.

## Branches und Pull Requests

Arbeite nie direkt auf `master`. Lege für jede Änderung einen Branch an und öffne einen Pull Request. Warte danach fünf Minuten und prüfe automatische Reviews, Kommentare und Checks des letzten Commits. Behebe berechtigte Befunde, begründe abgelehnte und pushe erneut. Wiederhole das höchstens dreimal. Danach berichte den Stand mit Link und offenen Punkten und frage nach dem weiteren Vorgehen. Ist nach fünf Minuten kein Review eingegangen, melde das ausdrücklich.

## Dokumentation

Ergänze bei jeder für Nutzer sichtbaren Änderung die passende Seite unter `pages/`. Dokumentiere Commands am Vertragsschema (Eingabe, Rechte, Fehlercodes, Transaktionsgrenze, Tests). `docs/ARCHITEKTUR-UMSTELLUNG.md` beschreibt nur Prinzipien und Grenzen. Neue Übergangskanten in `scripts/architecture/` brauchen eine Begründung und ein Abbaukriterium.
```

## Stand der bekannten Befunde (W-xx)

| ID   | Stand am 13.12.2026                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------ |
| W-01 | Behoben. Domainregeln wie zuvor; die Zeitangleichung fehlgeschlagener Anmeldungen liegt als `withUniformFailureTime` im Kontomodul (mit Unit-Test). |
| W-02 | Behoben. `mayExportPeople` liegt im Personenmodul (mit Unit-Test). Bewusst unverändert: `accounts/calendar-feeds.ts` prüft gegen die frisch geladenen Rechte des Feed-Inhabers, weil ein Kalender-Feed ohne Sitzung abgerufen wird und kein Actor existiert. |
| W-04 | Teilweise. `packages/backend` hat keine Prisma-Typen mehr. Offen: Ports unter `apps/api/src` (`audit-reads.ts`, `people-store.ts`, `service-assignment-record.ts`) geben Prisma-Typen zurück; sie sind Adapter-intern und kein Use Case sieht sie. |
| W-05 | Offen. Die Übergangskanten in `scripts/architecture/dependency-cruiser.mjs` haben noch keine Begründung pro Kante. Neue Kanten brauchen sie (AGENTS.md, H-08); die Nacharbeit der etwa 80 bestehenden Kanten ist ein eigener Schritt. |
| W-06 | Behoben in der Beschreibung: Adapter liegen unter `apps/api/src/infrastructure/<modul>/`, `docs/ARCHITEKTUR-UMSTELLUNG.md` beschreibt das. `administration` hat bewusst kein `domain/`, weil es keine Fachregeln ohne Port besitzt. |
| W-07 | Behoben. Die Registry kennt keine Rechte-Arrays und kein `describe()` mehr; die Use Cases deklarieren ihre Rechte. |
| W-08 | Behoben. Jedes Modul liefert ein Operationsobjekt über `recordProvider`; `createCommands`/`createQueries` nehmen ein benanntes Objekt. |
| W-09 | Behoben. Jedes Adaptermodul hat einen eigenen `write.ts` mit festem Owner; die Nachprüfung liefert `writeCheck` aus `infrastructure/write-transaction.ts`. Kein `verifyWriteActor` mehr in `apps/api/src/infrastructure`. |
| W-10 | Behoben. Benannte Vertragsschemas statt `.options[n]`; ESLint verbietet den Indexzugriff. |
| W-11 | Behoben. Siehe C-23. |
| W-12 | Teilweise. Jedes Modul hat Unit-Tests. Offen: Zusammenführung und Import von Personen sowie `account-links`, `sessions` und `totp` im Kontomodul sind nur über REST-Tests abgedeckt. |
| W-14 | Behoben. Texte stehen in `apps/web/src/messages/`; ESLint `vue/no-bare-strings-in-template` prüft die Templates. |
| W-15 | Behoben. Benannte DTO-Typen in `apps/web/src/types.ts`; `no-restricted-syntax` verbietet `z.infer` außerhalb. |
| W-20 | Behoben. Siehe C-31 (Versionskatalog mit Drift-Test). |

## Empfohlene Reihenfolge

1. **Sofort, ohne Risiko:**
   - H-01: `AGENTS.md` formatieren.
   - `AGENTS.md` nach dem Vorschlag ergänzen (H-02, H-03, H-05 bis H-08).
   - Git-Hook und Claude-Code-Hook einrichten (H-04).
2. **Prüfungen schärfen:**
   - Die ESLint-Grenzen mit der Ausnahmeliste, jscpd, die Coverage-Ratsche, stylelint, `no-alert` und `knip` mit `includeEntryExports` (C-07, C-16, C-21).
   - Die CI ruft nur noch Skripte auf (C-25).

   Ab hier kann kein neuer Code die Befunde vergrößern.
3. **Gemeinsame Bausteine schaffen:**
   - In `foundation`: `parseInput`, `assertWritable`, Fehler-Factories, `Period` und Paginierung (C-01, C-15, C-26).
   - Im Web: `useEntityForm`, `useLatest`, `useConfirm`, `FormActions` und `session.canAny` (C-05, C-19 bis C-21).
   - In den Tests: Test-Support und Playwright-Fixture (C-06).
4. **Strukturelle Umbauten:**
   - Die Audit-Richtlinie aus `database.ts` herauslösen und `afterCommit` absichern (C-02, C-08).
   - `Mail` teilen (C-03).
   - Die Durchreich-Ketten und die Rechte in der Registry auflösen (C-04, W-07, W-10).
   - `shared` auflösen (C-14).
5. **Schrittweise beim Anfassen:** `AdminPage.vue` und die anderen großen Seiten teilen und `api.test.ts` aufteilen. Jede Datei verlässt danach die Ausnahmeliste.
