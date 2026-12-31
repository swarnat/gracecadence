# Gemeindeplanung

Die Anwendung deckt die Personen- und Gruppenverwaltung sowie die Besetzung eines Gottesdienstes ab. Die fachlichen Abnahmen stehen in [docs/ROADMAP.md](docs/ROADMAP.md).

## Benutzerhandbuch

Das [Benutzerhandbuch](pages/index.md) erklärt die Bedienung der Gemeindeplanung. Nach `pnpm install` kannst du es mit `pnpm docs:dev` lokal öffnen. `pnpm docs:build` erstellt die statische Website unter `pages/.vitepress/dist`. Mit `pnpm docs:preview` kannst du den Build ansehen.

## Designsystem

Der [Originalexport des Designsystems](docs/design-system/README.md) enthält Tokens, Komponenten und HTML-Vorschauen. Die Anwendung lädt die [CSS-Tokens](docs/design-system/tokens.css) und die [Komponentenstile](docs/design-system/components/bundle.css) aus diesem Export. Die Anpassungen für Quasar und die Seiten stehen in [style.css](apps/web/src/style.css). Das Handbuch verwendet dieselben Farb- und Schriftvorgaben.

## Lokal starten

Voraussetzungen sind Make, Node.js ab 22.12, pnpm 10, Docker, Docker Compose und ffmpeg.

```sh
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
```

Trage den erzeugten Wert in `APP_SECRET` und ein individuelles Passwort in `ADMIN_PASSWORD` ein. Setze `PASSWORD_MIN_LENGTH` auf die gewünschte Mindestlänge (8 bis 128, Standard 12). Die Einstellung gilt für das erste Bürokonto, Einladungen und zurückgesetzte Passwörter. Eine Änderung wird beim nächsten Start der API wirksam. `ADMIN_EMAIL` ist die E-Mail-Adresse des ersten Bürokontos. Die Mailadresse und das Passwort werden nur beim ersten Anlegen des Kontos verwendet.

Die optionalen Bereiche und lokalen Erweiterungen sind unter [Module und Plugins](docs/PLUGINS.md) beschrieben.

```sh
make start
```

`make start` installiert die Abhängigkeiten, startet PostgreSQL und Mailpit, führt die Datenbankmigrationen aus, legt die Startdaten an und startet API und Web-Oberfläche. Mit `Strg+C` beendest du API und Web-Oberfläche. Mit `docker compose stop` hältst du auch PostgreSQL und Mailpit an.

- Die Oberfläche ist unter <http://localhost:5173> erreichbar.
- Mailpit sammelt lokale Einladungen, Dienstanfragen und Erinnerungen unter <http://localhost:18025>.
- Die API-Dokumentation liegt unter <http://localhost:3000/api/docs>. Der Health-Endpunkt ist `GET /health`.

Unter **Verwaltung** legst du einen Standort, die Eventgruppe, einen Ort und eine Dienstkategorie an. Unter **Gruppen** legst du ein Team an und pflegst seine Mitglieder. Ein Dienst verknüpft die Kategorie mit dem Team. Erstelle im **Kalender** ein Event, öffne es und setze den Bedarf. Bei jeder offenen Position bietet die Anwendung passende Teammitglieder an. Jede Anfrage enthält einen einmaligen Antwortlink.

Unter **Verwaltung → Eventgruppen** stellst du die Kalenderfarbe einer Eventgruppe ein. Die Farbe gilt für ihre Termine in der Wochen- und Monatsansicht. Einzeltermine ohne Eventgruppe erscheinen neutral.

## Veranstaltungstypen und Einträge

Unter **Verwaltung → Veranstaltungstypen** legst du eine Struktur fest. **Zusatzinfos der Veranstaltung** werden einmal pro Event erfasst. **Felder pro Eintrag** bilden wiederholbare Datensätze, etwa eine Teilnehmendenliste. Zur Auswahl stehen Text, Langtext, Zahl, Datum, Ja/Nein und eine Auswahlliste. Du kannst Felder als Pflichtfeld oder für die Listenansicht markieren.

Ordne den Typ in der Veranstaltungsdetailseite unter **Zusatzinfos** zu. Dort kannst du die Eventdaten bearbeiten, Einträge erfassen und aus der Liste zur Detailansicht wechseln. In der **Liste** des Kalenders erscheinen die dafür markierten Zusatzinfos. Ausgeblendete Felder bleiben mit ihren vorhandenen Werten in der Detailansicht. Eine Typzuordnung mit erfassten Daten bleibt erhalten.

Die Felder sind intern. Kalenderrechte allein geben keinen Zugriff auf diese Daten. `event.data.read` erlaubt das Lesen und `event.data.edit` auch das Bearbeiten im vergebenen Geltungsbereich. Das Büro kann diese Daten für die Veranstaltungen verwalten, die es öffnen darf. `settings.manage` verwaltet die Veranstaltungstypen.

## Dokumente und Serien

Unter **Dokumente** lädst du einzelne PDFs hoch oder legst eine Serie wie „Kircheninformation“ an. Jede Ausgabe erhält ein Ausgabedatum und in einer Serie auch ein Titelbild. Du kannst Entwürfe bearbeiten und ihre Dateien prüfen, bevor du sie veröffentlichst. Zugriff auf die Dokumentenverwaltung haben Konten mit dem globalen Recht `document.manage` oder `settings.manage`.

- Jede veröffentlichte Ausgabe hat eigene Links für das PDF und gegebenenfalls für das Titelbild. Die Links sind ohne Anmeldung abrufbar.
- Die beiden festen Links unter **Aktuelle Ausgabe** liefern das PDF und das Titelbild der veröffentlichten Ausgabe mit dem neuesten Ausgabedatum. Die Link-Kennung einer Serie bleibt auch beim Umbenennen fest. Ziehst du die aktuelle Ausgabe zurück, wechseln die Links zur vorigen veröffentlichten Ausgabe.
- PDFs bis 15 MiB werden als Download angeboten. Titelbilder bis 3 MiB können als JPG oder PNG hochgeladen und direkt auf anderen Webseiten eingebunden werden. Dateien liegen zusammen mit den übrigen Daten in PostgreSQL und sind im Datenbank-Backup enthalten. Hinter einem Reverse Proxy muss dessen Upload-Limit für das gemeinsame Formular mindestens 19 MiB betragen, damit beide Dateien in ihrer maximalen Größe ankommen.

## Abkündigungen

Unter **Abkündigungen** lädst du JPG- oder PNG-Bilder bis 10 MiB mit einem Löschdatum hoch und erzeugst aus einer Auswahl ein MP4-Video in 1080p. `announcement.manage` erlaubt das Hochladen und Löschen, `announcement.download` das Erzeugen und Herunterladen des Videos. Beide Rechte öffnen die Liste, keines schließt das andere ein. Neue Installationen geben dem Bündel **Büro** beide Rechte, in bestehenden ergänzt du sie unter **Rollen und Rechte**.

- **ffmpeg** mit `libx264` muss auf dem API-Server im Suchpfad liegen, unter Debian und Ubuntu über das Paket `ffmpeg`. Fehlt es, schlägt nur die Videoerzeugung mit einer Meldung fehl. Während der Erzeugung belegt ein temporärer Ordner bis zu 350 MB. Pro API-Prozess entsteht immer nur ein Video gleichzeitig. Ein Reverse Proxy muss Antwortzeiten bis zu drei Minuten zulassen.
- Die Bilder werden am Tag nach dem Löschdatum gelöscht, um 0:01 Uhr Berliner Zeit und zusätzlich bei jedem Start der API. Ab 0 Uhr sind sie nicht mehr abrufbar. Das Audit-Log behält Dateiname, Löschdatum, Größe und Löschzeitpunkt. Datenbank-Backups enthalten die Bilder, bis du die Backups entfernst.

## Prüfungen und Build

```sh
pnpm check
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
pnpm docs:build
```

`pnpm check` führt die statische Prüfung und die Unit-Tests mit Coverage ohne Datenbank, Mailserver oder Browser aus. `pnpm quality` führt die statische Prüfung aus. `pnpm lint`, `pnpm typecheck`, `pnpm arch:check`, `pnpm knip` und `pnpm quality:config` lassen sich einzeln starten. `pnpm test` startet die Unit-Tests, `pnpm test:coverage` zusätzlich die Messung. `pnpm build` baut die Anwendung.

- **TypeScript** prüft mit `strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`, `noImplicitOverride` und `noFallthroughCasesInSwitch`. Die Prüfung umfasst Node, Vue, Unit- und Integrationstests, Playwright und die VitePress-Konfiguration. Optionale Eigenschaften behalten die TypeScript-Standardsemantik.
- **ESLint** verwendet `strictTypeChecked` für handgeschriebenes TypeScript und die Skripte der Vue-Komponenten, ergänzt um die empfohlenen Vue-Regeln und die vorhandenen Architekturregeln. Warnungen schlagen im Lint-Schritt fehl. Normale Stringverkettung mit Zahlen und kurze Pfeilfunktionen mit `void`-Ergebnis sind erlaubt. Nest-Modulklassen dürfen ausschließlich aus einem Decorator bestehen. Für die synchron arbeitenden In-Memory-Adapter der Serien-Tests gilt eine Ausnahme von `require-await`, damit sie denselben asynchronen Vertrag wie der Datenbankadapter abbilden.
- **SonarJS** meldet identische Bedingungen und Ausdrücke. Für handgeschriebene Anwendungsfunktionen gilt eine kognitive Komplexität von höchstens 25. Die Grenze soll verschachtelte Fachlogik sichtbar machen. Testabläufe zählen bei dieser Komplexitätsregel nicht mit.
- **Prettier** ist der Formatter. `pnpm format` schreibt die Formatierung, `pnpm lint` prüft sie. `eslint-config-prettier` steht am Ende der ESLint-Konfiguration, damit Formatregeln von ESLint und Vue Prettier nicht widersprechen.
- **Knip** prüft Dateien, Exporte und Abhängigkeiten über die Workspace-Grenzen. Nest-Bootstrap, Seed, OpenAPI-Generator, Service Worker, VitePress-Theme sowie Testdateien gelten als Einstiegspunkte. Die öffentlichen Modul- und Vertragsexporte bilden die Paketgrenzen ab. Importierte Command- und Query-Registrierungen gehören zum regulären Abhängigkeitsgraphen. Der generierte OpenAPI-Client ist aus der statischen Quellcodeanalyse ausgenommen. Für den Vue-Compiler gibt es eine gezielte Ausnahme, weil dependency-cruiser ihn dynamisch lädt.
- **Vitest** misst Unit-Coverage mit dem versionsgleichen V8-Provider. Die Eingabemuster zählen auch ungetestete handgeschriebene Dateien in API, Web und Bibliotheken einschließlich Vue-Komponenten und Service Worker. Die Befehle für Unit-Tests wählen `vitest.unit.config.mjs` ausdrücklich aus. Die API findet ihre Integrationstests mit der Discovery des eigenen Workspaces. Die Berichte unter `coverage/unit/` enthalten HTML, JSON, LCOV und `workspaces.json` mit der Zusammenfassung pro Workspace. Die CI speichert sie als Artefakt **unit-coverage**. Die Werte zeigen nur die von Unit-Tests ausgeführten Zeilen, Anweisungen, Funktionen und Zweige. Die Integrationstests und Browserabnahmen laufen separat. Für Coverage gilt keine Mindestquote.

Die lokale Unit-Messung umfasst rund 10 % der Zeilen und 7 % der Zweige. Die größten Lücken liegen in der Vue-Oberfläche, den API-Adaptern und den Modulabläufen, die bisher vor allem in Integrations- und Browsertests ausgeführt werden. Die Berichte weisen diese Dateien auch bei null Treffern aus.

Die Konfigurationstests prüfen unsichere Typzugriffe, unbehandelte Promises, ungenutzten Code und das Zusammenspiel von ESLint und Prettier anhand absichtlich fehlerhafter Beispiele. Die fachliche Pilotabnahme M4-02 und das Öffnen des optionalen `.col`-Exports mit allen Liedern in SongBeamer stehen weiterhin aus.

Die Integrations- und Browserprüfungen starten eigene PostgreSQL-16- und Mailpit-Container. Playwright prüft die PWA und die Abnahmen für Gruppenrechte, Austritt und Dienstbesetzung. Der Workflow unter `.github/workflows/ci.yml` führt dieselben Prüfungen aus und prüft den generierten OpenAPI-Stand. Lokal lassen sich dieselben Prüfungen auch mit einem frischen, temporären PostgreSQL-Testdatensatz und einem separaten Mailpit starten. Setze dafür gemeinsam `GEMEINDE_TEST_DATABASE_URL`, `GEMEINDE_TEST_MAIL_URL` und `GEMEINDE_TEST_SMTP_PORT`. Die Datenbank wird migriert und mit Testkonten initialisiert. Verwende für jeden Lauf eine leere Testdatenbank.

Der CI-Runner ist auf Ubuntu 24.04 festgelegt, damit die im Projekt gebundene Playwright-Version ihre Chromium-Abhängigkeiten installieren kann.

`pnpm api:generate` aktualisiert das API-Schema und die Version des Web-Clients. Prisma-Schema und SQL-Migrationen liegen unter `apps/api/prisma`. Für eine neue Schemaänderung erstellst du mit `pnpm --filter @gemeinde/api exec prisma migrate dev --name <name>` und gesetzter `DATABASE_URL` eine weitere Migration.

Für den Betrieb auf einem Server gibt es ein Docker-Image und eine Compose-Konfiguration unter `deploy/`. Die Anleitung mit Sicherung, Wiederherstellung und Schlüsselwechsel steht unter [Betrieb und Sicherung](pages/betrieb.md). `pnpm test:deployment` installiert diese Konfiguration in einem eigenen Projekt, stellt eine Sicherung wieder her und räumt danach auf. Die CI führt den Test bei jeder Änderung aus.

Der Workflow `.github/workflows/security-audit.yml` prüft die Abhängigkeiten täglich mit `pnpm audit`. Behebe eine Meldung mit einem Update oder einer Vorgabe unter `overrides` in `pnpm-workspace.yaml`.

Ohne Docker wird der Build mit `pnpm --filter @gemeinde/api start` auf einem gemeinsamen Origin ausgeliefert. Setze `APP_URL` auf die genaue Browser-Adresse dieses Origins. Für einen HTTPS-Origin verwendet die Anwendung sichere Session-Cookies. Der Service Worker erlaubt die Installation der PWA und zeigt bei Verbindungsabbruch eine Offline-Seite. Personen- und Einsatzdaten bleiben auf dem Server.

HTTP ist nur für lokale Browser-Adressen zulässig. Für den Betrieb hinter einem Reverse Proxy setzt du `APP_URL` auf dessen HTTPS-Origin und `TRUST_PROXY` auf die tatsächlichen IP-Adressen oder Netze des Proxys. Die API lauscht standardmäßig auf Loopback. Wenn der Proxy in einem separaten Container läuft, setzt du `API_HOST` auf die passende Adresse im privaten Netz. SMTP-Verbindungen zu entfernten Servern und Verbindungen mit SMTP-Anmeldung müssen verschlüsselt sein. Setze bei HTTPS `MAIL_FROM` auf eine gültige Absenderadresse deiner Domain. Die lokale Beispieladresse ist dafür unzulässig.

Auch bei einem Reverse Proxy auf demselben Rechner muss `TRUST_PROXY` korrekt gesetzt sein. Andernfalls zählt jede Anfrage zum IP-Limit des Proxys. Dann sperren wenige Fehlversuche die Anmeldung für alle. Bei HTTPS ohne gesetztes `TRUST_PROXY` protokolliert die Anwendung beim Start eine Warnung. Die Swagger-Oberfläche unter `/api/docs` ist standardmäßig nur in der lokalen Entwicklung aktiv. `ENABLE_API_DOCS=true` schaltet sie ausdrücklich frei.

Beim Wechsel auf die HTTPS-Cookies ist eine erneute Anmeldung nötig. Die 2FA-Einrichtung verlangt das aktuelle Passwort und muss innerhalb von zehn Minuten in derselben Sitzung abgeschlossen werden.

Konten mit dem Recht **Rollen und Rechte verwalten** brauchen einen zweiten Faktor. Ohne ihn erreichen sie nur **Mein Konto**. Bei einer `APP_URL` mit HTTPS gilt das immer. Lokal schaltest du es mit `REQUIRE_SECOND_FACTOR=true` ein. Verliert die einzige Person mit diesem Recht ihr Gerät und alle Wiederherstellungscodes, setzt der Betrieb den Faktor in der Datenbank zurück und beendet dabei alle Sitzungen des Kontos:

```sql
BEGIN;
UPDATE "UserAccount" SET "totpSecret" = NULL, "totpPending" = NULL, "totpStep" = NULL
  WHERE email = 'adresse@example.org';
UPDATE "Session" SET "revokedAt" = now()
  WHERE "revokedAt" IS NULL AND "accountId" =
    (SELECT id FROM "UserAccount" WHERE email = 'adresse@example.org');
UPDATE "RecoveryCode" SET "usedAt" = now()
  WHERE "usedAt" IS NULL AND "personId" =
    (SELECT "personId" FROM "UserAccount" WHERE email = 'adresse@example.org');
COMMIT;
```

Offene Einladungen für Personen mit Benutzergruppenrollen aus einer früheren Version werden von der Rechteverwaltung erneut ausgestellt.

## Fachliche Konventionen

- Terminzeiten werden in UTC gespeichert und in Europe/Berlin angezeigt. Bei der Zeitumstellung im Herbst verwendet ein neu eingegebener doppeldeutiger Zeitpunkt die spätere Uhrzeit. Mitgliedschaften beginnen am gewählten Berliner Kalendertag und enden zu Beginn des angegebenen Enddatums.
- Rechte kommen aus aktiven Mitgliedschaften in aktiven Benutzergruppen. Eine Freigabe kann ein Rollenbündel oder ein Einzelrecht auf eine Gruppe, Eventgruppe oder einen Standort begrenzen. Für Bündel muss der Geltungsbereich für alle enthaltenen Rechte zulässig sein.
- Rollen und Aufgaben im Team bleiben bei einer Dienstabsage bestehen. Die Position wird wieder offen und jeder Anfrageversuch bleibt im Verlauf.
- SMTP-Aufträge und fachliche Änderungen werden in derselben Datenbanktransaktion angelegt. Erinnerungen und Terminänderungen erhalten eindeutige Auftragsschlüssel. Bei einem SMTP-Verbindungsabbruch nach der Annahme durch den Mailserver kann eine Wiederholung technisch eine zweite Zustellung auslösen. Beide Zustellungen verwenden dieselbe Message-ID.
