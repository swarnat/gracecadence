# Prüfbericht: Fehler und Sicherheitslücken

Stand: 05.12.2026 (zweite Prüfung). Die erste Prüfung vom 28.11.2026 folgt weiter unten.

## Zweite Prüfung (05.12.2026)

Grundlage ist der Stand von Commit `198a562`. Geprüft wurde zuerst die Sicherheit, danach die Wartbarkeit. Die Befunde stammen aus dem Lesen des Codes. Jede Fundstelle wurde gegen den Code gegengeprüft. Ausgenutzt wurde keiner der Befunde.

### Umfang

- **Sicherheit, Anmeldung:** Anmeldung, Sitzungen, Passwort-Reset, Einladungen, 2FA, Rate-Limits, Kalender-Feeds, öffentliche Endpunkte, `APP_SECRET`.
- **Sicherheit, Rechte und Daten:** Objektrechte (IDOR), Feldfilter, Mass Assignment, Uploads und Downloads, CSV, Mail, rohes SQL, SSE.
- **Frontend:** Suche nach XSS-Senken, Token-Ablage und dynamischem Code.
- **Abhängigkeiten:** `pnpm audit --prod`.
- **Wartbarkeit:** Architektur gemäß [Architekturumbau](ARCHITEKTUR-UMSTELLUNG.md), Duplikate, Tests, Tooling. `lint:verify`, `knip`, `types:verify` und `arch:verify` liefen ohne Befund.

### Übersicht Sicherheit

| ID   | Schwere | Bereich      | Kurzbeschreibung                                                          | Status |
| ---- | ------- | ------------ | ------------------------------------------------------------------------- | ------ |
| S-17 | mittel  | Rechte       | Simulation übernimmt beliebig hohe Rechte der simulierten Person          | behoben |
| S-18 | mittel  | Anmeldung    | Kein IP-unabhängiges Kontolimit, IPv6 nicht auf /64 gekürzt               | behoben |
| S-19 | niedrig | Kalender     | Feed-Links überleben Passwort-Reset und Rechteentzug                      | behoben |
| S-20 | niedrig | Lieder       | Notendateien ohne Prüfung auf aktive PDF-Inhalte                          | behoben |
| S-21 | niedrig | Betrieb      | `PASSWORD_MIN_LENGTH` erlaubt Passwörter mit 1 Zeichen                    | behoben |
| S-22 | niedrig | Abhängigkeit | `cross-spawn` < 7.1 über `argon2` → `cross-env` (nur Windows betroffen)   | behoben |
| S-23 | niedrig | Anmeldung    | Fremde können das Reset-Limit einer Adresse ausschöpfen                   | behoben |
| S-24 | niedrig | Anmeldung    | Antwortzeit verrät bei 2FA-Konten, ob das Passwort stimmt                 | behoben |
| S-25 | niedrig | Kryptografie | `APP_SECRET` dient ohne Schlüsselableitung als AES- und HMAC-Schlüssel    | behoben |
| S-26 | niedrig | API          | Keine Begrenzung gleichzeitiger SSE-Verbindungen                          | behoben |
| S-27 | info    | Ressourcen   | Raum mit Direktbuchung wird ohne `resource.book` bestätigt                | fachlich zu entscheiden |
| S-28 | info    | Downloads    | `Content-Disposition` per String-Interpolation                            | behoben |

### S-17: Simulation übernimmt beliebig hohe Rechte

- **Ort:** `apps/api/src/security.ts:52-69`, `packages/backend/src/modules/accounts/application/sessions.ts:112-133`
- **Problem:** Mit `access.simulate` lässt sich jede Person simulieren. Das gilt auch für eine Person mit globaler Rechteverwaltung. Die simulierten Rechte werden nicht mit den eigenen geschnitten. Schreiben ist gesperrt, Lesen nicht.
- **Szenario:** Ein Rollenbündel enthält `access.simulate`, aber nicht `access.manage`. Beide Rechte sind im Katalog getrennt. Der Inhaber sendet `X-Simulate-Person: <Admin-ID>` an `GET /api/people/export.csv` oder `GET /api/admin/audit`. So erhält er alle Personendaten auf Stufe 5 und das Protokoll.
- **Voraussetzung:** `access.simulate` wird ohne `access.manage` vergeben. Der Seed vergibt beide Rechte gemeinsam.
- **Behebung:** Simulation nur erlauben, wenn die handelnde Person `access.manage` global besitzt.

### S-18: Kein IP-unabhängiges Kontolimit

- **Ort:** `packages/backend/src/modules/accounts/application/sessions.ts:64-69`, IP-Ermittlung in `auth.controller.ts`, `credential-commands.ts`, `queries.ts`
- **Problem:** Beide Anmeldelimits enthalten die IP: `login-ip` (40 pro 15 Minuten) und `login-account:[email, ip]` (12 pro 15 Minuten). Verteilt auf viele Adressen gibt es kein Limit pro Konto. IPv6-Adressen werden nicht auf ihr /64-Präfix gekürzt. Ein einzelner Anschluss verfügt damit praktisch über beliebig viele Adressen.
- **Szenario:** Ein Angreifer kennt ein Passwort, zum Beispiel aus einem Leak, und rät den TOTP-Code. Bei `window: 1` treffen 3 von 10⁶ Codes. Mit 1.000 IPv6-Adressen sind das 12.000 Versuche pro 15 Minuten. Nach etwa einem Tag ist der Code mit hoher Wahrscheinlichkeit gefunden.
- **Behebung:**
  - Zusätzlich `login-account:<email>` mit 30 Versuchen pro 15 Minuten.
  - IPv6-Adressen für Rate-Limit-Schlüssel auf /64 kürzen.

### S-19: Feed-Links überleben Passwort-Reset und Rechteentzug

- **Ort:** `apps/api/src/infrastructure/accounts/calendar-feeds.ts`, Sitzungswiderruf in `packages/backend/src/modules/accounts/application/account-links.ts` und `identity-changes.ts`
- **Problem:** Passwort-Reset, 2FA-Änderungen und „Zugang entziehen“ widerrufen Sitzungen, aber keine Kalender-Feed-Tokens. Feed-Tokens laufen nie ab.
- **Szenario:** Ein Angreifer übernimmt kurz eine Sitzung und legt einen Feed an. Auch nach einem Passwort-Reset liest er weiter Dienste und Termine der Person mit.
- **Behebung:** Beim Widerruf aller Sitzungen einer Person auch deren Feed-Tokens widerrufen.

### S-20: Notendateien ohne Prüfung auf aktive PDF-Inhalte

- **Ort:** `apps/api/src/infrastructure/songs/arrangements.ts` (`scoreData`)
- **Problem:** Dokumente durchlaufen `inspectPdf`. Diese Prüfung weist JavaScript, Startaktionen und eingebettete Dateien zurück. Noten-PDFs werden nur mit pdf-lib geladen.
- **Szenario:** Eine Person mit `song.edit` lädt ein PDF mit `/OpenAction`-JavaScript hoch. Musiker öffnen es in einem Desktop-Reader.
- **Behebung:** `inspectPdf` auch für Notendateien verwenden.

### S-21: `PASSWORD_MIN_LENGTH` erlaubt 1 Zeichen

- **Ort:** `packages/contracts/src/accounts.ts:7`, `apps/api/src/config.ts:22`
- **Problem:** Das Schema akzeptiert Werte ab 1. Eine Fehlkonfiguration schwächt alle Passwörter, auch das des Admin-Seeds.
- **Behebung:** Für die Konfiguration mindestens 8 Zeichen verlangen.

### S-22: Verwundbares `cross-spawn` über `argon2`

- **Ort:** `pnpm-lock.yaml`, Pfad `argon2 > cross-env > cross-spawn 7.0.6`
- **Problem:** `pnpm audit --prod` meldet GHSA-ghv9-86vm-4v8m (kritisch) sowie GHSA-m6qr-m48x-3xhh und GHSA-w3gc-668g-rf8f (hoch). Alle betreffen Windows. Unter Linux ist das praktische Risiko gering.
- **Behebung:** pnpm-Override `cross-spawn: ^7.1.2`.

### S-23: Reset-Limit lässt sich von Fremden ausschöpfen

- **Ort:** `packages/backend/src/modules/accounts/application/account-links.ts:142-150`
- **Problem:** `reset-address:<email>` erlaubt 5 Anfragen pro Stunde. Danach erhält jeder Aufrufer `429`. Ein Angreifer kann so eine Person dauerhaft am Zurücksetzen hindern. Außerdem verrät die abweichende Antwort, dass das Limit erreicht ist.
- **Behebung:** Bei erreichtem Adresslimit dieselbe Erfolgsantwort geben und still keine Mail mehr versenden. Das IP-Limit bleibt sichtbar.

### S-24: Antwortzeit verrät bei 2FA-Konten das richtige Passwort

- **Ort:** `packages/backend/src/modules/accounts/application/sessions.ts:70-88`
- **Problem:** Bei falschem Passwort endet die Anfrage nach `verifyPassword`. Bei richtigem Passwort folgt noch eine Schreibtransaktion mit Faktorprüfung. Danach erscheint dieselbe Fehlermeldung.
- **Folge:** Der Angreifer bestätigt ein Passwort ohne zweiten Faktor und nutzt es anderswo.
- **Behebung:** Fehlgeschlagene Anmeldungen auf eine gemeinsame Mindestdauer auffüllen.

### S-25: `APP_SECRET` ohne Schlüsselableitung

- **Ort:** `apps/api/src/primitives.ts`, `apps/api/src/infrastructure/accounts/use-cases.ts`, `apps/api/src/mail.ts`, `apps/api/src/infrastructure/service-planning/swaps.ts`
- **Problem:** Derselbe Schlüssel dient als AES-256-GCM-Schlüssel (TOTP, Mails) und als HMAC-Schlüssel (Rückmelde- und Tauschlinks). Teils wird er hex-dekodiert, teils als UTF-8-Text verwendet. Ein praktischer Angriff ist nicht bekannt. Die Schlüssel lassen sich aber nicht getrennt rotieren.
- **Behebung:** Zweckgebundene Schlüssel per HKDF ableiten. Gespeicherte Geheimnisse sind dafür zu migrieren, weil vorhandene TOTP-Geheimnisse sonst unlesbar werden.
- **Status-Hinweis:** Behoben, siehe unten.

### S-26: Keine Begrenzung gleichzeitiger SSE-Verbindungen

- **Ort:** `apps/api/src/planning.controller.ts:677`, `apps/api/src/queries.ts:63-77`
- **Problem:** Die Rechte werden korrekt geprüft. Ein angemeldetes Konto kann aber beliebig viele Streams öffnen. Bei jeder Änderung läuft pro Stream eine Datenbankabfrage.
- **Behebung:** Gleichzeitige Streams pro Konto begrenzen, zum Beispiel auf 5.

### S-27: Raum mit Direktbuchung ohne `resource.book`

- **Ort:** `apps/api/src/infrastructure/resources/resources.ts:312-357`
- **Problem:** Ein Termin an einem Ort mit Raum im Modus „Direkt“ bucht den Raum mit `calendar.edit` als bestätigt.
- **Bewertung:** Wahrscheinlich gewollt (`origin: "VENUE"`). Das ist eine fachliche Entscheidung und wird nicht geändert.

### S-28: `Content-Disposition` per String-Interpolation

- **Ort:** `apps/api/src/agenda.controller.ts:72`, `apps/api/src/songs.controller.ts:162`
- **Problem:** `filename="${file.fileName}"` ist heute sicher, weil der Name intern erzeugt wird. Ändert sich die Quelle, droht Header-Manipulation.
- **Behebung:** Das bereits vorhandene Muster mit festem ASCII-Namen und `filename*` (RFC 5987) verwenden.

### Übersicht Wartbarkeit

| ID   | Schwere | Kurzbeschreibung                                                                      | Status |
| ---- | ------- | ------------------------------------------------------------------------------------- | ------ |
| W-01 | hoch    | Fachregeln und Rechteprüfungen liegen in Adaptern unter `apps/api/src/infrastructure` | behoben |
| W-02 | hoch    | Ableitung von Fähigkeiten aus Rechten ist über Adapter und `app.ts` kopiert           | behoben (Kalender-Feed bewusst, siehe CODE-FINDINGS) |
| W-03 | hoch    | `mail.ts` kennt über Schlüsselpräfixe die Regeln von vier Modulen                     | behoben |
| W-04 | hoch    | Use-Case-Ports liefern Prisma-Zeilentypen als API-Antwort                             | teilweise (siehe CODE-FINDINGS) |
| W-05 | mittel  | Übergangskanten der Architekturprüfung ohne Grund und Abbaukriterium                  | offen (siehe CODE-FINDINGS) |
| W-06 | mittel  | Dokumentierte Ordnerstruktur weicht vom Code ab                                       | behoben |
| W-07 | mittel  | Rechte an drei Stellen deklariert, Registry-Rechte nie erzwungen                      | behoben |
| W-08 | mittel  | Registry-Fabriken mit 20+ positionellen Parametern                                    | behoben |
| W-09 | mittel  | Schreibtransaktions-Boilerplate 26-mal wiederholt                                     | behoben |
| W-10 | mittel  | Vertrags-Schemas werden bei der Registrierung per `options[n]` umgebaut               | behoben |
| W-11 | mittel  | `apps/api/test/api.test.ts` mit über 5.000 Zeilen in einem `describe`                 | behoben |
| W-12 | mittel  | Kritische Fachlogik ohne Unit-Tests (Personen, Dienstplanung, Konten)                 | teilweise (siehe CODE-FINDINGS) |
| W-13 | mittel  | SMTP-Fehlerursache wird verworfen                                                     | behoben |
| W-14 | mittel  | Hart kodierte Oberflächentexte an `i18n.ts` vorbei                                    | behoben |
| W-15 | niedrig | Zwei Typquellen im Web (`dto` aus `shared` und `api.generated.ts`)                    | behoben |
| W-16 | niedrig | Magische Zahlen (Agenda-Limit 100, Link-Rate-Limits)                                  | behoben |
| W-17 | niedrig | Fehler beim Aktualisieren von „Meine Dienste“ werden verschluckt                      | behoben |
| W-18 | niedrig | Uneinheitliche DI-Tokens (Fabrikfunktionen statt Symbole)                             | behoben |
| W-19 | niedrig | ESLint-Verbot dynamischer Importe gilt nur für `infrastructure/agenda`                | behoben |
| W-20 | niedrig | Uneinheitliche Versionsangaben von Abhängigkeiten                                     | behoben |

### W-01: Fachregeln in Adaptern

- **Ort:**
  - `apps/api/src/infrastructure/service-planning/swaps.ts:49-120`
  - `infrastructure/service-planning/assignment-workflow.ts:113-119`
  - `infrastructure/songs/arrangements.ts`, `infrastructure/accounts/calendar-feeds.ts`, `infrastructure/event-data/use-cases.ts`
- **Problem:** Diese Dateien enthalten Rechteprüfung, Gültigkeitsregeln und Zustandsübergänge. Die Tauschregel steht in zwei abweichenden Fassungen in `swaps.ts` und `assignment-workflow.ts`. Ohne Prisma lässt sich nichts davon testen.
- **Behebung:** Modulweise in `packages/backend` verschieben, beginnend mit der Dienstplanung. Dafür eine Domain-Funktion `swapEligibility(...)` für beide Aufrufer und einen Application-Use-Case hinter einem Store-Port anlegen.
- **Stand:** Der Diensttausch ist umgezogen. `swapPossible(...)` in `service-planning/domain/swap.ts` ist die einzige Tauschregel und wird von Tausch und „Meine Dienste“ genutzt. Die Use Cases (Kandidaten, Vorschlag, Antwort per Sitzung oder Link, Freigabe, Ablauf, eigene und offene Tausche) liegen in `service-planning/application/swaps.ts` hinter den Ports `SwapReadPort` und `SwapPort`; der Adapter `infrastructure/service-planning/swaps.ts` liefert nur noch Prisma-Zugriffe, Mails und Ansicht. Offen sind Zuteilungsablauf, Arrangements, Kalender-Feeds und Eventdaten.

### W-02: Kopierte Ableitung von Fähigkeiten aus Rechten

- **Ort:**
  - `accessActor` in `infrastructure/access/use-cases.ts`
  - `songActor` in `songs/use-cases.ts`
  - `settingsActor` in `administration/use-cases.ts`
  - `commandActor` in `events/event-commands.ts`
  - `peopleActor` in `people-store.ts`
  - `app.ts:240-243`, `queries.ts:117`, `event-view.ts:46-67`
- **Behebung:** Jedes Modul exportiert `capabilities(allows)` über seinen öffentlichen Einstiegspunkt.
- **Stand:** `Principal` in `@gemeinde/foundation` ist die gemeinsame Form; `principal(actor)` in `access.ts` erzeugt sie einmal. Zugriff, Verwaltung, Lieder, Events (Bearbeiten, Kalender, Ressourcen-Buchung, Eventansicht), Personen und Diensttausch leiten ihre Fähigkeiten im Modul ab. Die Lieder-Rechtelisten liegen in `@gemeinde/contracts/songs`. Offen sind die übrigen direkten `allows(actor.rights, …)`-Aufrufe in Adaptern, etwa Ablaufplan, Mailvorlagen, Eventdaten, Dienstplanung und Kalender-Feeds; sie gehen mit W-01 modulweise mit.

### W-03: `mail.ts` als stringbasierter Knoten

- **Ort:** `apps/api/src/mail.ts:332-470` (`mayDeliver`, `currentServiceMessage`)
- **Problem:** Das Modul erkennt die Herkunft einer Mail an Schlüsselpräfixen wie `account:`, `schedule:` und `swap:offer:`. Danach liest es Tabellen fremder Module. Wird ein Schlüsselformat umbenannt, stellt die Anwendung die betroffenen Mails stillschweigend nicht mehr zu.
- **Behebung:** Mailarten typisieren. Jedes Modul registriert seinen Zustellprüfer im Composition Root.
- **Stand:** `apps/api/src/mail-kinds.ts` beschreibt die Mailarten Konto-Link, Terminänderung, Terminabsage und Tauschangebot; dieselbe Art baut und zerlegt den Schlüssel. `Mail.registerDeliveryCheck(...)` nimmt die Prüfer auf, registriert in `app.ts`: Konten über `AccountReads`, Termine in `infrastructure/events/schedule-mail.ts` im Lesekontext `events`, Tauschangebote in `infrastructure/service-planning/swaps.ts`. Ein Schlüssel mit bekanntem Präfix, der nicht zerlegt werden kann, wird nicht zugestellt. `mail.ts` liest keine Tausch-, Ablaufplan- oder Buchungstabellen mehr; die Lesefreigaben sind entsprechend umgezogen.

### W-04: Prisma-Typen in Ports

- **Ort:** `access-use-cases.ts`, `groups-use-cases.ts`, `document-use-cases.ts`, `people-command.ts`, `service-planning-command.ts`
- **Behebung:** View-Typen aus `@gemeinde/contracts/*` zurückgeben und im Adapter mappen. `SwapView` und `DocumentView` setzen das bereits so um.

### W-05 bis W-12: Architektur, Registry und Tests

- **W-05:** `scripts/architecture/dependency-cruiser.mjs` (`transitions`). `ARCHITEKTUR-UMSTELLUNG.md` verlangt je Übergangskante Grund, Migrationsschritt und Abbaukriterium. Die Einträge enthalten keine dieser Angaben.
- **W-06:** Das Dokument nennt `packages/backend/src/modules/<m>/infrastructure/`. Die Adapter liegen aber in `apps/api/src/infrastructure/<m>/`, dazu kommen rund 25 Port-Dateien im API-Wurzelordner.
- **W-07:** Rechte sind an drei Stellen deklariert: `@Require` am Controller, `permissions` in `registerCommand`/`registerQuery` und die Prüfung im Use Case. `command-registry.ts` erzwingt die Registry-Rechte nicht. Sie werden nur beschrieben.
- **W-08:** `createCommands` (20 Parameter) und `createQueries` (21) hängen von der Reihenfolge des `inject`-Arrays in `app.ts` ab. TypeScript prüft diese Reihenfolge nicht.
- **W-09:** `db.writeOwned(..., verifyWriteActor(auth, access, actor))` steht 26-mal im Code. Die Simulationsprüfung wiederholt sich etwa 10-mal, obwohl `commands.ts` sie bereits global ausführt.
- **W-10:** `commands.ts` baut Schemas per `options[n].extend(...)` um, etwa 60-mal. Das registrierte Schema entspricht damit nicht dem veröffentlichten Vertrag.
- **W-11:** `apps/api/test/api.test.ts` hat über 5.000 Zeilen in einem einzigen `describe`. Ein Test allein umfasst etwa 580 Zeilen. Die Datei sollte nach Modulen aufgeteilt werden, mit gemeinsamen Fixtures unter `test/support/`.
- **W-12:** Ohne Unit-Tests sind die Backend-Module `people` (Zusammenführen, CSV-Import), `service-planning`, `accounts`, `groups`, `event-data`, `documents`, `messaging` und `administration`.

### W-13 bis W-20: Kleinere Punkte

- **W-13:** `mail.ts:321` fängt den SMTP-Fehler mit `catch { throw new Error(...) }` ab. Die Ursache geht dabei verloren, Zustellfehler lassen sich so nicht analysieren.
- **W-14:** Hart kodierte Texte in `AgendaPage.vue` (etwa 32), `DocumentsPage.vue` (etwa 15), `EventDataPanel.vue`, `EventTypesPage.vue`, `SongsPage.vue`, `SongOrderEditor.vue`. `EventFieldEditor.vue` und `SongLyrics.vue` verwenden gar kein `t()`.
- **W-15:** 35 Web-Dateien leiten ihre Typen aus `dto` in `@gemeinde/shared` ab. Die Anfragen selbst sind über `api.generated.ts` typisiert.
- **W-16:** Das Agenda-Limit `100` steht mehrfach in `AgendaPage.vue` und `AgendaPresetEditor.vue`, zusätzlich in den Verträgen. Die Werte `90, 900000` stehen doppelt in `credential-commands.ts`.
- **W-17:** `MyServices.vue` verschluckt Fehler bei SSE und Polling mit `.catch(() => undefined)`.
- **W-18:** `app.ts` nutzt teils Fabrikfunktionen als Provider-Token, zum Beispiel `createResources` und `createSeriesWorker`.
- **W-19:** Das Verbot dynamischer Importe in `eslint.config.mjs` gilt nur für `infrastructure/agenda/**`.
- **W-20:** Gemischte Versionsangaben: `vite` exakt im Root, mit `^` im Web; `zod` als `^4.6.7` und als `^4.1.12`. Ein pnpm-`catalog:` würde das vereinheitlichen.

### Geprüft und in Ordnung (zweite Prüfung)

- **Anmeldung und Sitzungen:**
  - Sitzungen: 256-Bit-Tokens, gespeichert nur als Digest, neue Sitzung bei jeder Anmeldung, Cookie mit `__Host-` und `SameSite=Lax`.
  - Dummy-Hash bei unbekannter Adresse.
  - Reset- und Einladungslinks im URL-Fragment, einmalig nutzbar.
  - TOTP mit Schutz gegen Wiederverwendung, Wiederherstellungscodes als Digest.
  - Seed ohne Standardpasswort.
- **Objektrechte:**
  - Geltungsbereiche schließen im Zweifel aus.
  - Verschachtelte IDs werden gegen ihr Elternobjekt geprüft: Arrangements, Agenda, Zusatzinfos, Buchungen und Tausch.
- **Feldfilter:** Personendaten werden nach Klassifizierungsstufe gefiltert. Suchfilter verraten keine verborgenen Werte.
- **Eingaben:**
  - Zod entfernt unbekannte Felder.
  - Rohes SQL nur über gebundene Parameter, LIKE-Platzhalter werden escaped.
  - Keine benutzergesteuerten regulären Ausdrücke.
- **Uploads:**
  - Größenlimits beim Einlesen.
  - Dateityp per Signatur statt Client-Angabe.
  - Speicherung in der Datenbank.
  - Auslieferung mit Sandbox-CSP und `nosniff`.
- **CSV:** Formelschutz beim Export. Import mit Zeilen- und Größenlimit.
- **Mail und ICS:**
  - Nur Textmails.
  - Links ausschließlich aus `APP_URL`.
  - ICS-Werte escaped und umbrochen.
- **Frontend:** Kein `v-html`, kein `innerHTML`, keine Token-Ablage, kein dynamischer Code.

### Ergebnis der Behebung (05.12.2026)

| Finding | Ergebnis |
| --- | --- |
| S-17 | Behoben. Eine Simulation ist nur möglich, wenn die eigenen Rechte jede wirksame Berechtigung der simulierten Person decken: gleiche Berechtigung, mindestens gleiche Stufe, gleicher oder globaler Geltungsbereich (`accounts/domain/simulation.ts`). Konten mit globaler Rechteverwaltung können weiterhin jede Person simulieren. |
| S-18 | Behoben. Nach richtigem Passwort zählt ein Limit pro Konto, unabhängig von der IP (`login-factor`, 12 pro 15 Minuten). Ein reines E-Mail-Limit wurde bewusst nicht eingeführt, weil Fremde damit Konten wieder aussperren könnten (S-09). IPv6-Adressen werden für alle Rate-Limits auf ihr /64-Netz gekürzt, IPv4-gemappte Adressen auf IPv4 (`clientAddress` in `http.ts`). |
| S-19 | Behoben. Der vollständige Widerruf der Sitzungen eines Kontos (Passwort-Reset, Identitätsänderung) und „Zugang entziehen“ widerrufen auch die Kalender-Feed-Tokens. Bei 2FA-Änderungen bleibt die eigene Sitzung bestehen, ebenso die Abos. |
| S-20 | Behoben. `inspectPdf` liegt jetzt in `apps/api/src/pdf-inspection.ts` und prüft auch Notendateien. |
| S-21 | Behoben. `PASSWORD_MIN_LENGTH` muss zwischen 8 und 128 liegen. |
| S-22 | Behoben. pnpm-Override `cross-env>cross-spawn: ^7.1.2`. `pnpm audit --prod` ohne Befund. |
| S-23 | Behoben. Über dem Adresslimit wird die Anfrage still verworfen. Das IP-Limit bleibt sichtbar. |
| S-24 | Behoben. Abgelehnte Anmeldungen dauern mindestens eine Sekunde. |
| S-25 | Behoben. Gespeicherte Geheimnisse verwenden einen per HKDF abgeleiteten Schlüssel, die Links HMAC-Schlüssel mit eigenem Zweck. `secret-rotation.ts` stellt vorhandene Daten beim Start um und wechselt mit `APP_SECRET_PREVIOUS` auf ein neues `APP_SECRET`. |
| S-26 | Behoben. Höchstens 5 gleichzeitige Streams pro Konto. Weitere Fenster aktualisieren sich über die Abfrage alle 15 Sekunden. |
| S-27 | Offen. Fachliche Entscheidung, ob Direktbuchung über den Ort `resource.book` verlangen soll. |
| S-28 | Behoben. `attachment()` in `http.ts` setzt einen festen ASCII-Namen und `filename*`. |
| W-13 | Behoben. Zustellfehler protokollieren Mail-ID, Fehlercode und SMTP-Antwortcode. Den Antworttext protokolliert die Anwendung bewusst nicht, weil er Adressen enthalten kann. |
| W-16 | Behoben. `agendaItemLimit` in `@gemeinde/contracts/agenda`, `linkAttempts` in `auth.ts`. |
| W-17 | Behoben. Schlägt eine Hintergrundaktualisierung fehl, zeigt „Meine Dienste“ einen Hinweis. |
| W-18 | Behoben. Alle Provider in `app.ts` nutzen Symbol-Tokens. |
| W-19 | Behoben. Das Verbot dynamischer Importe gilt für ganz `apps/api/src`. |

**Tests:**

- Neue Unit-Tests: `accounts/domain/simulation.test.ts` und `apps/api/src/http.test.ts`.
- Neuer Integrationstest: Simulation nur mit eigenen Rechten und Widerruf der Abos beim Passwort-Reset.
- `pnpm quality`, `pnpm test` (155 Tests) und `pnpm test:integration` (49 Tests) laufen ohne Fehler.
- Die E2E-Tests wurden nicht ausgeführt.

**Hinweis zu den Integrationstests:** Der Test „meldet bei parallelen Freigaben …“ erzeugt 200 Buchungen. Die Benachrichtigungen dazu stauen die Mail-Warteschlange so, dass ein direkt folgender Test die erwartete Mail nicht innerhalb von 15 Sekunden erhält. Der neue Test steht deshalb davor. Auch das spricht für die Aufteilung aus W-11.

### Reihenfolge der Behebung

1. **Sicherheit:** S-17, S-18, S-19, S-20, S-21, S-22, S-23, S-24, S-26, S-28.
   - S-27 ist eine fachliche Entscheidung.
2. **Kleine Wartbarkeitspunkte:** W-13, W-16, W-17, W-18, W-19.
3. **Größere Umbauten:** W-01 bis W-12, W-14, W-15 und W-20. Jeweils modulweise und abgestimmt, wie im Architekturumbau beschrieben.

---

# Erste Prüfung (28.11.2026)

## Nachprüfung am aktuellen Stand

Die folgenden Ergebnisse beziehen sich auf die heutigen Module. Die Fundstellen im ursprünglichen Bericht bleiben als Referenz für den damaligen Stand erhalten.

| Finding | Ergebnis |
| --- | --- |
| S-01 | Behoben. Eine Gruppenaufnahme darf der handelnden Person keine zusätzlichen personenbezogenen Sicht- oder Bearbeitungsrechte verschaffen. |
| S-02 | Behoben. Die Teammitgliedschaft am Eventtag wird bei der Rückmeldung erneut geprüft. Im angemeldeten Bereich gilt zusätzlich `service.respond`. Der einmalige E-Mail-Link ist für Teammitglieder auch ohne Konto nutzbar. Die Planung kann eine Einteilung zurückziehen. |
| S-03 | Behoben. Delegierte Konten und delegierte Kontenübertragungen benötigen vor einer neuen Benutzergruppen-Mitgliedschaft eine Bestätigung durch die Rechteverwaltung. Bei der Bestätigung werden bisherige Sitzungen und 2FA-Daten widerrufen. |
| S-04 | Behoben. Öffentliche Dateien haben ein IP-Limit, kurze Cache-Zeiten und einen ETag. Eine passende 304-Antwort lädt keine Dateibytes aus der Datenbank. |
| S-05 | Behoben. Änderungen an Freigaben, Bündeln, Gruppen und betroffenen Personen dürfen das letzte aktive Konto mit globaler Rechteverwaltung nicht entfernen. |
| S-06 | Behoben. Mailvorlagen erfordern eine wirksame Versandberechtigung auf der nötigen Stufe oder das globale Vorlagenrecht. Gruppen- und Standortfreigaben für den Versand bleiben zulässig. |
| S-07 | Behoben. Rundmails teilen sich je Konto ein Limit von 1.000 Empfängern pro Stunde. |
| S-08 | Behoben. Die Upload-Grenze greift pro Datei während des Einlesens. |
| S-09 | Behoben. Das Anmeldelimit pro Konto wird zusätzlich nach IP getrennt. Das IP-Limit bleibt bestehen. |
| S-10 | Bestätigt. Betriebsdokumentation und Startwarnung erläutern die notwendige Proxy-Konfiguration. |
| S-11 | Behoben. Archivierte Personen sind in der Mitgliedschaftshistorie nur mit dem passenden Archivierungsrecht sichtbar. |
| S-12 | Behoben. Standortfreigaben enden mit der Archivierung des Standorts. |
| S-13 | Behoben. Swagger ist standardmäßig auf die lokale Entwicklungsumgebung beschränkt. |
| S-14 | Behoben für neue Uploads und Veröffentlichungen. Gültige Dateivarianten werden akzeptiert. Eine Strukturprüfung weist unter anderem Skripte und Startaktionen zurück. Bereits veröffentlichte PDF-Dateien aus älteren Ständen durchlaufen diese Prüfung bei erneuter Veröffentlichung. |
| S-15 | Behoben. Die Simulation verwendet für gespeicherte Ansichten das Konto der simulierenden Person. |
| S-16 | Behoben. Benutzergruppen und ihre Mitglieder erfordern zusätzlich Rechteverwaltung. |
| F-01 | Behoben. Beide festen Links beziehen sich auf dieselbe neueste Ausgabe. Ohne Titelbild liefert nur dessen Link 404. |
| F-02 | Behoben. Nach einem befristeten Abschnitt bleibt ein vorhandener Restzeitraum erhalten. |
| F-03 | Behoben. Abmelden funktioniert auch mit abgelaufener Sitzung. |
| F-04 | Behoben. Ein laufender Speichervorgang sperrt weitere Speicherversuche im Kalender. |
| F-05 | Behoben. Die bestehende Zuordnung zu einem archivierten Ort bleibt bei der Bearbeitung erhalten. |
| F-06 | Bereits behoben. Der Dienstplan verwirft veraltete Antworten anhand der Abfrageversion. |
| F-07 | Behoben. Aktive Mitgliedschaften haben beim Zusammenführen Vorrang vor überschneidenden Austrittseinträgen. |
| F-08 | Behoben. Endgültige Versandfehler bereinigen den gespeicherten Inhalt. Die Verwaltung sieht die Zahl der Fehler, bei Kontoeinladungen auch den individuellen Status. |
| F-09 | Behoben. Beim Archivieren werden betroffene Einteilungen aufgehoben, anstehende Einsätze per E-Mail abgesagt und persönliche Ansichten aktualisiert. |
| F-10 | Behoben durch Hinweis. Die Personenauswahl markiert sichtbare zeitgleiche Einteilungen. Mehrere Dienste bleiben bei Bedarf möglich. |
| F-11 | Behoben. Personen mit Leserechten sehen keine Werte ausgeblendeter Felder. Wer bearbeiten darf, kann die Werte ausdrücklich löschen. |
| F-12 | Behoben. Das Feldlimit zählt nur aktive Felder. |
| F-13 | Behoben. Der Download verwendet UTF-8-BOM und Semikolon. Der Formelschutz bleibt erhalten. Der Reimport stellt geschützte Telefonnummern wieder her. |
| F-14 | Behoben durch Hinweis. Die Oberfläche erklärt beim Archivieren, dass die Freigaben nach dem Reaktivieren neu anzulegen sind. |
| F-15 | Behoben. Gruppenliste, Stichtag, Verlauf und Empfängersuche übernehmen nur Ergebnisse der jeweils aktuellen Anfrage. |
| F-16 | Behoben. Parallele Aktionen bleiben bis zur jeweiligen Fertigstellung sichtbar und ihre Fehlermeldungen bleiben erhalten. |
| F-17 | Behoben. Beim Bearbeiten bleiben unveränderte Zeiten erhalten. Beim Verschieben in die Zeitlücke erscheint die Fehlermeldung. |
| F-18 | Behoben. Bei einer Verbindungsstörung lässt sich die Sitzung erneut prüfen. Der API-Client leitet bei abgelaufener Anmeldung zurück zur Anmeldeseite. |
| F-19 | Behoben. Gemeindename, Entwürfe der Einstellungen und Importvorschau aktualisieren sich passend zum Vorgang. Archivieren verlangt eine Bestätigung. Die 2FA-Einrichtung bietet QR-Code, Abbrechen und einen Download der Wiederherstellungscodes. |
| F-20 | Behoben. HTTPS-Installationen brauchen eine gültige Absenderadresse außerhalb der Beispiel-Domain. |

## Umfang und Vorgehen

- Automatische Prüfungen: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm audit`.
- Manuelle Durchsicht aller Quelltexte unter `apps/api/src`, `apps/web/src`, `apps/web/public` und `packages/shared/src`. `apps/web/src/api.generated.ts` ist generiert und wurde nicht geprüft.
- Alle Befunde stammen aus dem Lesen des Codes. Keiner wurde durch Ausführen oder Ausnutzen bestätigt.
- Die Integrations- und E2E-Tests wurden nicht ausgeführt, weil sie Docker benötigen.

## Automatische Prüfungen

| Prüfung                             | Ergebnis                                   |
| ----------------------------------- | ------------------------------------------ |
| Typecheck (API, Web, Shared, E2E)   | ✅ ohne Fehler                             |
| ESLint und Prettier                 | ✅                                         |
| Unit-Tests                          | ✅ 13 von 13 bestanden, geringe Abdeckung  |
| `pnpm audit`                        | ✅ keine bekannten Schwachstellen          |

## Übersicht

| ID   | Schwere | Bereich      | Kurzbeschreibung                                                                |
| ---- | ------- | ------------ | ------------------------------------------------------------------------------- |
| S-01 | mittel  | Gruppen      | Mehr Personendaten sehen, indem man jemanden in die eigene Gruppe aufnimmt      |
| S-02 | mittel  | Dienstplan   | Rückmeldelinks bleiben gültig, wenn jemand aus dem Team entfernt wird           |
| S-03 | mittel  | Konten       | Konto aus einer delegierten Einladung behält spätere Rechte                     |
| S-04 | mittel  | Dokumente    | Öffentliche Downloads ohne Rate-Limit und ohne Caching                          |
| S-05 | mittel  | Rechte       | Das letzte Recht zur Rechteverwaltung lässt sich entfernen                      |
| S-06 | niedrig | Mail         | Mailvorlagen werden ohne Prüfung von Stufe und Geltungsbereich aufgelistet      |
| S-07 | niedrig | Mail         | Kein Versandlimit für Rundmails                                                 |
| S-08 | niedrig | Dokumente    | Titelbild-Limit greift erst nach dem Puffern von bis zu 15 MiB                  |
| S-09 | niedrig | Anmeldung    | Fremde Konten lassen sich durch Fehlversuche aussperren                         |
| S-10 | niedrig | Betrieb      | Ohne `TRUST_PROXY` teilen sich alle Nutzer ein Anmeldelimit                     |
| S-11 | niedrig | Gruppen      | Archivierte Personen in der Mitgliedschaftshistorie sichtbar                    |
| S-12 | niedrig | Rechte       | Rechte auf archivierte Standorte gelten weiter                                  |
| S-13 | niedrig | API          | `/api/docs` ohne Anmeldung erreichbar                                           |
| S-14 | niedrig | Dokumente    | Dateiprüfung lehnt gültige Dateien ab und lässt aktive PDF-Inhalte durch        |
| S-15 | niedrig | Rechte       | Simulation zeigt gespeicherte Ansichten der simulierten Person                  |
| S-16 | info    | Gruppen      | Mitglieder von Benutzergruppen sind für alle mit `group.read` sichtbar          |
| F-01 | mittel  | Dokumente    | Fester Titelbild-Link liefert das Bild einer älteren Ausgabe                    |
| F-02 | mittel  | Gruppen      | Befristeter Abschnitt beendet die ganze Mitgliedschaft                          |
| F-03 | mittel  | Frontend     | Abmelden schlägt nach Ablauf der Sitzung fehl                                   |
| F-04 | mittel  | Frontend     | Doppelklick auf „Speichern“ legt Termine doppelt an                             |
| F-05 | mittel  | Frontend     | Termin an archiviertem Ort wird beim Bearbeiten verlegt                         |
| F-06 | mittel  | Frontend     | Veraltete Antworten überschreiben neuere im Dienstplan                          |
| F-07 | niedrig | Personen     | Zusammenführen verliert aktive Mitgliedschaften                                 |
| F-08 | niedrig | Mail         | Endgültig fehlgeschlagene Mails werden nie als fehlgeschlagen markiert          |
| F-09 | niedrig | Dienstplan   | Archivierte Events lassen Einteilungen bestehen                                 |
| F-10 | niedrig | Dienstplan   | Dieselbe Person kann zeitgleich doppelt eingeteilt werden                       |
| F-11 | niedrig | Zusatzinfos  | Werte ausgeblendeter Felder lassen sich nicht löschen                           |
| F-12 | niedrig | Zusatzinfos  | Feldlimit zählt ausgeblendete Felder mit                                        |
| F-13 | niedrig | Personen     | CSV-Export verfälscht Telefonnummern und passt nicht zu deutschem Excel         |
| F-14 | niedrig | Rechte       | Reaktiviertes Rollenbündel stellt seine Freigaben nicht wieder her              |
| F-15 | niedrig | Frontend     | Weitere Wettläufe bei Gruppen, Historie und Empfängersuche                      |
| F-16 | niedrig | Frontend     | Fehler paralleler Aktionen gehen verloren                                       |
| F-17 | niedrig | Frontend     | Zeitumstellung verschiebt Termine beim Bearbeiten                               |
| F-18 | niedrig | Frontend     | Nach Serverausfall gilt man als abgemeldet                                      |
| F-19 | niedrig | Frontend     | Kleinere Fehler in Verwaltung, Import, Dokumenten und 2FA                       |
| F-20 | niedrig | Betrieb      | `MAIL_FROM` wird nicht geprüft                                                  |

---

## Sicherheit – mittel

### S-01: Mehr Personendaten sehen, indem man jemanden in die eigene Gruppe aufnimmt

- **Ort:** `apps/api/src/groups.ts:255-261` (`saveMember`)
- **Problem:** Bei einer neuen Mitgliedschaft wird nur geprüft, ob die handelnde Person die Zielperson über `personWhere(actor)` sieht. Das nutzt die Standardstufe 1 von `person.read`, also nur den Namen. Mit den Rechten, die man auf die Zielgruppe hat, wird das nicht verglichen.
- **Szenario:** Eine Person hat `person.read` auf Stufe 1 global (Namensverzeichnis) und das Bündel „Leitung“ auf Team T (`person.read` Stufe 3 und `membership.edit` auf Gruppe T). Sie nimmt eine beliebige Person P in T auf. Danach sieht sie Mail, Telefon und Adresse von P und darf ihr Mails schicken. Wiederholt man das, sind alle Personen offen.
- **Voraussetzung:** Ein breites, niedriges `person.read` zusätzlich zu Gruppenrechten. Diese Kombination ist realistisch.
- **Behebung:** Bei neuen Mitgliedschaften verlangen, dass die Person bereits auf der höchsten Stufe sichtbar ist, die die handelnde Person über diese Gruppe für `person.*` oder `mail.send` erhalten würde. Einfachere Variante: `allows(actor.rights, "person.read", target(P), 3)` voraussetzen.

### S-02: Rückmeldelinks bleiben gültig, wenn jemand aus dem Team entfernt wird

- **Ort:** `apps/api/src/planning.ts:921-944` (`getAttempt`), `planning.ts:951-987` (`respond`), `planning.controller.ts:417-463`
- **Problem:**
  - Bei der Antwort wird nur geprüft, ob etwas archiviert, abgelaufen oder schon beantwortet ist. Ob die Person am Tag des Events noch aktives Mitglied eines Teams des Dienstes ist (das prüft `candidateFilter` beim Anfragen), wird nicht erneut geprüft.
  - Das Recht `service.respond` wird im gesamten Backend nirgends geprüft.
  - Es gibt keinen Endpunkt, um eine Anfrage zurückzuziehen oder eine eingeteilte Person auszutragen. `demand` lehnt das Verringern nicht offener Positionen ab (`planning.ts:709-716`).
- **Szenario:** Eine Leitung nimmt Person P wegen eines Kinderschutzverdachts aus dem Kinderdienst-Team. Der offene Link von P bleibt bis zum Ablauf oder Eventbeginn gültig. P sagt zu, die Position wird `ACCEPTED`. Die Planung kann P nur entfernen, indem sie das ganze Event oder die Person archiviert.
- **Behebung:**
  - In `respond` die Berechtigung erneut prüfen: aktive Mitgliedschaft am `dayOf(startsAt)` in einem Team des Dienstes und `service.respond` für das Event. Beim Link-Weg dafür `Access.resolve(attempt.personId)` aufrufen.
  - Einen Endpunkt `positions/:id/withdraw` mit `service.assign` ergänzen, der den Versuch beendet und die Position wieder auf `OPEN` setzt.

### S-03: Konto aus einer delegierten Einladung behält spätere Rechte

- **Ort:** `apps/api/src/people.ts:386-392`, `people.ts:546-560`, `people.ts:849-853` (Zusammenführen), `groups.ts:293-299`
- **Problem:** `canManageIdentity` sperrt Mailänderungen und Einladungen nur für Personen, die gerade eine Mitgliedschaft in einer Benutzergruppe haben.
- **Szenario:**
  1. Jemand mit `person.edit` Stufe 3 und `person.invite` auf einem Standort trägt bei Person P (ohne Rechte) die eigene Mailadresse ein.
  2. Er lädt P ein und nimmt die Einladung selbst an. Das Konto entsteht mit seiner Adresse.
  3. Später nimmt die Rechteverwaltung P in eine Benutzergruppe wie „Büro“ auf. `saveMember` widerruft nur unbenutzte delegierte Einladungen. Das bestehende Konto bleibt, der Angreifer erbt die Rechte.
- **Variante:** Beim Zusammenführen (`person.merge`, ohne `access.manage`) kann das Konto einer Dublette auf eine Person ohne Rechte übertragen werden. Danach gilt dasselbe.
- **Behebung:** Am `UserAccount` speichern, ob es aus einer delegierten Einladung stammt. Beim Anlegen einer Benutzergruppen-Mitgliedschaft solche Konten blockieren, neu verifizieren lassen oder zumindest deutlich warnen. Beim Zusammenführen ebenso, wenn die Dublette ein Konto hat.

### S-04: Öffentliche Downloads ohne Rate-Limit und ohne Caching

- **Ort:** `apps/api/src/documents.controller.ts:178-224` (`@Public`-Routen), `documents.ts:218-243`, `app.ts:104-110` (`no-store` für alle `/api`-Pfade)
- **Problem:** Jeder Abruf von `/api/public/document-series/<slug>/latest/ausgabe.pdf` lädt das komplette PDF (bis 15 MiB) aus PostgreSQL in einen Node-Puffer, ohne Anmeldung. Es gibt kein Rate-Limit (`rateBucket` wird nur in `auth.ts` genutzt), kein ETag und keine 304-Antworten. `Cache-Control: no-store` verhindert Caching in Browser und CDN. Auch das Titelbild, das auf der Gemeinde-Website eingebunden werden soll, wird bei jedem Seitenaufruf neu aus der Datenbank geladen.
- **Szenario:** Etwa 100 parallele `curl`-Schleifen schieben Gigabytes durch PostgreSQL und Node. Speicher und Datenbank-Pool sind erschöpft.
- **Behebung:**
  - `/api/public/*` von `no-store` ausnehmen. Veröffentlichte Dateien sind unveränderlich, daher `Cache-Control: public, max-age=…` mit `ETag` aus der vorhandenen Spalte `checksum` setzen und `If-None-Match` mit 304 beantworten. Für die `latest`-Links eine kurze `max-age` wählen.
  - Die öffentlichen Routen per IP begrenzen.
  - Optional die Inhalte streamen oder nach `checksum` im Speicher zwischenspeichern.

### S-05: Das letzte Recht zur Rechteverwaltung lässt sich entfernen

- **Ort:** `apps/api/src/admin.ts:314-321` (`archiveGrant`), `admin.ts:237-311` (`saveGrant`), `admin.ts:184-235` (`saveBundle`, `archiveBundle`), Mitgliedschaften in Benutzergruppen in `groups.ts`
- **Problem:** Der Seed legt `access.manage` als einzige globale Freigabe auf der Gruppe „Administration“ an. Wird sie archiviert, auf ein anderes Recht geändert oder aus dem einzigen Bündel entfernt, hat niemand mehr `access.manage`.
- **Folge:** Weder Freigaben noch Mitgliedschaften in Benutzergruppen können noch geändert werden. Die Anwendung lässt sich nur direkt in der Datenbank reparieren.
- **Behebung:** In derselben Transaktion nach der Änderung prüfen, ob noch mindestens eine aktive Person global `access.manage` hat. Andernfalls mit 409 ablehnen. Das gilt für `archiveGrant`, `saveGrant`, `saveBundle`, `archiveBundle` sowie für das Beenden und Archivieren von Mitgliedschaften in Benutzergruppen.

---

## Sicherheit – niedrig

### S-06: Mailvorlagen ohne Prüfung von Stufe und Geltungsbereich

- **Ort:** `apps/api/src/admin.ts:372-378` (`templates`)
- **Problem:** Geprüft wird nur `actor.rights.some(r => ["mail.send", "mail.template.manage"].includes(r.permission))`. Stufe und Geltungsbereich werden ignoriert. Ein `mail.send` unterhalb der nötigen Stufe 3 reicht schon.
- **Behebung:** `allows(actor.rights, "mail.send") || allows(actor.rights, "mail.template.manage")` verwenden.

### S-07: Kein Versandlimit für Rundmails

- **Ort:** `apps/api/src/admin.ts:402-445`
- **Problem:** Wer `mail.send` hat (zum Beispiel über das Bündel „Leitung“), kann beliebig oft an je bis zu 500 Empfänger schreiben. Es ist kein offenes Relay, weil nur sichtbare Personen erreichbar sind. Der SMTP-Zugang der Gemeinde kann aber gedrosselt oder auf Sperrlisten gesetzt werden.
- **Behebung:** Ein Empfängerkontingent pro Person und Stunde über den vorhandenen `rateBucket`.

### S-08: Titelbild-Limit greift erst nach dem Puffern

- **Ort:** `apps/api/src/documents.controller.ts` (Multer mit `fileSize: documentPdfLimit + 1` für beide Felder), `documents.ts:56`
- **Problem:** Ein Request kann etwa 30 MiB (PDF und ein 15 MiB großes „Titelbild“) in den Speicher laden, bevor die 3-MiB-Grenze geprüft wird. Gleichzeitige Uploads sind nicht begrenzt. Nur Konten mit `document.manage` oder `settings.manage` kommen so weit.
- **Behebung:** Eigenes Limit pro Feld, zum Beispiel über einen eigenen Storage, der den Stream des Titelbilds nach 3 MiB abbricht.

### S-09: Fremde Konten lassen sich durch Fehlversuche aussperren

- **Ort:** `apps/api/src/auth.ts:100`
- **Problem:** Das Limit `login-account` erlaubt 12 Versuche in 15 Minuten. Jeder, der die Mailadresse kennt, kann ein Konto damit wiederholt aussperren.
- **Behebung:** Das Kontolimit mit der IP kombinieren oder nach Erreichen des Limits eine Verzögerung bzw. ein CAPTCHA statt einer harten Sperre verwenden.

### S-10: Ohne `TRUST_PROXY` teilen sich alle Nutzer ein Anmeldelimit

- **Ort:** `apps/api/src/app.ts:137-138`, `auth.ts:99`
- **Problem:** Hinter einem Reverse Proxy ohne korrektes `TRUST_PROXY` ist `req.ip` für alle Anfragen die Proxy-Adresse. Dann gilt das IP-Limit von 40 Anmeldungen in 15 Minuten für die ganze Gemeinde.
- **Behebung:** In der Betriebsdokumentation deutlicher hervorheben und beim Start warnen, wenn `APP_URL` HTTPS ist, die API aber nicht auf Loopback lauscht und `TRUST_PROXY` leer ist.

### S-11: Archivierte Personen in der Mitgliedschaftshistorie sichtbar

- **Ort:** `apps/api/src/groups.ts:199-205`
- **Problem:** Mit `history=true` entfällt der Filter `person: { archivedAt: null }`. Aus Datenschutzgründen archivierte Personen und zusammengeführte Dubletten erscheinen mit Name und ID für alle mit `group.read`. `People.find` blendet sie dagegen ohne `person.archive` aus.
- **Behebung:** Archivierte Personen in der Historie nur für Konten mit `person.archive` zeigen.

### S-12: Rechte auf archivierte Standorte gelten weiter

- **Ort:** `apps/api/src/admin.ts:118-133`, `access.ts:206-307`
- **Problem:** Beim Archivieren eines Standorts werden nur Eventgruppen geprüft. Auf den Standort begrenzte Freigaben bleiben wirksam, `Access.resolve` prüft den Archivstatus nicht.
- **Behebung:** In `Access.resolve` Freigaben auf archivierte Standorte überspringen oder das Archivieren mit aktiven Freigaben ablehnen.

### S-13: `/api/docs` ohne Anmeldung erreichbar

- **Ort:** `apps/api/src/app.ts:146`
- **Problem:** `SwaggerModule.setup` registriert die Route direkt in Express, am Guard vorbei. Die vollständige API-Beschreibung ist öffentlich.
- **Behebung:** Nur außerhalb der Produktion einbinden oder per Konfigurationsschalter steuern.

### S-14: Dateiprüfung lehnt gültige Dateien ab und lässt aktive PDF-Inhalte durch

- **Ort:** `apps/api/src/documents.ts:64-86`
- **Problem:**
  - Geprüft werden nur Anfangs- und Endbytes. JPEGs mit Daten nach `FFD9` (Samsung, MPF), PDFs mit Bytes vor `%PDF` und PNGs mit Daten nach `IEND` werden abgelehnt.
  - Eine Strukturprüfung findet nicht statt. PDFs mit JavaScript oder Launch-Aktionen werden öffentlich verteilt. Im Browser mildern `attachment` und die Sandbox-CSP das ab, in Desktop-Readern nicht. Vertretbar nur, solange die Hochladenden vertrauenswürdig sind.
- **Behebung:** Endmarker irgendwo suchen statt am Dateiende, `%PDF-` in den ersten 1024 Bytes akzeptieren. Bilder optional dekodieren (zum Beispiel mit `sharp`), um auch Pixelbomben abzufangen.

### S-15: Simulation zeigt gespeicherte Ansichten der simulierten Person

- **Ort:** `apps/api/src/people.ts:639-645`, `auth.ts:169-177`
- **Problem:** `simulate` übernimmt die `accountId` der simulierten Person. Wer `access.simulate` hat, kann über `GET /api/people/views` deren private Filter lesen.
- **Behebung:** In der Simulation die `accountId` der simulierenden Person verwenden oder die Ansichten leer zurückgeben.

### S-16: Mitglieder von Benutzergruppen sind sichtbar (Hinweis)

- **Ort:** `apps/api/src/groups.ts` (`list`, `members`)
- **Problem:** Benutzergruppen und ihre Mitglieder (also wer Büro- oder Adminrechte hat) sind für alle mit `group.read` auf diese Gruppen sichtbar. Wird das Bündel „Mitglied“ global vergeben, kann jedes Mitglied alle Administratoren auflisten.
- **Behebung:** Für Benutzergruppen zusätzlich `access.manage` oder ein eigenes Recht verlangen.

---

## Fehler

### F-01: Fester Titelbild-Link liefert das Bild einer älteren Ausgabe

- **Ort:** `apps/api/src/documents.ts:218-243`, `apps/web/src/pages/DocumentsPage.vue:274`
- **Problem:** Die Abfrage sucht die erste `COVER`-Datei über alle veröffentlichten Ausgaben der Serie. Hat die neueste Ausgabe kein Titelbild, liefert `/latest/titelbild` das Bild einer älteren Ausgabe. Die README beschreibt, dass beide Links zur neuesten Ausgabe gehören.
- **Frontend:** Der Titelbild-Link wird immer angezeigt, auch wenn die aktuelle Ausgabe kein Titelbild hat.
- **Behebung:** Erst die neueste veröffentlichte Ausgabe bestimmen, dann deren Datei laden (bei fehlendem Titelbild 404). Im Frontend `:cover="!!latest?.hasCover"` übergeben.

### F-02: Befristeter Abschnitt beendet die ganze Mitgliedschaft

- **Ort:** `apps/api/src/groups.ts:271-292`
- **Problem:** Eine Mitgliedschaft läuft ab 01.01.2026 unbefristet. Ein neuer Abschnitt vom 01.03. bis 01.04.2026 (etwa eine befristete andere Rolle) kürzt die bestehende Mitgliedschaft auf den 01.03. Der Rest ab 01.04. wird nicht neu angelegt. Die Person ist danach ohne Hinweis kein Mitglied mehr, in Benutzergruppen verliert sie ihre Rechte.
- **Behebung:** Wenn `current.validTo` leer oder später als das neue Ende ist, den Rest `[validTo, current.validTo)` mit Rolle und Status von `current` neu anlegen.

### F-03: Abmelden schlägt nach Ablauf der Sitzung fehl

- **Ort:** `apps/web/src/session.ts:31-35`, `apps/web/src/App.vue:101-106`, `apps/api/src/auth.controller.ts:42-51`
- **Problem:** `POST /api/auth/logout` ist nicht `@Public`. Ist die Sitzung abgelaufen, antwortet der Guard mit 401. `result()` wirft, `this.clear()` und die Weiterleitung laufen nicht.
- **Szenario:** Jemand kehrt am nächsten Tag zu einem offenen Tab zurück und klickt „Abmelden“. Es erscheint „Bitte melde dich an.“, Seitenleiste und Name bleiben stehen.
- **Behebung:** `try { … } finally { this.clear() }` im Frontend. Optional den Logout-Endpunkt `@Public` machen.

### F-04: Doppelklick auf „Speichern“ legt Termine doppelt an

- **Ort:** `apps/web/src/components/ScheduleForm.vue:115`, `apps/web/src/pages/Calendar.vue:196-219`
- **Problem:** Der Speichern-Knopf wird nur durch das eigene `busy` der ScheduleForm gesperrt, das nur das Laden der Orte abdeckt. Der eigentliche POST läuft im `useTask` des Kalenders.
- **Behebung:** Das `busy` des Kalenders als Prop in die ScheduleForm geben und für `:disable` verwenden.

### F-05: Termin an archiviertem Ort wird beim Bearbeiten verlegt

- **Ort:** `apps/web/src/components/ScheduleForm.vue:48-49`
- **Problem:** `/api/venues` liefert nur nicht archivierte Orte. Fehlt `props.item.venueId` in dieser Liste, wird `venueId` auf `venues[0]` gesetzt. Wer nur den Titel korrigiert, verlegt den Termin ohne Hinweis an einen anderen Ort.
- **Behebung:** Bei bestehenden Terminen den gespeicherten Ort behalten und als „(archiviert)“ anzeigen. Nur bei neuen Terminen automatisch vorauswählen.

### F-06: Veraltete Antworten überschreiben neuere im Dienstplan

- **Ort:** `apps/web/src/pages/ServicePlan.vue:45-59`
- **Problem:** `load()` hat keinen Versionsschutz wie `Calendar.vue:120-143`. Bei schnellem Blättern oder Tippen im Datumsfeld kann eine ältere Antwort zuletzt ankommen. Die Tabelle zeigt dann ein anderes Zeitfenster als die Überschrift, Anfrageknöpfe gehören zu den falschen Events.
- **Behebung:** Denselben `++version`-Vergleich wie in `Calendar.fetchRange` verwenden.

### F-07: Zusammenführen verliert aktive Mitgliedschaften

- **Ort:** `apps/api/src/people.ts:92-106` (`unoccupied`), `people.ts:867-906`
- **Problem:** Als belegt gelten alle nicht archivierten Mitgliedschaften, unabhängig vom Status. Hat der behaltene Datensatz einen alten Eintrag „ausgetreten“ ohne Ende und die Dublette eine aktive Mitgliedschaft, wird die aktive archiviert und nichts neu angelegt.
- **Behebung:** Nur aktive (und gegebenenfalls ausstehende) Mitgliedschaften als belegt werten oder Konflikte nach Status auflösen.

### F-08: Endgültig fehlgeschlagene Mails werden nie als fehlgeschlagen markiert

- **Ort:** `apps/api/src/mail.ts:93-97`, `mail.ts:155-156`, `mail.ts:220-236`
- **Problem:** Nach 5 Fehlversuchen stirbt der pg-boss-Job. Der Datensatz in `outboundMail` bleibt ohne `sentAt` und `canceledAt`, die verschlüsselte Nachricht bleibt unbegrenzt gespeichert. Da `enqueue` nach Schlüssel dedupliziert, kann derselbe Schlüssel (etwa eine Einladung oder ein Passwortlink) nie erneut gesendet werden. Niemand sieht den Fehler.
- **Behebung:** Eine Dead-Letter-Queue oder ein Handler für den letzten Versuch, der `failedAt` setzt und den Inhalt löscht. Fehlgeschlagene Mails in der Oberfläche anzeigen.

### F-09: Archivierte Events lassen Einteilungen bestehen

- **Ort:** `apps/api/src/planning.ts:543-555` (`archiveEvent`), `planning.ts:1038-1044`
- **Problem:** Nur `archivedAt` wird gesetzt. Angefragte und zugesagte Einteilungen bleiben, niemand wird benachrichtigt, der Dienst verschwindet ohne Hinweis aus „Meine Dienste“. Der Ablauf-Job schreibt später trotzdem noch auf das archivierte Event.
- **Behebung:** Beim Archivieren aktive Versuche beenden, Absagemails an Angefragte und Zugesagte einreihen und `changes.next(...)` auslösen.

### F-10: Dieselbe Person kann zeitgleich doppelt eingeteilt werden

- **Ort:** `apps/api/src/planning.ts:776-785` (`candidateFilter`)
- **Problem:** Ausgeschlossen werden nur aktive Versuche mit derselben `eventId` und `serviceId`. Eine Person kann für zwei Dienste im selben Event oder für überlappende Events eingeteilt werden. Ob das gewollt ist, ist unklar. Doppelbelegung derselben Position ist durch die Serializable-Transaktion ausgeschlossen.
- **Behebung (falls ungewollt):** Aktive Versuche ausschließen, deren Termin sich mit `[startsAt, endsAt)` überschneidet, oder zumindest einen Hinweis anzeigen.

### F-11: Werte ausgeblendeter Felder lassen sich nicht löschen

- **Ort:** `apps/api/src/event-data.ts:86-92`, `event-data.ts:273-292`, `event-data.ts:407-412`
- **Problem:** `validateValues` lehnt Eingaben für ausgeblendete Felder ab und übernimmt die alten Werte. Diese Werte werden weiter an alle mit `event.data.read` ausgeliefert. Sensible Notizen bleiben lesbar, nachdem das Feld ausgeblendet wurde.
- **Behebung:** `null` für ausgeblendete Felder zum Löschen akzeptieren oder eine Bereinigungsaktion für Admins anbieten.

### F-12: Feldlimit zählt ausgeblendete Felder mit

- **Ort:** `apps/api/src/event-data.ts:68-77`
- **Problem:** `updateFields` hängt alle früheren Felder als `archived: true` wieder an, die Längenprüfung zählt sie mit. Hatte ein Abschnitt einmal 30 Felder, kann kein neues mehr angelegt werden.
- **Behebung:** Nur aktive Felder zählen oder das Entfernen ausgeblendeter Felder ohne gespeicherte Werte erlauben.

### F-13: CSV-Export verfälscht Telefonnummern und passt nicht zu deutschem Excel

- **Ort:** `apps/api/src/people.ts:86-90` (`csvCell`), `people.ts:629-636`
- **Problem:**
  - Jeder Wert, der mit `+` oder `-` beginnt, bekommt ein `'` vorangestellt. Aus `+49 …` wird `'+49 …`. Excel zeigt das Apostroph in CSV-Dateien an, ein Reimport speichert den verfälschten Wert.
  - Ohne UTF-8-BOM und mit `,` als Trenner öffnet ein deutsches Excel die Datei in einer Spalte und mit kaputten Umlauten.
  - Der Schutz vor Formel-Injection selbst funktioniert.
- **Behebung:** Apostroph nur bei Werten setzen, die wie Formeln aussehen (nicht bei Telefon- oder Zahlenmustern), oder beim Import ein führendes `'` entfernen. BOM und `;` als Trenner ausgeben.

### F-14: Reaktiviertes Rollenbündel stellt seine Freigaben nicht wieder her

- **Ort:** `apps/api/src/admin.ts:222-235`
- **Problem:** Beim Archivieren eines Bündels werden alle seine Freigaben archiviert. Beim Reaktivieren kommen sie nicht zurück. Ein „Rückgängig“ lässt alle Betroffenen ohne Hinweis ohne diese Rechte.
- **Behebung:** Beim Reaktivieren die mit dem Bündel archivierten Freigaben wiederherstellen oder in der Oberfläche deutlich darauf hinweisen.

### F-15: Weitere Wettläufe bei Gruppen, Historie und Empfängersuche

- **Orte:**
  - `apps/web/src/pages/GroupsPage.vue:63-74, 91`: Der Schutz prüft nur `groupId`, nicht das Stichtagsdatum. Mitglieder können zu einem anderen Datum gehören als angezeigt.
  - `GroupsPage.vue:177-179` (`showHistory`): Ohne Schutz. Wechselt man während des Ladens die Gruppe, erscheint die Historie von A unter B.
  - `apps/web/src/pages/MailPage.vue:44`: Ändert sich der Suchtext während einer laufenden Suche, wird die Antwort verworfen und nicht neu gesucht. Mit „Alle sichtbaren Empfänger wählen“ kann man so mehr Empfänger auswählen, als der Suchtext vermuten lässt.
- **Behebung:** Versionszähler wie im Kalender, für die Mailsuche ein entprellter Watcher.

### F-16: Fehler paralleler Aktionen gehen verloren

- **Ort:** `apps/web/src/task.ts:10-24`
- **Problem:** Fehler und `busy` werden nur übernommen, wenn der Lauf noch der neueste ist. Startet während einer laufenden Aktion eine zweite, geht der Fehler der ersten verloren. `busy` wird außerdem falsch, sobald der neueste Lauf endet, obwohl ältere noch laufen.
- **Szenario:** Im Kalender wird ein Termin verschoben (PATCH) und sofort weitergeblättert. Schlägt der PATCH fehl, erscheint keine Meldung.
- **Behebung:** Änderungen getrennt von Ladevorgängen behandeln oder laufende Vorgänge für `busy` zählen und Fehler von Änderungen immer anzeigen.

### F-17: Zeitumstellung verschiebt Termine beim Bearbeiten

- **Ort:** `apps/web/src/date.ts:30-38`, `apps/web/src/pages/Calendar.vue:180`
- **Problem:**
  - Doppelte Stunde im Herbst: `fromBerlin` wählt immer das zweite Auftreten. Ein Termin um 00:30Z (erstes 02:30) wird beim Speichern ohne Zeitänderung auf 01:30Z verschoben.
  - Fehlende Stunde im Frühjahr: Zeiten in der Lücke ergeben `null`, Drag-and-drop tut dann ohne Meldung nichts.
- **Behebung:** In der ScheduleForm unveränderte Zeiten als ursprüngliches `startsAt`/`endsAt` zurücksenden. In `drop()` ebenfalls `calendar.timeInvalid` anzeigen.

### F-18: Nach Serverausfall gilt man als abgemeldet

- **Ort:** `apps/web/src/main.ts:75-80`, `apps/web/src/session.ts:23-25`
- **Problem:** Schlägt `/api/auth/me` mit Netzwerkfehler oder 5xx fehl, wird `loaded` trotzdem `true`, `actor` bleibt `null`. Bis zum Neuladen leitet jede Navigation auf `/anmelden`, obwohl das Cookie gültig ist. Ein 401 mitten in der Sitzung wird nur in `MyServices.vue` behandelt.
- **Behebung:** `loaded` nur bei Erfolg oder 401 setzen. Einen globalen 401-Handler (`onResponse`-Middleware des API-Clients) ergänzen.

### F-19: Kleinere Fehler in Verwaltung, Import, Dokumenten und 2FA

- `apps/web/src/App.vue:81-91`: Der Gemeindename in Seitenleiste und Kopfzeile wird nach dem Speichern der Einstellungen erst nach Neuladen aktualisiert.
- `apps/web/src/pages/AdminPage.vue:88`: `load()` überschreibt die Einstellungen. Speichert man einen Ort oder Standort, gehen ungespeicherte Änderungen im Einstellungsformular verloren.
- `apps/web/src/components/ImportDialog.vue:27-41`: Die erste Vorschau wird mit leerem Mapping geprüft, danach wird automatisch zugeordnet. Bei Kopfzeilen wie `firstname,lastname` erscheinen alle Zeilen ungültig, bis man erneut „Vorschau“ klickt.
- `apps/web/src/pages/EventPage.vue:83-88, 222-228` und `PersonPage.vue:105-115`: „Archivieren“ wirkt sofort ohne Bestätigung, direkt neben „Abbrechen“.
- `apps/web/src/pages/AccountPage.vue:212-236`: Kein QR-Code für die 2FA-Einrichtung, kein Abbrechen. `pattern="[0-9]{6}"` lehnt Codes mit Leerzeichen („123 456“) ab. Wiederherstellungscodes verschwinden beim Verlassen der Seite ohne Warnung, Kopieren oder Download.

### F-20: `MAIL_FROM` wird nicht geprüft

- **Ort:** `apps/api/src/config.ts:59`
- **Problem:** Standardwert ist `gemeinde@example.test`. Eine Produktivinstallation, die den Wert vergisst, versendet von einer ungültigen Domain und scheitert an SPF und DMARC.
- **Behebung:** Bei HTTPS-`APP_URL` einen gesetzten, nicht auf `example.test` endenden Wert verlangen.

---

## Geprüft und in Ordnung

- **Anmeldung und Sitzungen:** Argon2-Hashes, Dummy-Hash gegen Timing-Unterschiede, einheitliche Fehlermeldung, Session-Tokens mit 256 Bit nur als SHA-256-Digest gespeichert, Sitzungswiderruf bei Passwort-Reset und 2FA-Änderungen.
- **2FA:** TOTP mit Schutz gegen Wiederverwendung (`totpStep`), Geheimnis mit AES-256-GCM verschlüsselt, Einrichtung an Sitzung und 10 Minuten gebunden, Wiederherstellungscodes als Digest.
- **CSRF:** Prüfung von `Origin` und `Sec-Fetch-Site`, JSON-Pflicht außerhalb von Uploads, Cookie `httpOnly`, `SameSite=Lax`, bei HTTPS mit `__Host-`-Präfix.
- **Header:** Strikte CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS bei HTTPS. Downloads mit Sandbox-CSP und festem Dateinamen.
- **Rechteänderungen während eines Requests:** `WriteAuthorization` prüft Sitzung und wirksame Rechte erneut in der Schreibtransaktion.
- **Eingaben:** Zod an allen Eingängen, keine Mass Assignment, kein rohes SQL, UUID-Schlüssel in Zusatzinfos verhindern Prototype Pollution.
- **Entwürfe:** Unveröffentlichte Dokumente sind öffentlich nicht erreichbar, veröffentlichte nicht austauschbar.
- **Mail:** Nur Textmails, Links ausschließlich aus `APP_URL` (keine Host-Header-Manipulation), Tokens im URL-Fragment, TLS-Pflicht für entfernte SMTP-Server.
- **Rückmeldelinks:** HMAC mit 256 Bit, nur Digest gespeichert, nicht wiederverwendbar, einheitliche 410-Antwort gegen Aufzählung, Rate-Limit pro IP.
- **Frontend:** Kein `v-html`, `innerHTML` oder `eval`, Weiterleitung nach Anmeldung nur auf interne Pfade, nichts in `localStorage`, der Service Worker speichert keine API-Antworten.
- **Seed:** Keine Standardpasswörter, `ADMIN_PASSWORD` ist Pflicht.
- **Abhängigkeiten:** `pnpm audit` ohne Befund.

## Empfohlene Reihenfolge

1. S-01, S-02, S-03 (Rechte und Datenschutz)
2. S-05 und S-04 (Aussperren, Verfügbarkeit)
3. F-01, F-02, F-03, F-04, F-05 (sichtbare Fehler)
4. Übrige niedrige Befunde, dazu Tests für die behobenen Punkte
