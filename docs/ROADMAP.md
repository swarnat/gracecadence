# Roadmap: Gemeinde-Software

Grundlage: [PLAN/PLAN.md](PLAN/PLAN.md) (primär) und [PLAN/PLAN2.md](PLAN/PLAN2.md) (sekundär). Stand: 28.11.2026.

## 1. Kurzfassung und Leitprinzip

- **Leitszenario:** Besetzung eines Sonntagsgottesdienstes. Das Büro legt den Termin an, die Gottesdienstleitung fragt Ehrenamtliche an und organisiert Ersatz, jede angefragte Person sieht ihren aktuellen Einsatz.
- **Erfolgskriterium:** Nach vier Sonntagen gibt die Leitung ihre parallele Dienstplanliste auf.
- **Vorgehen:** Ein knappes Fundament (M0), dann vertikale Etappen. Jede Etappe ist für eine echte Gemeinde nutzbar und hat ein Abnahmeszenario aus dem Gemeindealltag. Rechte-, Felder- und Mitgliedschaftsmodell werden von Anfang an vollständig entworfen, damit spätere Module ohne Umbau passen.
- **Detailgrad:** M0–M7 sind bis auf Einzelaufgaben ausgeplant. M8 und Finanzen sind Milestones mit Aufgabenpaketen und werden vor Beginn verfeinert.
- **Alternative Reihenfolge:** Liegt der größte Aufwand der Pilotgemeinde bei Freizeiten oder Kinderangeboten, rückt M5 direkt hinter M1.

## 2. Technische Leitentscheidungen

| Thema | Entscheidung |
|---|---|
| Repo | pnpm-Monorepo: `apps/api` (NestJS), `apps/web` (Quasar), `packages/contracts` (Zod-Schemas, DTO-Typen, Rechte-Katalog), `packages/foundation`, `packages/backend` |
| Mandanten | Eine Instanz pro Gemeinde. Standort (Campus) ist trotzdem überall als Dimension vorgesehen. |
| Datenbank | PostgreSQL 16, Zugriff über Prisma (Raw-SQL nur, wo Rechte-Queries es erfordern) |
| Backend | NestJS mit fachlichem Modulschnitt, API-first, OpenAPI über `@nestjs/swagger` |
| Frontend | Vue 3, Quasar (Vite), Pinia, Vue Router, vue-i18n (zuerst Deutsch). Responsive und PWA, mobile-first für „Meine Dienste“. Native Apps (Capacitor) frühestens ab M6. |
| Auth | Eigene Auth: argon2, serverseitige Session in Postgres mit httpOnly-Cookie, Einladungs- und Reset-Tokens, TOTP-2FA (Pflicht für `access.manage`). OIDC/SSO erst in M8. |
| Jobs und Mail | pg-boss (kein Redis), nodemailer, in der Entwicklung Mailpit |
| Audit | Prisma-Extension schreibt jede Änderung ins Audit-Log. Stammdaten und Planung werden archiviert, Personendaten lassen sich endgültig löschen, auch ihre Kopien im Audit-Log. |
| Zeit | Speicherung in UTC, Darstellung in Europe/Berlin |
| Qualität | ESLint/Prettier, Vitest, Integrationstests mit Testcontainers (echtes Postgres), Playwright-E2E für die Abnahmeszenarien, GitHub Actions |
| Entwicklung | docker-compose mit Postgres und Mailpit |

## 3. Fachliche Kernentscheidungen

Diese Entscheidungen gelten ab M1 und dürfen später nicht ohne Migration geändert werden.

- **Person ≠ Benutzerkonto.** `Person` mit optionalem `UserAccount`. Kinder und Gäste haben kein Konto. Eine angenommene Einladung verknüpft ein Konto mit der bestehenden Person, deren Zugehörigkeiten bleiben erhalten.
- **Gruppe als Universalcontainer.** Gruppe → Gruppentyp → Rollen. Teams, Benutzergruppen und später Anmeldegruppen sind Gruppen unterschiedlichen Typs. **Benutzergruppe** (Rechtevergabe) und **Eventgruppe** (Planungsteam) sind fachlich getrennt (PLAN.md, Verbindliche Anforderungen).
- **Mitgliedschaft zeitlich.** Rolle, Status, `gültig_von`/`gültig_bis` und Statushistorie. Alle Rechte- und Anwesenheitsfragen beziehen sich auf einen Stichtag.
- **Eventgruppe.** Eigenes Objekt, das Events besitzt und als Geltungsbereich für Rechte dient.
- **Rechtevergabe.** `Grant(Empfänger = Benutzergruppe [optional Rolle], Inhalt = Rollenbündel oder Einzelrecht, Geltungsbereich = global | Gruppe | Eventgruppe | Standort)`. Die Auflösung ist additiv. Wirksam sind nur aktive Mitgliedschaften zum Stichtag in aktiven Gruppen (Gruppenstatus Entwurf und archiviert vergibt keine Rechte).
- **Rechte-Katalog.** Von Anfang an vollständig benannt, auch für spätere Module (`song.assign`, `post.publish`, `service.assign`, `agenda.edit` …). Nur so ist Anforderung 8 ohne Umbau abnehmbar.
- **Sicherheitslevel pro Feld.** Fünf Stufen (Namen, Allgemeine Info, Kontaktdetails, Leiterdetails, Administration). Zentral in der Serialisierung durchgesetzt, damit Profil, Suche, Export, Platzhalter und API gleich reagieren.
- **Erklärbarkeit.** Ein Endpunkt beantwortet „Warum darf X das auf Z?“. Eine Simulationsansicht zeigt das System mit den Rechten einer anderen Person.
- **Dienst.** Dienstzuteilung = Event × Dienst × Position mit Status offen / angefragt / zugesagt / abgesagt / Tausch ausstehend. Eine Absage ändert nie die Teammitgliedschaft.
- **Termin ≠ Treffen, Anmeldung ≠ Zusage ≠ Anwesenheit.** Drei getrennte Konzepte, jede Kennzahl nutzt genau eines davon.

## 4. Milestone-Übersicht

| Milestone | Inhalt | Quelle | Detailgrad |
|---|---|---|---|
| M0 | Projektfundament (technisch) | PLAN2 Phase 0 | fein |
| M1 | Personen, Gruppen, Rechte | PLAN Etappe 1, PLAN2 Phase 0/1 | fein |
| M2 | Erster Gottesdienst (erste produktive Version) | PLAN Etappe 2 | fein |
| M4 | Wöchentliche Planung, zuerst Ablaufpläne | PLAN Etappe 3 | fein |
| M3 | Pilotbetrieb nach Abnahme der Ablaufpläne | PLAN Pilotbetrieb | zurückgestellt |
| M5 | Anmeldung und Durchführung | PLAN Etappe 4 | fein |
| M6 | Kommunikation und Begleitung | PLAN Etappe 5 | fein |
| M7 | Auswertung und Öffentlichkeit | PLAN Etappe 6 | fein |
| M8 | Ökosystem (optional) | PLAN2 Phase 7 | grob |
| F | Finanzen (eigener Entscheidungsweg) | PLAN Finanzen, PLAN2 4.17 | grob |

```
M0 ──► M1 ──► M2 ──► M4 (Ablaufpläne) ──► M3 (Pilot)
              │
              ├──► weitere M4-Pakete ──► M7
              ├──► M5      (Check-in nutzt Termine aus M2/M4)
              ├──► M6
              ├──► M8
              └──► F       (braucht nur Personen aus M1)
```

---

## 5. Milestones mit Aufgaben

Aufgabenformat: **ID Titel** — Beschreibung. *Bereich*, *Abhängig von*, *Akzeptanz*. Jede Aufgabe hat Story-Größe (0,5–2 Tage).

### M0 – Projektfundament

**Ziel:** Ein lauffähiges, getestetes Gerüst, auf dem M1 ohne Infrastrukturarbeit beginnen kann.

- **M0-01 Monorepo-Gerüst** — pnpm-Workspaces, gemeinsame TS-Konfiguration, ESLint/Prettier, `packages/shared`. *infra* · Abh.: – · Akzeptanz: `pnpm install && pnpm lint && pnpm typecheck` laufen durch.
- **M0-02 Entwicklungsumgebung** — docker-compose mit Postgres 16 und Mailpit, `.env.example`, README mit Startanleitung. *infra* · Abh.: M0-01 · Akzeptanz: `docker compose up` startet beide Dienste.
- **M0-03 NestJS-Grundgerüst** — Config-Modul, strukturiertes Logging, globale Validierung (Zod aus shared), einheitlicher Fehlerfilter, Health-Endpunkt, OpenAPI unter `/api/docs`. *api* · Abh.: M0-01 · Akzeptanz: `/health` antwortet, OpenAPI ist abrufbar, ungültige Eingabe liefert ein einheitliches Fehlerformat.
- **M0-04 Prisma-Setup** — Schema-Grundstruktur, Migrations-Workflow, Seed-Gerüst, Prisma-Service. *api* · Abh.: M0-02, M0-03 · Akzeptanz: `pnpm db:migrate` und `pnpm db:seed` laufen auf leerer DB.
- **M0-05 Quasar-App-Gerüst** — Layout (Desktop und Mobil), Router, Pinia, vue-i18n (DE), aus OpenAPI generierter API-Client, PWA-Modus. *web* · Abh.: M0-03 · Akzeptanz: App startet, ruft `/health` über den generierten Client ab, ist als PWA installierbar.
- **M0-06 Teststruktur** — Vitest für api/web/shared, Integrationstests mit Testcontainers, Playwright-Gerüst mit einem Smoke-Test. *infra* · Abh.: M0-04, M0-05 · Akzeptanz: Je ein Beispieltest pro Ebene läuft lokal.
- **M0-07 CI-Pipeline** — GitHub Actions: lint, typecheck, Unit-/Integrationstests, build. *infra* · Abh.: M0-06 · Akzeptanz: Pipeline ist auf einem Pull Request grün.
- **M0-08 Audit-Log** — Prisma-Extension, die wer/was/wann/vorher/nachher je Änderung speichert, Abfrage-Service. *api* · Abh.: M0-04 · Akzeptanz: Eine Änderung an einer Testentität erzeugt einen Eintrag mit Akteur und Diff.
- **M0-09 Mail-Service und Job-Queue** — pg-boss, nodemailer, Mailvorlagen mit Platzhaltern, Wiederholung bei Fehlern. *api* · Abh.: M0-02, M0-04 · Akzeptanz: Eine Testmail aus einer Vorlage erscheint in Mailpit. Fehlgeschlagene Jobs werden wiederholt.

**Abnahme M0:** `pnpm dev` startet API und Web, CI ist grün, eine Testmail kommt in Mailpit an.

### M1 – Personen, Gruppen und Rechte

**Ziel:** PLAN Etappe 1 und PLAN2 Phase 0/1. Rechtemodell vollständig, Personen- und Gruppenverwaltung nutzbar.

#### Stammdaten und Auth

- **M1-01 Gemeinde, Standorte, Personenstatus** — Gemeindeeinstellungen, Standorte (Campus), pflegbare Personenstatus. *api, web* · Abh.: M0-04, M0-05 · Akzeptanz: Admin legt zwei Standorte und drei Status an, Änderungen stehen im Audit-Log.
- **M1-02 Person und Beziehungen** — Person mit Stammfeldern, Beziehungen (Ehepartner, Kind, Elternteil), Standort und Status, optionales Konto. *api* · Abh.: M1-01 · Akzeptanz: Ein Kind ohne Konto wird mit zwei Elternteilen angelegt und ist über die Beziehung auffindbar.
- **M1-03 Login und Session** — UserAccount, argon2, Login/Logout, serverseitige Session, Passwort-Reset per Mail, Rate-Limit. *api, web* · Abh.: M0-09, M1-02 · Akzeptanz: Login, Logout und Reset funktionieren, Reset-Token ist einmalig und läuft ab.
- **M1-04 Einladungen** — Einladung per Mail, Status offen/angenommen, erneut senden. Die Annahme verknüpft ein Konto mit der bestehenden Person. *api, web* · Abh.: M1-03 · Akzeptanz: Eine Person mit zwei Mitgliedschaften nimmt die Einladung an und hat danach dieselben Mitgliedschaften.
- **M1-05 TOTP-2FA** — Aktivierung, für `access.manage` Pflicht, Verifizierung beim Login, Wiederherstellungscodes. *api, web* · Abh.: M1-03 · Akzeptanz: Mit aktiver 2FA ist der Login ohne gültigen Code nicht möglich.

#### Gruppen

- **M1-06 Gruppentypen und Gruppen** — Gruppentyp mit Rollenvorlagen, Gruppe mit Status Entwurf/aktiv/beendet/archiviert, Hierarchie (Ober-/Untergruppe). *api* · Abh.: M1-02 · Akzeptanz: Typ „Team“ mit Rollen Leitung/Mitglied, Untergruppe wird korrekt unter der Obergruppe geführt.
- **M1-07 Mitgliedschaften** — Rolle, Status, `gültig_von`/`gültig_bis`, Statushistorie, Abfrage „Mitglieder zum Stichtag“. *api* · Abh.: M1-06 · Akzeptanz: Austritt zum 15. Mai: Abfrage zum 1. März liefert die Person, zum 1. Juni nicht.
- **M1-08 Eventgruppen** — Planungsteams (z. B. „Sonntagsgottesdienste“, „Jugendgottesdienste“) mit Zuordnung zu Standort. *api* · Abh.: M1-01 · Akzeptanz: Zwei Eventgruppen sind anlegbar und als Geltungsbereich auswählbar.

#### Rechte-Engine

- **M1-09 Rechte-Katalog** — Vollständiger Katalog benannter Rechte in `packages/shared` mit Beschreibung, Geltungsbereichstyp und Sicherheitslevel. *shared* · Abh.: M0-01 · Akzeptanz: Katalog enthält Rechte für alle Module bis M6, jedes mit erlaubten Scope-Typen. Test prüft Eindeutigkeit.
- **M1-10 Rollenbündel und Grants** — Datenmodell und Service für Rollenbündel und Grants (Empfänger, Inhalt, Geltungsbereich). *api* · Abh.: M1-07, M1-08, M1-09 · Akzeptanz: Grant „Musikredaktion → `song.assign` auf Eventgruppe Sonntagsgottesdienste“ ist speicherbar. Ein ungültiger Scope-Typ wird abgelehnt.
- **M1-11 Rechte-Resolver** — Berechnet wirksame Rechte einer Person zum Stichtag (additiv, nur aktive Mitgliedschaften und Gruppen), mit Cache und Invalidierung bei Mitgliedschafts- und Grant-Änderungen. *api* · Abh.: M1-10 · Akzeptanz: Unit-Tests: Rechte aus zwei Mitgliedschaften addieren sich. Nach Austritt entfällt nur das Recht aus dieser Mitgliedschaft. Gruppe im Entwurf vergibt nichts.
- **M1-12 Guard und Query-Scoping** — Decorator `@Require(permission, scopeResolver)` und Helper, der Listen-Queries auf erlaubte Ziele einschränkt. *api* · Abh.: M1-11 · Akzeptanz: Direkter Endpunktaufruf ohne Recht liefert 403, Listen enthalten nur erlaubte Einträge.
- **M1-13 Feldsicherheit** — Sicherheitslevel je Feld, zentraler Feldfilter in der Serialisierung, wirksam in Profil, Suche und Export. *api* · Abh.: M1-11 · Akzeptanz: Teamleitung sieht den Namen, die vertrauliche Büronotiz nicht. Das gilt auch in Suche und Export.
- **M1-14 Erklär- und Simulationsfunktion** — Endpunkt „Warum darf X das auf Z?“ mit Herkunft (Gruppe, Rolle, Grant), Simulationsmodus für Admins. *api, web* · Abh.: M1-11 · Akzeptanz: Admin kann nachvollziehen, warum eine Person ein Feld sieht oder nicht sieht (Abnahme Phase 0).
- **M1-15 Startprofile** — Seed der Rollenbündel Büro, Leitung, Mitglied. *api* · Abh.: M1-10 · Akzeptanz: Frische Installation hat die drei Profile mit sinnvollen Rechten.

#### Personenverwaltung

- **M1-16 Personenliste** — Filter, Suche, Spaltenkonfiguration, gespeicherte Ansichten, rechtegefiltert. *api, web* · Abh.: M1-12, M1-13 · Akzeptanz: Leitung sieht nur Personen, für die sie Rechte hat. Gespeicherter Filter bleibt erhalten.
- **M1-17 Personendetail und Historie** — Anzeigen und Bearbeiten, Änderungshistorie aus dem Audit-Log. *web, api* · Abh.: M1-16, M0-08 · Akzeptanz: Jede Änderung ist mit Akteur und Zeitpunkt sichtbar.
- **M1-18 CSV-Import** — Mapping, Vorschau, Dublettenprüfung beim Import. *api, web* · Abh.: M1-16 · Akzeptanz: Import mit zwei Dubletten markiert diese vor dem Speichern.
- **M1-19 Dubletten zusammenführen** — Konfliktansicht bei widersprüchlichen Angaben, Umhängen von Mitgliedschaften und Einsätzen. *api, web* · Abh.: M1-18 · Akzeptanz: Nach dem Zusammenführen sind Mitgliedschaften und bisherige Einsätze unter der behaltenen Person auffindbar.
- **M1-20 Archivieren** — Personen archivieren statt löschen, aus Standardlisten ausblenden, wieder aktivierbar. *api, web* · Abh.: M1-16 · Akzeptanz: Archivierte Person taucht in Listen und Empfängerauswahl nicht auf, ist aber im Archiv auffindbar.
- **M1-21 CSV-Export** — Export mit Feldrechten. *api* · Abh.: M1-13, M1-16 · Akzeptanz: Export enthält keine Felder oberhalb des Levels des Exportierenden.

#### UI und Kommunikation

- **M1-22 Gruppenverwaltung (UI)** — Mitglieder pflegen, Rollen ändern, Austritt mit Datum, Mitgliederliste drucken. *web* · Abh.: M1-07, M1-12 · Akzeptanz: Leitung pflegt Mitglieder des eigenen Teams. Im Team ohne Recht sind die Aktionen nicht verfügbar.
- **M1-23 Admin-UI für Rollen und Grants** — Rollenbündel und Grants verwalten, Empfänger, Aktion und Zielgruppe sind in einem Dialog festlegbar. *web* · Abh.: M1-10 · Akzeptanz: Der Grant aus M1-10 ist ohne API-Zugriff anlegbar.
- **M1-24 E-Mail an Person oder Gruppe** — Empfängerauswahl rechtegefiltert, Vorlagen und Platzhalter. *api, web* · Abh.: M0-09, M1-12 · Akzeptanz: Empfängerliste enthält nur Personen, die der Absender sehen darf.
- **M1-25 E2E-Abnahme M1** — Playwright-Szenarien siehe unten. *infra* · Abh.: alle M1-Aufgaben.

**Abnahme M1 (E2E):**
1. Eine Person gehört zwei Teams an und leitet eines. Im eigenen Team pflegt sie Mitglieder, im zweiten hat sie nur die dort vorgesehenen Mitgliedsrechte.
2. Die Musikredaktion hat `song.assign` für „Sonntagsgottesdienste“ und nur Leserecht für „Jugendgottesdienste“. Auch beim direkten API-Aufruf kann sie dort nichts ändern (Anforderung 8).
3. Austritt im Mai: Zugriff aus dieser Mitgliedschaft endet, die Mitgliederliste vom März bleibt unverändert, Rechte aus weiteren Mitgliedschaften bleiben (Anforderung 7).

### M2 – Erster Gottesdienst

**Ziel:** PLAN Etappe 2. Erste produktiv nutzbare Version.

- **M2-01 Orte und Räume** — Stammdaten für Veranstaltungsorte mit Raum oder Adresse (noch ohne Buchung). *api, web* · Abh.: M1-01 · Akzeptanz: „Saal“ und „Gemeindehaus“ sind angelegt und wählbar.
- **M2-02 Kalender-Grundlage** — Einzeltermin mit Datum, Beginn, Ende, Ort. Wochen- und Monatsansicht, Filter nach Eventgruppe. *api, web* · Abh.: M2-01, M1-08, M1-12 · Akzeptanz: Termine erscheinen in beiden Ansichten, Filter „Jugendgottesdienste“ zeigt nur dessen sichtbare Termine (Anf. 4, 6).
- **M2-03 Event am Termin** — Event mit Zuordnung zur Eventgruppe, Verschieben per Drag-and-drop mit Rechteprüfung, Link zum Event aus dem Kalender. *api, web* · Abh.: M2-02 · Akzeptanz: Verschieben ohne Recht ist nicht möglich. Ein im Kalender angelegtes Event führt direkt zu seiner Detailseite (Anf. 6).
- **M2-04 Dienstkategorien und Dienste** — Kategorien (Technik, Musik, Welcome …), Dienste mit Verknüpfung zu einem Team (Gruppe). *api, web* · Abh.: M1-07 · Akzeptanz: Dienst „Begrüßung“ ist mit dem Team „Welcome“ verknüpft.
- **M2-05 Dienstbedarf** — Anzahl Positionen je Dienst und Event, erzeugt offene Positionen. *api* · Abh.: M2-03, M2-04 · Akzeptanz: Bedarf 2 erzeugt zwei offene Positionen.
- **M2-06 Dienstplan-Matrix** — Events × Dienste, offene Positionen hervorgehoben. *web* · Abh.: M2-05 · Akzeptanz: Leitung erkennt auf einen Blick jede offene Position.
- **M2-07 Personen anfragen** — Vorschläge aus dem verknüpften Team, Anfrage-Mail mit sicherem Antwortlink. *api, web* · Abh.: M2-05, M0-09 · Akzeptanz: Mail geht ein, Link funktioniert ohne separates Login und ist nur für diese Anfrage gültig.
- **M2-08 Zusage und Absage** — Antwort per Web und Link, Absage öffnet genau diese Position, Teamrolle bleibt unberührt. *api, web* · Abh.: M2-07 · Akzeptanz: Nach Absage ist die Position offen und die Mitgliedschaft unverändert.
- **M2-09 Ersatz anfragen** — Neue Anfrage für die offene Position, Statusverlauf je Position. *api, web* · Abh.: M2-08 · Akzeptanz: Verlauf zeigt angefragt → abgesagt → neu angefragt → zugesagt.
- **M2-10 Erinnerung bei offenen Anfragen** — pg-boss-Job, Frist konfigurierbar, keine doppelten Erinnerungen. *api* · Abh.: M2-07 · Akzeptanz: Nach Ablauf der Frist genau eine Erinnerung.
- **M2-11 Meine Dienste** — Mobile-first Übersicht eigener Einsätze mit aktuellem Ort und Zeit, Antworten direkt aus der Liste. *web* · Abh.: M2-08 · Akzeptanz: Nach Ortswechsel zeigt die Übersicht sofort die neuen Angaben (Anf. 4).
- **M2-12 Änderungsbenachrichtigung** — Eingeteilte erhalten Mail bei Änderung von Ort oder Zeit. *api* · Abh.: M2-03, M0-09 · Akzeptanz: Änderung 10 Uhr/Saal → 11 Uhr/Gemeindehaus löst genau eine Mail je betroffener Person aus.
- **M2-13 Rechteanbindung** — `event.edit`, `service.assign` je Eventgruppe in allen M2-Endpunkten und Oberflächen. *api, web* · Abh.: M1-12, M2-03 · Akzeptanz: Person mit Recht nur für „Sonntagsgottesdienste“ kann dort besetzen, bei „Jugendgottesdienste“ nicht.
- **M2-14 E2E-Abnahme M2** — Szenario unten als Playwright-Test. *infra* · Abh.: M2-01 bis M2-13.

**Abnahme M2 (E2E):** Für die Begrüßung werden zwei Personen gebraucht. Nach einer Zusage und einer Absage ist genau eine Position offen. Erst die Zusage der Ersatzperson vervollständigt die Besetzung. Die Teamrolle der absagenden Person bleibt unverändert.

### M3 – Pilotbetrieb (zurückgestellt)

**Startvoraussetzung:** Die Gemeindeplanung kann einen realen Gottesdienst mit Ablaufpunkten, Zeiten, Aufgaben und Liedern durchplanen. Die Leitung nimmt diesen Teil von M4 ab, bevor Pilotdaten übernommen oder Einladungen verschickt werden.

**Ziel:** Erfolgskriterium aus PLAN.md erreichen.

- **M3-01 Deployment** — Docker-Images, Reverse Proxy mit HTTPS, Backup und Restore für Postgres, Monitoring-Grundlagen. *infra* · Abh.: M2-14 · Akzeptanz: Restore-Test aus Backup gelingt.
- **M3-02 Datenübernahme** — Import der Pilotpersonen und -teams (nutzt M1-18), Einladungen versenden. *api, infra* · Abh.: M3-01 · Akzeptanz: Alle Pilotpersonen sind erfasst, Dubletten geklärt.
- **M3-03 Kurzanleitungen** — Je eine Seite für Büro, Leitung und Ehrenamtliche. *Doku* · Abh.: M2-14 · Akzeptanz: Eine Testperson löst die Kernaufgabe allein anhand der Anleitung.
- **M3-04 Nachspielen eines Sonntags** — Ein vergangener Sonntag mit tatsächlicher kurzfristiger Absage wird im System nachgestellt. *Pilot* · Abh.: M3-02, M3-03 · Akzeptanz: Ablauf funktioniert ohne Rückgriff auf die alte Liste.
- **M3-05 Vier Sonntage live** — Planung von vier aufeinanderfolgenden Sonntagen, wöchentliche Feedback-Runde, Fehlerliste. *Pilot* · Abh.: M3-04 · Akzeptanz: siehe unten.

**Abnahme M3:** Alle Beteiligten erkennen den aktuellen Stand selbst, jede offene Position bleibt sichtbar, eine Ersatzperson wird ohne parallele Liste angefragt und bestätigt. Danach gibt die Leitung ihre Liste auf.

---

## 6. Spätere Milestones

Der Ablaufplan aus M4 kommt vor dem Pilot. M4–M6 (Stand: 30.11.2026) und M7 (Stand: 01.01.2027) sind in Einzelaufgaben geplant. M8 und Finanzen werden vor Beginn verfeinert.

### Gemeinsame Regeln für M4–M7

Diese Regeln gelten zusätzlich zur Definition of Done (Abschnitt 8) für jede Aufgabe aus M4–M7.

- **Modulschnitt:** Neue Fachbereiche folgen dem [Architekturumbau](ARCHITEKTUR-UMSTELLUNG.md). Ein neues Modul bekommt `domain/`, `application/`, `public.ts` unter `packages/backend/src/modules/<modul>/`, Verträge unter `packages/contracts/src/<modul>.ts` und einen Prisma-Adapter unter `apps/api/src/infrastructure/<modul>/`. Seine Modelle stehen in `apps/api/src/database-model-owners.ts`. `pnpm arch:check` ist grün und es gibt keine neuen Übergangskanten.
- **Commands und Queries:** Jede fachliche Aktion ist als versionierter Command oder versionierte Query registriert, z. B. `resources.book.v1`. Für jeden neuen Command werden Eingabe, Rechte, Fehlerfälle, Transaktionsgrenze und Tests dokumentiert, und zwar im passenden Abschnitt von `ARCHITEKTUR-UMSTELLUNG.md`.
- **Modulübergreifende Wirkungen:** Synchrone Lesezugriffe laufen über öffentliche Modulverträge. Asynchrone Folgen wie Mails, Benachrichtigungen und Routinen laufen über versionierte Domain Events in der transaktionalen Outbox mit pg-boss. Jede Wirkung hat einen fachlichen Idempotenzschlüssel.
- **Rechte:** Der Rechte-Katalog enthält die benötigten Rechte bereits (M1-09). Neue Rechte werden nur ergänzt, wenn die Aufgabe das ausdrücklich nennt. Jede Aufgabe testet „kein Recht“ und „Recht nur in anderem Geltungsbereich“.
- **Endnutzer-Doku:** Jede Aufgabe mit sichtbarer Änderung aktualisiert die passende Seite unter `pages/` im selben Änderungssatz.
- **Größe:** Die Angabe in Personentagen (PT) ist eine Schätzung für eine Person mit Projektkenntnis, inklusive Tests und Doku.

### M4 – Wöchentliche Planung (PLAN Etappe 3)

**Ziel:** Wiederkehrende Gottesdienste entstehen aus Serien und Vorlagen. Abwesenheiten, Tausch und Raumbuchungen laufen im System. Änderungen an einem Einzeltermin zeigen vorher ihre Folgen und informieren genau die Betroffenen.

**Technischer Stand am 01.12.2026.** M4-01, M4-03 bis M4-22 sowie M4-24 und M4-25 sind umgesetzt. Die lokale Prüfung bestand 71 Unit-Tests, 40 Integrationstests mit PostgreSQL 17 und Mailpit sowie alle 12 Playwright-Tests in Chromium. Der Browserlauf umfasst das Abnahmeszenario M4-26. Generierung, Architekturprüfung, Lint, Typprüfung, Build und Dokumentationsbuild sind erfolgreich.

**Nachbesserungen für M4-05, M4-06 und M4-19.** Bei Datumsverschiebungen bestimmt der ursprünglich gewählte Termin den Bearbeitungsumfang. Abgelöste Einzeltermine behalten Datum, Uhrzeit und Ort und zählen weiterhin zur Serie. Ein regulärer Termin kann nach der Verschiebung am selben Tag stattfinden. Der tägliche Job ergänzt nur fehlende Plätze der aktuellen Wiederholungsregel. Der Bearbeitungsdialog lädt die gespeicherte Regel für „dieser und folgende“ und „alle“. Vorschau und Bestätigung übernehmen denselben Regelentwurf. Entfallene Serientermine speichern nach der Archivierung einen `ChangeNotice` und `appointment.rescheduled.v1` mit der neuen Revision und Absagekennzeichen. Pro Person und Termin geht eine Absage mit allen betroffenen Diensten an Eingeteilte. Personen mit Ablaufaufgaben oder Buchungen erhalten ebenfalls eine Absage, sofern sie keine Diensteinteilung für den Termin hatten. Der Versand verwirft veraltete Änderungsmails.

**Fachliche Abnahme (M4-02) offen.** Eine planende Person der Pilotgemeinde muss einen realen Gottesdienst planen und drucken. M3 beginnt nach dem Abnahmeprotokoll der Leitung.

#### Implementierungsstandards

Die Empfehlungen E4-1 bis E4-7 gelten für diese Implementierung als technische Defaults. Die Bestätigung durch die Pilotgemeinde bleibt Gegenstand der fachlichen Abnahme.

| Nr. | Frage | Implementierungsdefault |
|---|---|---|
| E4-1 | Serientermine materialisieren oder virtuell berechnen? | **Materialisieren.** Jeder Serientermin ist ein `Appointment` mit `seriesId` und `occurrenceDate`. Events, Positionen, Ablauf und Buchungen hängen weiterhin an einem echten Termin. Ein täglicher Job erzeugt Termine bis zu einem Horizont von 12 Monaten. |
| E4-2 | Wie wird die Wiederholungsregel gespeichert? | Als strukturierte Felder (Frequenz wöchentlich/monatlich, Intervall, Wochentage, n-ter Wochentag, Ende per Datum oder Anzahl) statt als RRULE-Text. Berechnet wird in `Europe/Berlin`, gespeichert in UTC. Für die Expansion darf eine Bibliothek verwendet werden. Die Domain-Tests decken die Zeitumstellung ab. |
| E4-3 | Was passiert mit Zusagen nach einer Zeit- oder Ortsänderung? | Standard: Betroffene werden informiert und die Zusage bleibt gültig. Im Änderungsdialog kann man pro Änderung „erneut bestätigen lassen“ wählen. |
| E4-4 | Braucht ein Diensttausch die Freigabe der Leitung? | Standard: nein. Nimmt die Ersatzperson an, ist der Tausch wirksam. Pro Eventgruppe lässt sich „Tausch braucht Freigabe der Leitung“ einschalten. |
| E4-5 | Wie hängen Veranstaltungsort und Raum zusammen? | Ein Veranstaltungsort kann mit einer Ressource vom Typ Raum verknüpft sein. Ein Termin an diesem Ort erzeugt automatisch eine Buchung oder Buchungsanfrage. |
| E4-6 | Wie werden Überschneidungen verhindert? | Ein Exclusion-Constraint in Postgres (`btree_gist`, `tstzrange`) gilt für bestätigte Buchungen. Die Anwendung prüft vorher und zeigt Konflikte an. Die Datenbank garantiert das Ergebnis auch bei parallelen Bestätigungen. |
| E4-7 | Freitext oder Stammdaten für Arrangements? | **Stammdaten** je Lied. Vorhandene Freitextangaben im Ablauf bleiben als Altangabe lesbar, bis sie jemand ersetzt. |

#### Datenmodell und Module

| Modul | Neue oder geänderte Modelle |
|---|---|
| Veranstaltungen (`events`) | `AppointmentSeries` (Regel, Startzeit lokal, Dauer, Ort, Horizont, Vorlage). `Appointment` erhält `seriesId`, `occurrenceDate`, `detached` und eindeutig `(seriesId, occurrenceDate)`. `SeriesSkip` für ausgelassene Termine. `EventTemplate` mit Eventgruppe, Veranstaltungstyp, Dauer, Ort, Dienstbedarf und Ressourcenbedarf. `ChangeNotice` für den Änderungsvorgang mit Vorher/Nachher und gewählter Option. |
| Dienstplanung (`service-planning`) | `Absence` (Person, Zeitraum, Grund mit Level Leiterdetails). `ServicePreference` (Person, Dienst, bevorzugt/ungern, max. Einsätze pro Monat). `SwapRequest` (Position, abgebende Person, vorgeschlagene Person oder Team, Status, Ablauf). `AssignmentAttempt` erhält `reconfirm`. Eventgruppe erhält `swapNeedsApproval`. |
| Ressourcen (`resources`, neu) | `Resource` (Name, Art Raum/Fahrzeug/Technik, Standort, Freigabemodus, freigebende Gruppe, optional Veranstaltungsort). `Booking` (Ressource, Zeitraum, Termin-Bezug, Status angefragt/bestätigt/abgelehnt/storniert, anfragende und entscheidende Person, Begründung). |
| Lieder (`songs`) | `Song.search` als generierte `tsvector`-Spalte mit GIN-Index, zusätzlich `pg_trgm`. `SongArrangement` (Lied, Name, Standardtonart, Noten-PDF, optional SongBeamer-Variante). Ablaufpunkt-Lied erhält `arrangementId`. |
| Konten (`accounts`) | `CalendarFeedToken` (Person, Art, Digest, widerrufen am). |

#### Aufgaben

##### Ablaufplan (Pilot-Gate)

- **M4-01 Ablaufplan für einen Gottesdienst** — Umfang siehe Abnahme unten. *api, web* · Abh.: M2-14 · Status: umgesetzt.
- **M4-02 Fachliche Abnahme Ablaufplan** — Eine planende Person der Pilotgemeinde plant einen realen Gottesdienst mit Programmpunkten, Teamverantwortung, Aufgaben und Liedern und druckt ihn. Mängel werden als Aufgaben erfasst und behoben. *Pilot* · Abh.: M4-01 · Status: fachliche Abnahme offen · Größe: 1 PT · Akzeptanz: Abnahmeprotokoll der Leitung liegt vor. Erst danach startet M3.

**Abnahme M4-01 vor Pilotbeginn:** Eine planende Person erfasst einen Gottesdienstablauf und verschiebt einen Programmpunkt. Die folgenden Zeiten ändern sich automatisch. Der Dienst weist dem Punkt sein Team zu. Zwei Aufgaben am selben Punkt lassen sich bei Bedarf separat besetzen. Ein Liedtext ist aus dem Plan abrufbar. Eine eingeschränkte Musikredaktion kann Lieder nur im erlaubten Geltungsbereich zuordnen.

##### Serien und Vorlagen

- **M4-03 Wiederholungsregel (Domain)** — Value Object für die Regel aus E4-2 mit Validierung und Expansion für einen Zeitraum, Ausnahmen „ausgelassen“ und „abgelöst“. *backend* · Abh.: – · Größe: 1,5 PT · Akzeptanz: Unit-Tests für „jeden Sonntag 10 Uhr“ über beide Zeitumstellungen, „1. und 3. Sonntag im Monat“, „letzter Sonntag“, Ende per Datum und per Anzahl. Ein 10-Uhr-Termin bleibt nach der Umstellung 10 Uhr Ortszeit.
- **M4-04 Serien anlegen und Termine erzeugen** — `calendar.series.create.v1` legt Serie und Termine bis zum Horizont in einer Transaktion an. Ein täglicher pg-boss-Job verlängert alle aktiven Serien. Rechte: `calendar.edit` für die Eventgruppe. *api* · Abh.: M4-03 · Größe: 2 PT · Akzeptanz: Ein zweiter Joblauf erzeugt keine Dubletten. Ohne Recht auf die Eventgruppe antwortet der Command mit 403. Archivierte Orte werden abgelehnt.
- **M4-05 Serie bearbeiten** — `calendar.series.update.v1` mit Umfang „nur dieser Termin“, „dieser und folgende“ (teilt die Serie) und „alle“. Abgelöste Einzeltermine bleiben unberührt. Termine mit Einteilungen, Ablauf oder Buchungen werden archiviert statt gelöscht und laufen durch die Änderungsfolgen (M4-18). *api* · Abh.: M4-04 · Größe: 2 PT · Akzeptanz: „Ab dem 3. Termin 11 Uhr“ erzeugt eine zweite Serie. Die ersten beiden Termine und ein vorher einzeln verschobener Termin bleiben gleich.
- **M4-06 Kalender-UI für Serien** — Wiederholung im Termindialog, Serienkennzeichen im Kalender. Beim Verschieben per Drag-and-drop und beim Bearbeiten fragt die Oberfläche nach dem Umfang. *web* · Abh.: M4-05 · Größe: 1,5 PT · Akzeptanz: Funktioniert auf Smartphone-Breite. Der gewählte Umfang landet unverändert im Command.
- **M4-07 Event-Vorlagen** — `event-templates.create|update|archive.v1` mit Eventgruppe, Veranstaltungstyp (bringt Ablaufvorlage mit), Dauer, Ort, Dienstbedarf (Dienst × Anzahl) und Ressourcenbedarf. Rechte: `eventGroup.manage`. Verwaltungsseite unter den Eventgruppen. *api, web* · Abh.: M2-05 · Größe: 2 PT · Akzeptanz: Die Vorlage „Sonntagsgottesdienst“ mit 2 × Begrüßung und 1 × Ton ist speicherbar. Dienste aus einem anderen Standort werden abgelehnt.
- **M4-08 Events aus Serie und Vorlage** — Eine Serie mit Vorlage erzeugt je Termin Event, offene Positionen und, nach M4-17, Buchungsanfragen. Den Ablauf übernimmt man wie bisher aus der Vorlage des Veranstaltungstyps. Änderungen an der Vorlage wirken nur auf neu erzeugte Termine. *api* · Abh.: M4-04, M4-07 · Größe: 1,5 PT · Akzeptanz: Vier Sonntage aus der Vorlage haben je zwei offene Begrüßungspositionen. Eine spätere Vorlagenänderung lässt bestehende Positionen unverändert.

##### Verfügbarkeit und Tausch

- **M4-09 Abwesenheiten** — `absences.create|update|delete.v1`. Eigene Abwesenheiten pflegt man unter **Meine Dienste**, die von anderen mit `absence.edit` für den Standort oder die Gruppe. Der Grund hat das Level Leiterdetails. *api, web* · Abh.: M1-13 · Größe: 1,5 PT · Akzeptanz: Eine Teamleitung sieht „abwesend 1.–15. Juli“, den Grund aber nur mit passendem Level.
- **M4-10 Präferenzen und Auslastung in der Personenauswahl** — Pflege von „bevorzugt“, „ungern“ und „max. Einsätze pro Monat“ je Dienst. Der Anfragedialog zeigt pro vorgeschlagener Person Abwesenheit (Warnung, keine Sperre), Einsätze der letzten 8 Wochen, Präferenz und die vorhandene Doppelbelegungsmarkierung. Sortierung: verfügbar und bevorzugt zuerst. *api, web* · Abh.: M4-09 · Größe: 2 PT · Akzeptanz: Eine abwesende Person steht unten und ist markiert. Die Zählung nutzt nur Zusagen.
- **M4-11 Diensttausch anbieten** — `service.swap.propose.v1`: Eine eingeteilte Person schlägt eine konkrete Ersatzperson aus dem Team vor oder bietet den Einsatz dem ganzen Team an. Die Position wechselt auf „Tausch ausstehend“. Die bisherige Person bleibt bis zur Entscheidung eingeteilt. Die Mail hat einen sicheren Antwortlink wie in M2-07. Rechte: eigener Einsatz und `service.swap`. *api, web* · Abh.: M2-08 · Größe: 2 PT · Akzeptanz: Der Plan zeigt eingeteilte Person und ausstehenden Tausch gleichzeitig. Personen außerhalb des Teams lassen sich nicht vorschlagen.
- **M4-12 Tausch annehmen, ablehnen, freigeben** — `service.swap.respond.v1` und optional `service.swap.approve.v1` (E4-4). Bei Annahme wechselt die Einteilung in einer Transaktion, beide bekommen eine Bestätigung und **Meine Dienste** aktualisiert sich über den vorhandenen Stream. Bei Ablehnung oder Ablauf bleibt die ursprüngliche Einteilung bestehen. *api, web* · Abh.: M4-11 · Größe: 1,5 PT · Akzeptanz: Der Verlauf zeigt angefragt → zugesagt → Tausch ausstehend → zugesagt (neue Person). Eine Teammitgliedschaft wird nie verändert.

##### Ressourcen

- **M4-13 Modul `resources` und Stammdaten** — Modulgerüst nach den gemeinsamen Regeln, `resources.create|update|archive.v1`, Freigabemodus „direkt buchbar“ oder „mit Zustimmung“, freigebende Gruppe, Verknüpfung mit Veranstaltungsort (E4-5). Rechte: `resource.manage` für den Standort. Verwaltungsseite. *api, web* · Abh.: M2-01 · Größe: 1,5 PT · Akzeptanz: „Saal“ ist direkt buchbar, „Gemeindebus“ braucht die Zustimmung der Gruppe „Fuhrpark“.
- **M4-14 Buchen mit Konfliktprüfung** — `resources.check-availability.v1` liefert Konflikte vor dem Absenden. `resources.book.v1` bestätigt direkt buchbare Ressourcen ohne Konflikt sofort, sonst entsteht eine Anfrage. Migration mit `btree_gist` und Exclusion-Constraint (E4-6). Rechte: `resource.book`. *api* · Abh.: M4-13 · Größe: 2 PT · Akzeptanz: Integrationstest mit zwei parallelen Bestätigungen für denselben Zeitraum: genau eine gelingt, die andere bekommt den Fehlercode `conflict`.
- **M4-15 Freigabe-Workflow** — `resources.decide.v1`: Die freigebende Gruppe sieht offene Anfragen und bestätigt oder lehnt mit Begründung ab. Beide Anfragenden erfahren die Entscheidung per Mail. Eine überlappende zweite Anfrage lässt sich nach einer Bestätigung nur noch ablehnen. Rechte: `resource.approve`. *api, web* · Abh.: M4-14 · Größe: 1,5 PT · Akzeptanz: Bei zwei Anfragen für denselben Saal wird eine bestätigt und eine abgelehnt, und jedes Team bekommt genau eine Mail.
- **M4-16 Belegungsplan** — Tages- und Wochenansicht je Ressource. Anfrage und bestätigte Buchung sind unterscheidbar. Filter nach Standort und Art, auf dem Smartphone als Liste. Rechte: `resource.read`. *web* · Abh.: M4-14 · Größe: 1,5 PT · Akzeptanz: Ohne `resource.read` für einen Standort fehlen dessen Ressourcen auch in der API-Antwort.
- **M4-17 Buchungen am Event** — Die Eventseite zeigt Buchungen. Ein Ort mit verknüpftem Raum und die Ressourcen aus der Vorlage erzeugen Buchungsanfragen beim Anlegen des Events. *api, web* · Abh.: M4-08, M4-14 · Größe: 1 PT · Akzeptanz: Ein Event im „Saal“ hat ohne weiteren Klick eine Buchung.

##### Änderungsfolgen

- **M4-18 Folgen einer Änderung anzeigen** — `events.preview-change.v1` liefert für eine geplante Zeit- oder Ortsänderung: betroffene Einteilungen (angefragt, zugesagt, Tausch ausstehend), Ablaufaufgaben mit Personen und Buchungen. Neu geprüft werden Buchungsüberschneidungen, Abwesenheiten und Doppeleinteilungen. Die Application setzt das Ergebnis über die öffentlichen Verträge von Dienstplanung, Ablaufplanung und Ressourcen zusammen. Personen erscheinen gefiltert nach Feldrechten. *api* · Abh.: M4-09, M4-14 · Größe: 2 PT · Akzeptanz: Die Verlegung in einen belegten Raum erscheint als Konflikt, bevor gespeichert wird.
- **M4-19 Änderung bestätigen und Betroffene informieren** — Der Änderungsdialog zeigt die Vorschau. Beim Bestätigen laufen in einer Transaktion: Termin ändern, Buchungen umbuchen (bei Konflikt wird aus der Buchung eine Anfrage), `ChangeNotice` speichern und `appointment.rescheduled.v1` in die Outbox schreiben. Die Benachrichtigung aus M2-12 wird um Ablaufaufgaben und Buchende erweitert. Jede Person bekommt genau eine Mail. Die erwartete Revision des Termins ist Teil der Eingabe. *api, web* · Abh.: M4-18 · Größe: 2 PT · Akzeptanz: 10 Uhr/Saal → 11 Uhr/Gemeindehaus erzeugt je betroffener Person genau eine Mail, auch wenn sie zwei Rollen hat. Nicht betroffene Termine der Serie lösen nichts aus.
- **M4-20 Erneute Bestätigung anfordern** — Option aus E4-3: Zugesagte Einteilungen erhalten einen neuen Antwortlink mit `reconfirm`. Die Position zählt nicht als offen, wird aber als „Bestätigung ausstehend“ markiert. Eine Absage öffnet die Position wie in M2-08. *api, web* · Abh.: M4-19 · Größe: 1,5 PT · Akzeptanz: Die alte Zusage bleibt im Verlauf. Die Erinnerung aus M2-10 greift auch hier.

##### Lieder

- **M4-21 Volltextsuche in Liedern** — Generierte `tsvector`-Spalte (Konfiguration `german`, `unaccent`) mit GIN-Index und `pg_trgm` für Textzeilen. Ranking: Titel vor Text. Ersetzt die `contains`-Suche im Lieder-Adapter, der Vertrag `songs.search` bleibt gleich. *api* · Abh.: – · Größe: 1,5 PT · Akzeptanz: Eine Textzeile ohne Umlaute oder mit einem Tippfehler findet das Lied. Bei 5.000 Testliedern antwortet die Suche in unter 200 ms.
- **M4-22 Arrangements als Stammdaten** — `songs.arrangements.create|update|archive.v1` mit Name, Standardtonart, Noten-PDF und optionaler SongBeamer-Variante. Rechte: `song.edit`. Der Ablauf wählt Arrangement und Tonart aus der Liste (`song.assign`). Migration: Freitextangaben bleiben als Altangabe sichtbar (E4-7). *api, web* · Abh.: M4-01 · Größe: 2 PT · Akzeptanz: Technik und Musik sehen im selben Gottesdienst dieselbe Fassung samt Noten. Ein archiviertes Arrangement bleibt in alten Plänen lesbar.
- **M4-23 Ablauf an SongBeamer übergeben** *(optional, nach Bedarf der Pilotgemeinde)* — Export des Ablaufs als SongBeamer-Ablaufdatei mit den verknüpften Liedern in Reihenfolge. Rechte: `agenda.read`. *api, web* · Abh.: M4-22 · Größe: 1 PT · Akzeptanz: Die Datei öffnet sich in SongBeamer mit allen Liedern. Automatisierte Tests prüfen den `.col`-Export. Das Öffnen mit allen Liedern in der SongBeamer-Anwendung steht aus.

##### Export und Abschluss

- **M4-24 iCal-Export** — Persönlicher Feed (eigene Dienste und Ablaufaufgaben) und Feed je Eventgruppe (`calendar.read`), beide über widerrufbare Tokens. Dazu ein `.ics`-Download je Event. Änderungen werden über stabile UID und SEQUENCE übertragen. Mit IP-Limit, im Token-Link stehen keine personenbezogenen Daten. *api, web* · Abh.: M4-19 · Größe: 1,5 PT · Akzeptanz: Ein verschobener Termin aktualisiert sich im abonnierten Kalender. Nach dem Widerruf antwortet der Feed mit 404.
- **M4-25 Startprofile und Doku** — Startprofile ergänzen: Büro mit `resource.*` und `absence.edit`, Leitung mit `service.swap`, `resource.book` und `absence.edit` (Gruppe), Mitglied mit `service.swap` und `resource.read`. Doku aktualisieren: `pages/planung.md` (Serien, Vorlagen, Änderungsfolgen), neue Seite `pages/ressourcen.md`, `pages/einstieg.md` (Abwesenheit, Tausch, Kalenderabo), `pages/lieder.md`. *shared, Doku* · Abh.: M4-03 bis M4-24 · Größe: 1 PT · Akzeptanz: Eine frische Installation enthält die Rechte. Jede neue Oberfläche ist in der Doku beschrieben.
- **M4-26 E2E-Abnahme M4** — Die folgenden Playwright-Szenarien bestanden im vollständigen lokalen Browserlauf mit PostgreSQL und Mailpit. *infra* · Abh.: alle M4-Aufgaben · Größe: 1,5 PT.

**Abnahme M4 (E2E):**
1. Vier Sonntage entstehen aus der Vorlage „Sonntagsgottesdienst“, jeder mit Positionen und Saalbuchung.
2. Nur der dritte Sonntag wechselt auf 11 Uhr und das Gemeindehaus. Die Vorschau zeigt vor der Bestätigung die Überschneidung mit einer bestehenden Buchung des Gemeindehauses.
3. Nach der Bestätigung bekommen die Eingeteilten des dritten Sonntags je genau eine Mail. Die anderen drei Sonntage bleiben unverändert.
4. Eine eingeteilte Person bietet einen Tausch an. Bis zur Annahme zeigt der Plan beide Angaben, danach sehen beide Personen ihre aktualisierten Dienste.

**Kritischer Pfad und Reihenfolge:** M4-02 (Pilot-Gate) → Serien M4-03 bis M4-08 → Ressourcen M4-13 bis M4-17 → Änderungsfolgen M4-18 bis M4-20. Verfügbarkeit und Tausch (M4-09 bis M4-12) sowie Lieder (M4-21 bis M4-23) laufen parallel, gern während des Pilots, weil die Pilotgemeinde dazu Rückmeldungen liefert. **Summe:** etwa 39 PT.

### M5 – Anmeldung und Durchführung (PLAN Etappe 4)

**Ziel:** Freizeiten und Kinderangebote laufen von der öffentlichen Ausschreibung über Anmeldung und Warteliste bis zu Check-in, Abholung und Bescheinigung im System. Anmeldung, Zusage und Anwesenheit bleiben getrennt.

#### Vorentscheidungen (vor Beginn bestätigen)

| Nr. | Frage | Empfehlung |
|---|---|---|
| E5-1 | Ist eine Anmeldung eine Mitgliedschaft? | **Nein.** `Registration` ist ein eigenes Objekt. Eine bestätigte Anmeldung legt zusätzlich eine zeitliche Mitgliedschaft mit der Rolle „Teilnehmer“ an, damit Gruppenmails, Beiträge und Treffen wie gewohnt funktionieren. Eine Abmeldung beendet diese Mitgliedschaft mit Datum. Wartelistenplätze sind keine Mitgliedschaft. |
| E5-2 | Anmeldung ohne Konto? | Möglich über ein öffentliches Formular mit Bestätigung per E-Mail (Double-Opt-in) und einem persönlichen Verwaltungslink. Unbestätigte Anmeldungen belegen keinen Platz und verfallen nach 24 Stunden. Neue Personen bekommen den Status „Gast“. Das Büro sieht einen Dublettenhinweis, eine automatische Zusammenführung gibt es nicht. |
| E5-3 | Wie läuft das Nachrücken bei Geschwistern? | Nachgerückt wird automatisch in Anmeldereihenfolge. Ein Geschwisterbündel rückt nur gemeinsam nach. Einzelne Anmeldungen dahinter dürfen vorbeiziehen, mit der Einstellung „strikte Reihenfolge“ pro Angebot nicht. |
| E5-4 | Annahmefrist für Nachrückende? | Zunächst rückt man verbindlich nach und bekommt eine Mail mit Abmeldelink. Eine Annahmefrist folgt erst bei Bedarf. |
| E5-5 | Wie werden Etiketten gedruckt? | Über den Druckdialog des Browsers mit festen Etikettenformaten (z. B. 62 mm Endlos, 89 × 36 mm). Eine native Druckerbrücke folgt erst bei nachgewiesenem Bedarf. |
| E5-6 | Wie entstehen Bescheinigungen? | Aus einer hochgeladenen PDF-Vorlage mit Formularfeldern (AcroForm), die serverseitig mit `pdf-lib` gefüllt wird. Es braucht keinen Headless-Browser. |
| E5-7 | Wie lange bleiben sensible Kinderdaten gespeichert? | Allergien, Notfallkontakte und ähnliche Felder werden eine festgelegte Frist nach Angebotsende geleert (entschieden: 30 Tage). Die Frist legt die Gemeinde fest. |
| E5-8 | Erfassen alle Gruppen Anwesenheit? | **Idee für später**, zunächst nicht eingeplant. Falls sie kommt: **Nein.** Die meisten Gruppen und Veranstaltungen erfassen keine. Die Anwesenheit ist je Gruppe zuschaltbar und standardmäßig aus. Ohne sie sind Treffen reine Termine der Gruppe, und Anwesenheitslisten, Check-in und Bescheinigungen erscheinen nicht. Eingeschaltet eignet sie sich auch für Seminare. |

#### Datenmodell und Module

| Modul | Neue oder geänderte Modelle |
|---|---|
| Anmeldung (`registrations`, neu) | `Offer` (Gruppe, Zeitraum, Frist, Kapazität, platzbelegende Rollen, Freigabe automatisch/manuell, Geschwisterregel, Altersgrenzen, veröffentlicht am). `OfferField` (Typ, Pflicht, Level, Reihenfolge). `Registration` (Angebot, Person, angemeldet durch, Bündel-ID, Status eingegangen/bestätigt/Warteliste/abgemeldet/abgelehnt, Position, Werte, Code-Digest, Verwaltungs-Digest, Opt-in bestätigt am). |
| Treffen (`meetings`, neu) | `MeetingSeries` (Gruppe, Regel aus M4-03, Ort; umgesetzt statt der geplanten `MeetingTemplate`). `Meeting` (Gruppe, Beginn, Ende, Ort, optional Termin-Bezug, mehrere je Termin erlaubt). `Attendance` (Treffen, Person, Status anwesend/entschuldigt/abwesend, angekommen am, abgeholt am, erfasst durch). `PickupSlip` (Anwesenheit, Code-Digest, abweichende Abholung durch, Begründung). |
| Gruppen (`groups`) | `GroupPurpose` bekommt `OFFER`. |
| Dokumente (`documents`) | `CertificateTemplate` (Angebot oder global, PDF-Vorlage, Feldzuordnung). |

#### Aufgaben

##### Angebote und Formulare

- **M5-01 Modulgerüst `registrations` und `meetings`** — Beide Module nach den gemeinsamen Regeln, Verträge, Modellzuordnung und Architekturmanifest. *backend, api* · Abh.: – · Größe: 1 PT · Status: `registrations` umgesetzt; `meetings` entsteht mit der ersten echten Query in M5-10 statt mit einem Platzhalter · Akzeptanz: `pnpm arch:check` ist grün und ein Platzhalter-Query ist registriert.
- **M5-02 Angebot konfigurieren** — `offers.create|update.v1` für eine Gruppe mit Zweck „Angebot“: Anmeldefrist, Kapazität, platzbelegende Rollen (Teilnehmer ja, Mitarbeitende nein), Freigabe automatisch oder manuell, Geschwisterregel (E5-3), Altersgrenzen. Rechte: `registration.manage` für die Gruppe. *api, web* · Abh.: M5-01 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Die „Kinderfreizeit 2027“ mit 30 Plätzen und Frist 31. Mai ist speicherbar. Ohne Recht auf die Gruppe antwortet der Command mit 403.
- **M5-03 Formularfelder und Mitgliedsfelder** — Feldtypen Text, Auswahl, Ja/Nein, Datum und Zahl, jeweils mit Pflicht, Level und Reihenfolge. Die Werte gehören zur Anmeldung, die Personenakte bleibt unverändert. Das Feldschema aus den Veranstaltungs-Zusatzdaten wird dafür wiederverwendet. *api, web* · Abh.: M5-02 · Größe: 2 PT · Status: Felder sind je Angebot anlegbar; Werte und ihre Filterung nach Level folgen mit der Anmeldung (M5-06, M5-09) · Akzeptanz: „Essen: normal/vegetarisch“ und „Allergien (Leiterdetails)“ sind anlegbar. Die Teamleitung ohne Level 4 sieht die Allergien nicht.
- **M5-04 Öffentliche Angebotsseite** — Liste und Detailseite freigegebener Angebote (`registration.publish`) mit freien Plätzen oder Wartelistenhinweis. Keine personenbezogenen Daten, kurze Cache-Zeit, IP-Limit wie bei öffentlichen Dokumenten. *api, web* · Abh.: M5-02 · Größe: 1,5 PT · Status: umgesetzt, dazu eine Beschreibung je Angebot · Akzeptanz: Ein nicht freigegebenes Angebot liefert 404. Die Seite funktioniert ohne Anmeldung und auf dem Smartphone.

##### Anmelden und Warteliste

- **M5-05 Platzvergabe (Domain)** — Statusmodell aus E5-1, Vergabe nach Kapazität, Geschwisterbündel und Reihenfolge (E5-3). *backend* · Abh.: M5-01 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Unit-Tests: bei 1 freien Platz bleibt ein Bündel aus 2 auf der Warteliste, eine Einzelanmeldung dahinter rückt nach (bei strikter Reihenfolge nicht), Mitarbeitende belegen keinen Platz.
- **M5-06 Anmeldung mit Konto** — `registrations.submit.v1` für sich und für Kinder aus den eigenen Beziehungen. Mehrere Kinder in einem Vorgang bilden ein Bündel. Die Platzvergabe läuft in einer serialisierbaren Transaktion, Vorgänge für dasselbe Angebot nacheinander. Idempotenzschlüssel pro Vorgang. Rechte: `registration.apply` oder ein öffentlich freigegebenes Angebot. *api, web* · Abh.: M5-03, M5-05 · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Zwei gleichzeitige Anmeldungen auf den letzten Platz ergeben genau eine Bestätigung und einen Wartelistenplatz (Integrationstest). Fremde Kinder sind nicht auswählbar.
- **M5-07 Anmeldung ohne Konto** — Öffentliches Formular nach E5-2 mit Honeypot, IP-Limit, Opt-in-Mail und Verwaltungslink. Bei Bestätigung legt das System die Person als Gast an und markiert einen möglichen Dublettenfall für das Büro. *api, web* · Abh.: M5-04, M5-06 · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Ohne Opt-in wird kein Platz belegt und die Anmeldung verfällt nach 24 Stunden. Der Verwaltungslink zeigt nur diese Anmeldung.
- **M5-08 Abmelden und Nachrücken** — `registrations.cancel.v1` für Angemeldete bis zur Frist, danach nur für die Leitung. Die freigewordenen Plätze werden in derselben Transaktion vergeben, `registration.promoted.v1` geht in die Outbox und Nachrückende bekommen eine Mail. Die Mitgliedschaft beginnt bzw. endet mit Datum (E5-1). *api, web* · Abh.: M5-06 · Größe: 1,5 PT · Status: umgesetzt · Hinweis: Auch eine höhere Kapazität, ein von Hand erfasster Austritt und das Archivieren einer Person lassen die Warteliste nachrücken. · Akzeptanz: Freizeit voll, nach einer Absage rückt ein Kind nach. Ein erneuter Abmeldeaufruf löst keine zweite Nachrückung aus.
- **M5-09 Anmeldungen verwalten** — Liste je Angebot mit Feldfilter nach Level (`registration.read`), manuelle Freigabe und Ablehnung, Wartelistenreihenfolge, CSV-Export mit Feldrechten, Mail an Angemeldete über M1-24. Rechte: `registration.manage`. *api, web* · Abh.: M5-08 · Größe: 2 PT · Status: umgesetzt; freigegebene Anmeldungen ohne Platz warten und rücken ohne weitere Freigabe nach · Akzeptanz: Der Export enthält keine Felder oberhalb des eigenen Levels. Eine manuelle Freigabe respektiert die Kapazität.
- **M5-21 Anmeldung durch das Büro** — `registrations.register.v1` meldet eine erfasste Kontaktperson oder ihre Kinder ohne deren Konto an, zum Beispiel nach einem Anruf. Der Vorgang gehört der Kontaktperson, gilt als freigegeben und ist bis zum Ende des Angebots möglich. Rechte: `registration.manage` und `person.read`. *api, web* · Abh.: M5-06, M5-09 · Größe: 1 PT · Status: umgesetzt · Akzeptanz: Die Kapazität bleibt auch nach der Frist gewahrt. Nicht sichtbare Personen und Beziehungen werden weder genannt noch angemeldet.

##### Treffen und Anwesenheit

Die Anwesenheit (M5-11 und M5-12) ist eine **Idee für später** und zunächst nicht eingeplant. Darauf bauen Check-in und Abholung (M5-14 bis M5-16) und die Teilnahmebescheinigungen (M5-17) auf. Sie warten deshalb ebenfalls, genauso wie der nur für den Check-in nötige Anmeldecode (M5-13).

- **M5-10 Treffen und Treffenvorlagen** — `meetings.create|update|archive.v1` und Vorlagen mit Regel aus M4-03. Ein Treffen kann sich auf einen Termin beziehen, mehrere Treffen auf denselben Termin sind erlaubt (Termin ≠ Treffen). Rechte: `meeting.edit`. *api, web* · Abh.: M5-01, M4-03 · Größe: 2 PT · Status: umgesetzt als einzelne Treffen und Serien auf der Seite der Gruppe, sichtbar auch im Kalender und im persönlichen Kalenderabonnement, mit automatischer Buchung von Räumen und Ressourcen · Akzeptanz: Zwei Kindergruppentreffen zur Gottesdienstzeit führen getrennte Listen. Eine Vorlage „mittwochs 18 Uhr“ erzeugt Treffen ohne Dubletten.
- **M5-11 Anwesenheit erfassen** — *Idee für später.* Je Gruppe zuschaltbar, standardmäßig aus (E5-8). Die erwarteten Personen sind die aktiven Mitglieder zum Zeitpunkt des Treffens plus bestätigte Anmeldungen. Erfasst wird anwesend, entschuldigt oder abwesend, Gäste lassen sich ergänzen. Die Liste bleibt historisch stabil. Rechte: `attendance.edit`. *api, web* · Abh.: M5-10 · Größe: 1,5 PT · Akzeptanz: Nach einem Austritt im Mai zeigt die Märzliste weiter die damals erfasste Anwesenheit.
- **M5-12 „Wer wird noch erwartet?“** — *Idee für später.* Live-Ansicht „erwartet minus angekommen“ je Treffen. Mehrere Geräte bekommen Aktualisierungen über den vorhandenen Stream-Mechanismus. *api, web* · Abh.: M5-11 · Größe: 1 PT · Akzeptanz: Ein Check-in auf Gerät A erscheint innerhalb von 2 Sekunden auf Gerät B.

##### Check-in und Abholung

- **M5-13 Anmeldecode und QR** — Jede bestätigte Anmeldung bekommt einen kurzen, nicht erratbaren Code. Gespeichert wird nur der Digest. Der QR-Code steht in der Bestätigungsmail, bei einer Abmeldung wird der Code widerrufen. *api* · Abh.: M5-08 · Größe: 1 PT · Akzeptanz: Ein widerrufener Code wird beim Check-in abgelehnt. Codes lassen sich nicht aufzählen (Limit pro Gerät und Sitzung).
- **M5-14 Check-in-Oberfläche** — Tablet-first. QR-Scan per Kamera (`BarcodeDetector` mit Bibliotheks-Fallback), Namenssuche nur innerhalb des Angebots oder Treffens, Ankunft erfassen, doppelter Check-in wird verhindert. Rechte: `checkin.perform` für die Gruppe. *web, api* · Abh.: M5-11, M5-13 · Größe: 2 PT · Akzeptanz: Die Namenssuche findet keine Personen außerhalb des Angebots. Ohne Recht ist die Seite nicht erreichbar und die API antwortet mit 403.
- **M5-15 Etikett und Abholschein** — Druck nach E5-5. Das Namensetikett zeigt Hinweissymbole (z. B. „Allergie beachten“) ohne Details. Der Abholschein trägt denselben Abholcode wie das Etikett. *web, api* · Abh.: M5-14 · Größe: 1,5 PT · Akzeptanz: Etikett und Schein passen auf die konfigurierten Formate. Der Code auf beiden stimmt überein.
- **M5-16 Abholung erfassen** — Die Abholung prüft den Code. Eine Abholung ohne Schein darf nur die vorher benannte verantwortliche Person freigeben, mit Begründung und Audit-Eintrag. Übersicht „noch nicht abgeholt“. *api, web* · Abh.: M5-15 · Größe: 1,5 PT · Akzeptanz: Ein falscher Code wird abgelehnt. Ein verlorener Schein ist nur über die verantwortliche Person lösbar und steht im Audit-Log.

##### Bescheinigungen und Datenschutz

- **M5-17 Teilnahmebescheinigungen** — PDF-Vorlage mit Formularfeldern hochladen (`document.manage`) und Platzhalter zuordnen (Name, Angebot, Zeitraum, Anwesenheitstage). Erzeugung je Person oder gesammelt als ein PDF, als Job. Grundlage ist die Anwesenheit, nicht die Anmeldung. *api, web* · Abh.: M5-11 · Größe: 2 PT · Akzeptanz: Ein Kind ohne Anwesenheit bekommt keine Bescheinigung. Die Vorlage durchläuft die vorhandene PDF-Strukturprüfung.
- **M5-18 Löschfrist für sensible Anmeldefelder** — Ein täglicher Job leert alle Antworten nach Ablauf der Frist aus E5-7, unabhängig vom Level, und schreibt einen Audit-Eintrag ohne Inhalte. *api* · Abh.: M5-03 · Größe: 1 PT · Status: umgesetzt · Akzeptanz: Nach Fristablauf sind die Werte leer, Anmeldung und Anwesenheit bleiben erhalten.

##### Abschluss

- **M5-19 Startprofile und Doku** — Startprofile ergänzen: Büro mit `registration.*` und `meeting.*`, Gruppenleitung (neues Profil, je Gruppe vergebbar) mit `registration.read` und `meeting.edit`, Mitglied mit `registration.apply`. Neue Seite `pages/anmeldung.md`, Ergänzung in `pages/verwaltung.md`. *api, Doku* · Abh.: M5-01 bis M5-10, M5-18 · Größe: 1 PT · Status: umgesetzt · Hinweis: Das Profil Leitung bekommt `registration.read` nicht. Es ist nur global oder je Standort vergebbar und würde alle Anmeldungen zeigen. `attendance.edit`, `checkin.perform` und die Seite `pages/check-in.md` folgen erst mit der Anwesenheit (Idee für später).
- **M5-20 E2E-Abnahme M5** — Playwright-Szenarien siehe unten. *infra* · Abh.: alle M5-Aufgaben · Größe: 1,5 PT · Status: Szenarien 1, 2 und 4 umgesetzt in `tests/e2e/registration-acceptance.spec.ts` und `tests/e2e/registrations.spec.ts`; Szenario 3 folgt mit dem Check-in.

**Abnahme M5 (E2E):**
1. Eine Freizeit ist voll. Nach einer Absage rückt ein Kind nach und die Eltern bekommen eine Mail.
2. Zwei Geschwister mit gemeinsamer Anmeldung bleiben bei nur einem freien Platz auf der Warteliste.
3. *Idee für später, zusammen mit der Anwesenheit:* Am Anreisetag unterscheidet das Empfangsteam angekommene und noch erwartete Kinder, druckt Etikett und Abholschein und erfasst die Abholung mit Code.
4. Eine Anmeldung ohne Konto belegt erst nach dem Opt-in einen Platz.

**Kritischer Pfad und Reihenfolge:** M5-01 → M5-02/M5-03 → M5-05 bis M5-08 → M5-13 bis M5-16. Treffen (M5-10 bis M5-12) brauchen M4-03 und laufen parallel zur Anmeldung. Rückt M5 nach der alternativen Reihenfolge (Abschnitt 1) direkt hinter M1, wird M4-03 vorgezogen. **Summe:** etwa 30 PT.

### M6 – Kommunikation und Begleitung (PLAN Etappe 5)

**Ziel:** Gruppen verteilen Neuigkeiten nur an Berechtigte, Wissen liegt versioniert im Wiki, und Kontaktanfragen und Statuswechsel werden zu nachverfolgbaren Aufgaben, ohne doppelte Nachrichten.

#### Vorentscheidungen (vor Beginn bestätigen)

| Nr. | Frage | Empfehlung |
|---|---|---|
| E6-1 | Wie werden Benachrichtigungen organisiert? | Über ein zentrales Modul `notifications` mit Kategorien (Dienstanfragen, Änderungen, Beiträge, Aufgaben, Newsletter) und Kanälen (E-Mail, Push, In-App). Dienstanfragen und Änderungen gehen immer per E-Mail. Der Beitragsüberblick ist sofort, täglich, wöchentlich oder gar nicht einstellbar. **Entschieden am 31.12.2026:** Voreingestellt ist höchstens eine Mail am Tag und nur bei Neuigkeiten. Der Hinweis in der App erscheint immer sofort. |
| E6-2 | Wer darf einen Gruppenbeitrag lesen? | Aktive Mitglieder der Zielgruppe zum Lesezeitpunkt (optional nur bestimmte Rollen) und Inhaber von `post.read` für die Gruppe. Geprüft wird beim Lesen. Ein Austritt beendet den Zugang zu internen Beiträgen sofort. **Entschieden am 31.12.2026:** Das gilt auch für Beiträge, die vor dem Austritt veröffentlicht wurden. |
| E6-3 | In welchem Format werden Inhalte gespeichert? | Als Dokument aus erlaubten Elementen (`packages/contracts/src/rich-text.ts`). Der Server lehnt alles andere ab. Die Web-App baut daraus eine feste Liste von Elementen und erzeugt nie eine HTML-Zeichenkette. **Entschieden am 31.12.2026** statt Markdown, weil Beiträge einen visuellen Editor bekommen. Bilder gehören zum Bilderordner ihrer Gruppe und liegen in einem Verzeichnis auf dem Server, nicht in der Datenbank. |
| E6-4 | Wie verhält sich der Newsletter zur Gruppe? | Ein eigenes Abo-Objekt. Die One-Click-Abmeldung (`List-Unsubscribe`, RFC 8058) beendet nur das Abo. Gruppen dienen höchstens als Startauswahl. |
| E6-5 | Welche Routinen gibt es? | Zunächst nur die Auslöser Wechsel des Mitgliedschaftsstatus und Wechsel des Personenstatus. Aktionen: Mail aus Vorlage und Follow-up anlegen. Einen freien Regeleditor gibt es nicht. |
| E6-6 | Native App? | Zuerst Web-Push mit VAPID. Capacitor kommt erst bei nachgewiesenem Bedarf, z. B. wenn ein relevanter Anteil der Nutzenden keine PWA-Push-Nachrichten empfangen kann. |
| E6-7 | Chat, Newsletter-Dienst, dynamische Gruppen? | Nur als Entscheidungsvorlage nach den Pilotrückmeldungen (M6-20). Eine Minimalform dynamischer Gruppen kommt mit M6-09 (gespeicherte Ansicht als Empfängerauswahl). |

#### Datenmodell und Module

| Modul | Neue Modelle |
|---|---|
| Benachrichtigungen (`notifications`, neu) | `Notification` (Empfänger, Kategorie, Bezugstyp und -ID, Textschlüssel, Parameter, gelesen am, Idempotenzschlüssel eindeutig). `NotificationPreference` (Person, Kategorie, Kanal, Rhythmus). `PushSubscription` (Konto, Endpoint, Schlüssel, zuletzt erfolgreich). |
| Beiträge (`posts`, neu) | `Post` (Gruppe, Rollenfilter, Titel, Text, Status Entwurf/geplant/veröffentlicht/archiviert, veröffentlichen am, Autor, Revision). |
| Kommunikation (`messaging`) | `Newsletter` (Name, verantwortliche Gruppe). `NewsletterSubscription` (Newsletter, Person oder externe Adresse, Opt-in am, abgemeldet am, Abmelde-Digest). `NewsletterIssue`. `MailMerge` (Serienbrief-Job, Vorlage, Empfängerauswahl, Ergebnisdatei). |
| Wiki (`wiki`, neu) | `WikiSpace` (Gruppe oder global). `WikiCategory`. `WikiPage` (Bereich, Kategorie, Slug, aktuelle Revision). `WikiRevision` (Seite, Text, Autor, Zeitpunkt, wiederhergestellt aus), nur anhängend. |
| Begleitung (`followups`, neu) | `FollowUp` (betroffene Person, zuständige Person, Fälligkeit, Status offen/erledigt/verschoben, Anlass, Ergebnisnotiz mit Level Leiterdetails, Quelle). `ContactRoute` (Standort, Anlass, zuständige Person oder Gruppe). |
| Routinen (`routines`, neu) | `Routine` (Auslöser, Gruppe oder Gruppentyp, Status von/nach, Aktionen, aktiv). `RoutineRun` (Routine, Auslöser-Ereignis-ID eindeutig, Ergebnis). |

#### Aufgaben

##### Benachrichtigungen

- **M6-01 Modul `notifications` und Zustellung** — Modulgerüst, `notify`-Use-Case für andere Module mit Idempotenzschlüssel, Zustellung per E-Mail über die vorhandene pg-boss-Queue. Die bestehenden Dienstmails (M2-07, M2-12) bleiben vorerst, wie sie sind. *backend, api* · Abh.: – · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Derselbe Schlüssel erzeugt nur eine Benachrichtigung, auch bei Wiederholung des Jobs.
- **M6-02 Benachrichtigungseinstellungen** — Einstellung je Kategorie und Kanal unter **Konto** nach E6-1. Dienstanfragen und der Beitragsüberblick sind getrennt einstellbar. Der Tages- und Wochenüberblick läuft als Job. *api, web* · Abh.: M6-01 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Mit „Beiträge: wöchentlich“ kommt genau eine Sammelmail pro Woche, Dienstanfragen kommen weiterhin sofort.
- **M6-03 Benachrichtigungen in der App** — Glockensymbol mit Zähler, Liste und Link zum Objekt. Die Rechte werden beim Anzeigen erneut geprüft. Hat jemand kein Recht mehr, erscheinen weder Titel noch Inhalt. *api, web* · Abh.: M6-01 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Nach einem Austritt verschwindet der Beitragshinweis aus der Liste und der Zähler stimmt.
- **M6-04 Web-Push** — VAPID-Schlüssel in der Konfiguration, Service Worker, Abo je Gerät, Abmeldung. Subscriptions mit Antwort 410 werden entfernt. Auf dem Sperrbildschirm erscheint nur ein neutraler Text ohne vertrauliche Inhalte. *api, web* · Abh.: M6-02 · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Eine Dienstanfrage erscheint als Push auf einem abonnierten Gerät. Ein abgelaufenes Abo wird nach dem ersten Fehlschlag gelöscht.

##### Beiträge

- **M6-05 Modul `posts` und Commands** — `posts.create|update|schedule|publish|archive.v1` mit Revision. Rechte: `post.edit` bzw. `post.publish` für die Gruppe. *backend, api* · Abh.: M6-01 · Größe: 2 PT · Status: umgesetzt, dazu `posts.delete.v1` · Akzeptanz: Mit `post.edit` allein lässt sich nicht veröffentlichen. Die Musikredaktion veröffentlicht nur für die Musikgruppe (Anforderung 8).
- **M6-06 Sichtbarkeit und Feed** — `posts.list-feed.v1` und `posts.get.v1` nach E6-2, dazu Gruppenansicht und Archiv. *api* · Abh.: M6-05 · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Ein Mitglied einer anderen Gruppe sieht weder den Beitrag noch einen Zähler. Ein direkter API-Aufruf liefert 404.
- **M6-07 Geplante Veröffentlichung und Benachrichtigung** — Ein Job zum Veröffentlichungszeitpunkt ermittelt die Empfänger zu genau diesem Zeitpunkt und schreibt `post.published.v1` in die Outbox. Eine Bearbeitung nach der Veröffentlichung benachrichtigt nur, wenn das ausdrücklich gewählt wird. *api* · Abh.: M6-06 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Leseberechtigte bekommen genau eine Benachrichtigung, Unberechtigte keine. Wer vor dem Zeitpunkt austritt, wird nicht benachrichtigt.
- **M6-08 Beitrags-Oberfläche** — Editor (seit M6-24 visuell), Gruppenauswahl nur mit Recht, Feed auf der Startseite, Ansicht für Smartphones. *web* · Abh.: M6-06 · Größe: 2 PT · Status: umgesetzt; der Feed hat eine eigene Seite **Beiträge**, weil es noch keine Startseite gibt · Akzeptanz: Funktioniert auf Smartphone-Breite. Eingefügtes HTML wird nicht ausgeführt.

- **M6-23 Bilderordner je Gruppe** — Hochladen, Unterordner, Umbenennen und endgültiges Löschen. Gespeichert werden nur verkleinerte Fassungen ohne Metadaten. Dateien liegen unter `FILES_DIR`, Sicherung und Wiederherstellung schließen sie ein. Rechte wie beim Schreiben von Beiträgen. *backend, api, web, infra* · Abh.: M6-05 · Status: umgesetzt · Akzeptanz: Ohne Recht für die Gruppe liefert ein direkter Aufruf 404. Nach dem Löschen bleibt keine Datei zurück.
- **M6-24 Visueller Editor** — Werkzeugleiste mit Überschriften, Farben aus fester Auswahl, Ausrichtung, Tabellen, Hinweiskästen, Buttons und Bildern in mehreren Größen. Der Server prüft die Elemente. Nutzbar auch für Wiki und Newsletter. *backend, api, web* · Abh.: M6-23 · Status: umgesetzt · Akzeptanz: Leseberechtigte sehen die Bilder eines Beitrags, andere nicht. Nicht erlaubte Elemente lehnt der Server ab.

##### Rundmails, Serienbriefe und Newsletter

- **M6-09 Rundmail-Erweiterung** — Empfänger aus Gruppen mit Rollenfilter und aus gespeicherten Ansichten (dynamische Auswahl nach E6-7), Vorschau je Empfänger mit Platzhaltern, Versandprotokoll. Feldrechte und Versandlimit bleiben wie heute. *api, web* · Abh.: M1-24 · Größe: 1,5 PT · Akzeptanz: Die Auswahl „alle Gruppenleitungen“ über eine gespeicherte Ansicht enthält nur sichtbare Personen. · Status: umgesetzt.
- **M6-10 Serienbriefe als PDF** — Für Personen ohne E-Mail oder auf Wunsch, Platzhalter mit Feldsicherheit, Erzeugung als Job mit `pdf-lib` aus M5-17, Download. Rechte: `mail.send`. *api, web* · Abh.: M6-09, M5-17 · Größe: 2 PT · Akzeptanz: Ein Platzhalter oberhalb des eigenen Levels bleibt leer und die Vorschau weist darauf hin. · Status: umgesetzt.
- **M6-11 Newsletter und Abos** — `newsletters.create|update.v1`, Abo mit Opt-in (Double-Opt-in für externe Adressen), One-Click-Abmeldung nach E6-4. Rechte: `newsletter.manage`. *api, web* · Abh.: M6-01 · Größe: 2 PT · Akzeptanz: Nach der Abmeldung bleibt die Gruppenmitgliedschaft unverändert. Der Abmeldelink funktioniert ohne Login und nur für dieses Abo · Status: umgesetzt; Abmelden löscht das Abo, eine Kopie bleibt nicht.
- **M6-12 Newsletter versenden** — Ausgabe mit dem Editor aus M6-24, Testversand, Versand an aktive Abos mit eigenem Limit, Abmelde-Header in jeder Mail. *api, web* · Abh.: M6-11 · Größe: 1,5 PT · Akzeptanz: Abgemeldete bekommen nichts. Ein abgebrochener Versand verschickt beim Fortsetzen keine Mail doppelt · Status: umgesetzt; höchstens 100 E-Mails je Minute.

##### Wiki

- **M6-13 Modul `wiki`: Bereiche, Kategorien, Seiten** — Ein Bereich gehört zu einer Gruppe oder gilt global. Aktive Mitglieder einer Gruppe lesen ihren Bereich. Rechte: `wiki.read` bzw. `wiki.edit` für die Gruppe. *backend, api, web* · Abh.: – · Größe: 2 PT · Status: umgesetzt · Akzeptanz: Die „Anleitung Begrüßungsdienst“ im Bereich des Teams Welcome ist für alle Teammitglieder lesbar, für andere nicht.
- **M6-14 Versionen und Wiederherstellung** — Jede Speicherung erzeugt eine neue Revision, nur anhängend. Dazu eine Unterschiedsansicht. Wiederherstellen erzeugt eine neue Revision mit Verweis auf die Quelle. Konflikte werden über die Revision erkannt. *api, web* · Abh.: M6-13 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Die Technikleitung stellt nach einer fehlerhaften Änderung die vorherige Fassung wieder her und beide Fassungen bleiben im Verlauf.
- **M6-15 Wiki-Suche und Verknüpfung** — Volltextsuche wie in M4-21, nur über lesbare Bereiche. Ein Dienst kann auf eine Wiki-Seite verlinken, sodass Eingeteilte die Anleitung unter **Meine Dienste** sehen. *api, web* · Abh.: M6-13, M4-21 · Größe: 1,5 PT · Status: umgesetzt · Akzeptanz: Die Suche findet keine Seiten aus nicht lesbaren Bereichen.

##### Begleitung

- **M6-16 Modul `followups`** — `followups.create|update|complete|postpone.v1`, Liste **Meine Aufgaben**, Erinnerung bei Fälligkeit über M6-01. Die Ergebnisnotiz hat das Level Leiterdetails. Rechte: `followup.read` bzw. `followup.manage`. Die zuständige Person darf ihre eigenen Aufgaben immer bearbeiten. *backend, api, web* · Abh.: M6-01 · Größe: 2 PT · Status: umgesetzt, dazu `followups.delete.v1` · Akzeptanz: Die zuständige Person sieht ihre Aufgabe und schließt sie mit Notiz ab. Das Büro sieht den Verlauf in der Personenakte.
- **M6-17 Kontaktanfrage eines Gastes** — Ein öffentliches Kontaktformular mit Einwilligungstext, Honeypot und IP-Limit oder die Erfassung durch Büro oder Begrüßungsteam. Eine Zuständigkeitsregel je Standort und Anlass bestimmt die Zuständigen. Das System legt einen Gast mit Dublettenhinweis an, erzeugt ein Follow-up und benachrichtigt die zuständige Person. *api, web* · Abh.: M6-16 · Größe: 2 PT · Status: umgesetzt; zuständig ist je Regel eine Person, keine Gruppe · Akzeptanz: Eine Anfrage erzeugt genau eine Aufgabe für die zuständige Person. Ohne Regel landet sie beim Büro.

##### Routinen

- **M6-18 Routinen konfigurieren mit Vorschau** — `routines.create|update|archive.v1` nach E6-5. `routines.preview.v1` zeigt für eine konkrete Mitgliedschaft Empfänger, Mail und Aufgaben, ohne etwas auszulösen. Rechte: `routine.manage` für die Gruppe. *backend, api, web* · Abh.: M6-16 · Größe: 2 PT · Akzeptanz: Die Vorschau für „angefragt → aufgenommen“ zeigt Begrüßungsmail an das Mitglied und Kontaktaufgabe für die Leitung. · Status: umgesetzt.
- **M6-19 Routinen ausführen** — Das Gruppenmodul schreibt `membership.state-changed.v1` nur bei einem tatsächlichen Statuswechsel in die Outbox, in derselben Transaktion. `RoutineRun` ist eindeutig pro Routine und Ereignis. Fehlgeschlagene Aktionen werden wiederholt, und jede Ausführung steht im Audit-Log. *api* · Abh.: M6-18 · Größe: 1,5 PT · Akzeptanz: Speichert man die Mitgliedschaft mit gleichem Status erneut, wird keine zweite Begrüßung versandt. Ein Job-Neustart erzeugt keine Dublette. · Status: umgesetzt. Die `RoutineRun`-Zeilen entstehen in derselben Transaktion wie der Statuswechsel und ersetzen eine eigene Outbox-Tabelle.

##### Optionale Pakete und Abschluss

- **M6-20 Entscheidungsvorlage für Bedarfspakete** — Pilotrückmeldungen zu Chat, Anbindung eines externen Newsletter-Dienstes, regelbasierten dynamischen Gruppen und nativer App auswerten. Je Paket Nutzen, Aufwand, Datenschutz und Entscheidungskriterium festhalten. *Doku* · Abh.: M3-05 · Größe: 0,5 PT · Akzeptanz: Die Leitung hat für jedes Paket „umsetzen“ oder „zurückstellen“ entschieden · Status: Vorlage liegt vor ([Entscheidungsvorlage](ENTSCHEIDUNG-BEDARFSPAKETE.md)), Entscheidung der Leitung offen.
- **M6-21 Startprofile und Doku** — Startprofile ergänzen: Büro mit `post.*`, `newsletter.manage`, `wiki.*`, `followup.*` und `routine.manage`, Leitung mit `post.edit`, `post.publish`, `wiki.edit` und `followup.manage`, Gruppenleitung ebenso je Gruppe, Mitglieder lesen über ihre Mitgliedschaft ohne eigenes Recht (`post.read` gälte sonst für alle Gruppen). Neue Seiten `pages/kommunikation.md`, `pages/wiki.md` und `pages/begleitung.md`, dazu `pages/einstieg.md` (Benachrichtigungen, Push). *shared, Doku* · Abh.: M6-01 bis M6-19 · Größe: 1 PT · Status: umgesetzt.
- **M6-22 E2E-Abnahme M6** — Playwright-Szenarien siehe unten. *infra* · Abh.: alle M6-Aufgaben · Größe: 1,5 PT · Status: umgesetzt; Szenario 1 in `followups.spec.ts`, 2 in `wiki.spec.ts`, 3 und 4 in `m6-acceptance.spec.ts`, 5 in `newsletters.spec.ts`.

**Abnahme M6 (E2E):**
1. Ein Gast bittet über das Kontaktformular um Kontakt. Die zuständige Person bekommt die Aufgabe, dokumentiert die Erledigung, und das Büro sieht den Verlauf.
2. Die Anleitung zum Begrüßungsdienst steht dem ganzen Team zur Verfügung. Nach einer fehlerhaften Änderung wird die frühere Fassung wiederhergestellt.
3. Eine geplante Probenankündigung der Musikgruppe benachrichtigt deren Leseberechtigte genau einmal. Ein Mitglied des Jugendteams bekommt weder den Beitrag noch eine Benachrichtigung, auch nicht per API (Anforderung 5).
4. Beim Wechsel „angefragt → aufgenommen“ bekommt das Mitglied eine Begrüßung und die Leitung eine Kontaktaufgabe. Erneutes Speichern löst nichts aus.
5. Eine Newsletter-Abmeldung beendet das Abo, die Gruppenmitgliedschaft bleibt.

**Kritischer Pfad und Reihenfolge:** M6-01 → Beiträge M6-05 bis M6-08 (Anforderung 5) → Begleitung M6-16/M6-17 → Routinen M6-18/M6-19. Wiki (M6-13 bis M6-15) und Newsletter (M6-11/M6-12) laufen parallel. M6-10 braucht `pdf-lib` aus M5-17. Kommt M6 vor M5, wandert diese Grundlage in M6-10. **Summe:** etwa 35 PT.

### M7 – Auswertung und Öffentlichkeit (PLAN Etappe 6)

**Ziel:** Die Leitung sieht je Monat und Standort verlässliche Zahlen, und zu jeder Zahl steht, was gezählt wird. Interessierte finden freigegebene Termine, Gruppen und Angebote auf der Gemeindewebsite und im Foyer und erreichen die Leitung, ohne dass jemand etwas doppelt pflegt.

**Ausgangslage im Code:** Die Rechte `report.read` (global, Standort) und `public.publish` (global, Standort, Eventgruppe) standen schon im Katalog, wurden aber noch nirgends verwendet. Öffentliche Seiten gibt es für Angebote, Newsletter und das Kontaktformular. Zahlenfelder je Veranstaltung gibt es als Zusatzinfos. Es fehlen die Freigabe von Terminen und Gruppen, jede Auswertung und Links zu Impressum und Datenschutz auf den öffentlichen Seiten.

#### Vorentscheidungen (wie empfohlen umgesetzt)

| Nr. | Frage | Empfehlung |
|---|---|---|
| E7-1 | Was zählt als tatsächliche Teilnahme, solange es keine Anwesenheit gibt (E5-8)? | **Gezählte Summen ohne Namen:** die Besucherzahl je Veranstaltung und eine Zahl der Teilnehmenden je Angebot. Treffen werden nicht gezählt, und die Auswertung sagt das ausdrücklich, statt 0 zu zeigen. Kommt die Anwesenheit später, liefert sie eine eigene Kennzahl. |
| E7-2 | Wie werden Besucherzahl und Kollekte erfasst? | Als Zahlenfeld in den vorhandenen **Zusatzinfos**, kein zweiter Erfassungsweg. Neu ist eine Liste gemeinsamer Kennzahlen. Ein Zahlenfeld wird mit einer Kennzahl verknüpft, damit „Besucher“ über alle Veranstaltungstypen hinweg zusammengezählt wird. |
| E7-3 | Ändern sich alte Auswertungen, wenn eine Person gelöscht wird? | **Nein.** Kennzahlen aus Personendaten werden je Monat als reine Summen festgehalten, ohne Bezug zu Personen. Ohne das würden gelöschte Anmeldungen fehlen und vergangene Dienste der Person nachträglich als offen zählen. Auch der frühere Personenstatus lässt sich nur so auswerten, weil nur das Audit-Log Statuswechsel mit Datum kennt und deren Kopien beim Löschen einer Person entfallen. |
| E7-4 | Gibt es Auswertungen über einzelne Personen? | **Nein.** Es gibt keine Ranglisten und keine Zahl der Einsätze je Person. Die Auswertung zeigt Summen. Namen stehen nur in den vorhandenen Listen und nach deren Rechten. |
| E7-5 | Brauchen kleine Zahlen einen Schutz? | Zunächst nein. `report.read` ist ein Recht der Stufe 4 für die Leitung. Auswertungen sind nie öffentlich. Will die Gemeinde es strenger, zeigen Personenkennzahlen unter 5 nur „unter 5“. |
| E7-6 | Freie Berichte zum Selbstbauen? | Nein. Es gibt feste Kennzahlen mit Filter und CSV-Export. Für eigene Listen reichen die gespeicherten Ansichten der Personenliste. |
| E7-7 | Wer gibt öffentlich frei? | Termine und Gruppen: `public.publish`, das dafür auch je Gruppe vergebbar wird. Angebote behalten `registration.publish`. Bearbeiten allein genügt nie. Die Startprofile geben das Recht nur dem Büro. |
| E7-8 | Gilt die Freigabe einer Serie für künftige Termine? | Ja, wenn sie für die Serie erteilt wird. Neue Termine übernehmen sie. Einzelne Termine lassen sich ausnehmen. |
| E7-9 | Was sehen Interessierte, wenn ein freigegebener Termin ausfällt? | Beim Entfernen wählt man **Als abgesagt anzeigen** (Vorauswahl) oder **Nicht mehr anzeigen**. Abgesagte Termine bleiben bis zum Ende des Tages sichtbar. |
| E7-10 | Wie erreichen Interessierte die Leitung? | Über das vorhandene Kontaktformular mit Bezug zur Gruppe oder zum Angebot. Daraus entsteht eine Aufgabe für die hinterlegte Kontaktperson. E-Mail-Adresse und Telefonnummer der Leitung erscheinen nie, der Name nur, wenn er ausdrücklich freigegeben wird. |
| E7-11 | Wie wird eingebettet? | Als `iframe` über eigene Adressen unter `/einbetten/`. Nur Websites, die in den Einstellungen stehen, dürfen sie einbinden. Dort gibt es keine Anmeldung und keine Formulare, Links öffnen die volle Seite. Alle anderen Seiten bleiben gegen Einbettung gesperrt. Für Kalenderprogramme gibt es ein öffentliches Abonnement (iCal). |
| E7-12 | Wer darf den Foyer-Bildschirm öffnen? | Wer den geheimen, widerrufbaren Link hat, wie beim Kalenderabonnement. Abkündigungen sind nicht öffentlich, deshalb genügt eine öffentliche Seite nicht. |
| E7-13 | Website-Baukasten, Gemeindeverzeichnis, Ticketverkauf? | Nicht in M7. Die Gemeindewebsite bleibt, was sie ist, und bindet die Inhalte ein. Gemeindeverzeichnis und Online-Zahlung stehen in M8. |

#### Zählregeln

Jede Kennzahl hat genau eine Regel. Sie steht im Katalog in `@gemeinde/contracts`, die Oberfläche zeigt sie neben der Zahl. Ein Monat beginnt und endet in `Europe/Berlin`. Archivierte Termine und Events zählen nicht mit.

| Kennzahl | Gezählt wird | Nicht gezählt wird | Zeitbezug |
|---|---|---|---|
| Benötigte Dienste | jede Position, die nicht entfernt wurde | aufgehobene Positionen | Beginn des Events |
| Besetzte Dienste | Positionen mit Zusage, auch bei laufendem Tausch oder ausstehender erneuter Bestätigung | angefragte Positionen | Beginn des Events |
| Angefragte Dienste | Positionen mit unbeantworteter Anfrage | | Beginn des Events |
| Offene Dienste | alle übrigen Positionen. Besetzt, angefragt und offen ergeben zusammen die benötigten | | Beginn des Events |
| Eingegangene Anmeldungen | jede angemeldete Person einzeln, unabhängig vom heutigen Stand, auch wenn sie sich wieder abgemeldet hat | Gastanmeldungen ohne Bestätigung per E-Mail | Tag der Anmeldung |
| Bestätigte Anmeldungen | bestätigte Anmeldungen, getrennt nach Rollen mit und ohne Platz | Warteliste, Abgelehnte, Abgemeldete | Beginn des Angebots |
| Warteliste | Anmeldungen auf der Warteliste | | Beginn des Angebots |
| Besucher und Teilnehmende | Summe der erfassten Zahlen, dazu „erfasst für 3 von 4“ | Veranstaltungen und Angebote ohne Angabe. Eine fehlende Angabe ist nie 0 | Beginn des Events oder Angebots |
| Kollekte und weitere Kennzahlen | Summe der erfassten Beträge oder Zahlen, dazu Durchschnitt je Veranstaltung mit Angabe | wie oben | Beginn des Events |
| Personen je Status | nicht archivierte Personen | Archivierte und zusammengeführte Personen | letzter Tag des Monats |
| Mitglieder je Gruppentyp | Personen mit mindestens einer aktiven Mitgliedschaft in einer aktiven Gruppe, jede je Gruppentyp und Standort nur einmal | Benutzergruppen | letzter Tag des Monats |
| Eintritte und Austritte | Mitgliedschaften, die in diesem Monat beginnen oder enden | Rollenwechsel in derselben Gruppe | Datum der Mitgliedschaft |

Der Standort kommt bei Diensten und Events von der Eventgruppe, bei Anmeldungen und Mitgliedschaften von der Gruppe, bei Personen von der Person. Datensätze ohne Standort stehen in einer eigenen Zeile **Ohne Standort**, die nur mit globalem Recht sichtbar ist. So stimmt die Summe der Zeilen mit dem Gesamtwert überein.

#### Datenmodell und Module

| Modul | Neue oder geänderte Modelle |
|---|---|
| Auswertung (`reports`, neu) | `MetricClosing` (Monat, Quelle, festgehalten am) hält fest, dass ein Monat abgeschlossen ist, auch wenn er keine Zahlen hat. `MetricValue` (Kennzahl, Standort, optional Eventgruppe, Gruppentyp oder Personenstatus, Wert) ohne Personenbezug. Die Werte liefern die Fachmodule über einen gemeinsamen Port, wie bei Datenauskunft und Bildnutzung. |
| Zusatzinfos (`event-data`) | `FactKind` (Name, Einheit Anzahl oder Euro, archiviert am). Ein Zahlenfeld des Veranstaltungstyps erhält optional `fact` mit Kennzahl und Einheit. |
| Anmeldung (`registrations`) | `Offer.attended` (Zahl der Teilnehmenden, leer bis zur Erfassung). |
| Veranstaltungen (`events`) | `EventPublication` (Event, optional öffentlicher Titel, Beschreibung, abgesagt am). `SeriesPublication` (Serie, dieselben Angaben) als Vorgabe für neue Termine. Ort und Zeit werden nie kopiert. |
| Gruppen (`groups`) | `GroupPublication` (Gruppe, veröffentlicht am, Beschreibung, Treffzeiten als Text, Titelbild mit Bildbeschreibung, Revision). `GroupContact` (Gruppe, Kontaktperson, Name öffentlich). Titelbild und Kontakt gelten für Gruppen und Angebote. |
| Gemeinde (`administration`) | `Settings` erhält Adressen für Impressum und Datenschutz. `EmbedOrigin` (erlaubte Website). |
| Anzeige (`screens`, neu) | `Screen` (Name, Standort, Zeitraum in Tagen, mit Abkündigungen, Digest, widerrufen am). |

#### Aufgaben

##### Kennzahlen

- **M7-01 Modul `reports` und Kennzahlenkatalog** — Katalog mit Name, Einheit, Zählregel und Zusammenfassung (Summe oder Bestand), Port für die Fachmodule, `reports.get.v1` mit Monaten und Standorten. Rechte: `report.read`. *shared, backend, api* · Abh.: – · Größe: 2 PT · Akzeptanz: Eine Kennzahl ohne Zählregel oder ohne Lieferanten lässt die Prüfung scheitern. Wer `report.read` nur für Standort A hat, bekommt für Standort B und für „Ohne Standort“ 403. · Status: umgesetzt.
- **M7-02 Monatswerte festhalten** — Ein täglicher Job hält Bestände (Personenstatus, Mitglieder) am Monatsende fest und Vorgänge (Dienste, Anmeldungen) einen Monat später, damit Nachträge noch einfließen. Bis dahin wird live gerechnet, die Zahl ist als vorläufig gekennzeichnet, und Löschungen wirken sich noch aus. Veranstaltungszahlen wie Besucher und Kollekte haben keinen Personenbezug und werden immer live gerechnet. Ausgefallene Läufe werden nachgeholt. Bestände, die sich nicht mehr ermitteln lassen, bleiben leer statt geschätzt. *backend, api* · Abh.: M7-01 · Größe: 2 PT · Akzeptanz: Nach dem endgültigen Löschen einer Person bleiben die Werte abgeschlossener Monate gleich, und `person-deletion.test.ts` findet keinen Rest. Ein zweiter Lauf ändert nichts. · Status: umgesetzt; gespeichert wird je Monat und Quelle ein `MetricClosing` mit seinen `MetricValue`-Zeilen.
- **M7-03 Dienste** — Benötigt, besetzt, angefragt und offen je Eventgruppe. *backend, api* · Abh.: M7-01 · Größe: 1 PT · Akzeptanz: Die drei Teile ergeben zusammen immer den Bedarf, geprüft für jeden Status. Ein Event am 31. um 23:30 Uhr zählt zum richtigen Monat. · Status: umgesetzt.
- **M7-04 Anmeldungen** — Eingegangen, bestätigt und Warteliste. *backend, api* · Abh.: M7-01 · Größe: 1 PT · Akzeptanz: Zwei Geschwister in einem Vorgang zählen als zwei Anmeldungen. Eine unbestätigte Gastanmeldung zählt nicht. · Status: umgesetzt.
- **M7-05 Kennzahlen für Veranstaltungen** — `FactKind` unter **Verwaltung → Kennzahlen** pflegen, im Veranstaltungstyp ein Zahlenfeld damit verknüpfen. Werte sind nie negativ, Anzahlen ganzzahlig, Euro auf den Cent genau. Verknüpfte Felder haben keine Vorbelegung, damit niemand eine ungeprüfte Zahl speichert. Je Veranstaltungstyp höchstens ein Feld pro Kennzahl. Rechte: `settings.manage` für die Liste, `event.data.edit` für die Werte. *shared, backend, api, web* · Abh.: M7-01 · Größe: 2 PT · Akzeptanz: „Besucher“ aus Gottesdienst und Konzert erscheint in einer gemeinsamen Summe. Beim Verknüpfen eines vorhandenen Felds zählen seine bisherigen Werte mit. Passen Werte nicht, nennt die Meldung die betroffenen Veranstaltungen. · Status: umgesetzt; „zählt als Teilnahme“ entfällt, weil jede Kennzahl ihre eigene Zeile hat. Die Verknüpfung steht am Feld im Veranstaltungstyp, deshalb werden Kennzahlen nur archiviert und nie gelöscht.
- **M7-06 Fehlende Zahlen nachtragen** — Liste vergangener Veranstaltungen und Angebote ohne Angabe. Sie öffnet den vorhandenen Dialog der Zusatzinfos. Auf der Seite des Angebots kommt **Zahl der Teilnehmenden** dazu (`registration.manage`). *api, web* · Abh.: M7-05 · Größe: 1,5 PT · Akzeptanz: Nach dem Eintragen verschwindet die Zeile. 0 ist eine gültige Angabe. · Status: umgesetzt.
- **M7-07 Besucher, Teilnehmende und Kollekte** — Summe, Durchschnitt und Vollständigkeit. Treffen stehen als „wird nicht erfasst“ daneben (E7-1). *backend, api* · Abh.: M7-05, M7-06 · Größe: 1 PT · Akzeptanz: Bei drei von vier erfassten Gottesdiensten teilt der Durchschnitt durch drei, und die Auswertung zeigt „erfasst für 3 von 4“. · Status: umgesetzt.
- **M7-08 Personen und Mitgliedschaften** — Bestand je Status und Gruppentyp, Eintritte und Austritte. *backend, api* · Abh.: M7-02 · Größe: 1,5 PT · Akzeptanz: Wer in zwei Teams ist, zählt beim Gruppentyp „Team“ einmal. Ein Rollenwechsel ist kein Austritt. · Status: umgesetzt.
- **M7-09 Seite „Auswertungen“** — Monat oder Zeitraum aus ganzen Monaten, Vergleich mit dem Vorjahr, Standorte nebeneinander, Zählregel an jeder Zahl, CSV mit `csvText`, druckbare Ansicht. Darstellung als Tabelle mit einfachen Balken ohne neue Bibliothek. Offene Dienste verlinken auf den Dienstplan, sofern man ihn sehen darf. *api, web* · Abh.: M7-03, M7-04, M7-07, M7-08 · Größe: 2,5 PT · Akzeptanz: Die CSV enthält dieselben Zahlen und die Zählregeln. Bestände werden über mehrere Monate nicht addiert. Die Seite ist auf Smartphone-Breite und ohne Farbwahrnehmung lesbar. · Status: umgesetzt.
- **M7-10 Standortfilter in Kalender und Dienstplan** — Auswahl des Standorts, wenn es mehrere sichtbare gibt. Die Auswahl bleibt auf dem Gerät erhalten. *web* · Abh.: – · Größe: 1 PT · Akzeptanz: Mit einem einzigen Standort erscheint kein Filter. Der Filter zeigt nie Termine, die ohne ihn verborgen wären. · Status: umgesetzt.

##### Öffentliche Seiten

- **M7-11 Öffentlicher Rahmen** — Gemeinsame Navigation, Name der Gemeinde statt des Produktnamens, Links zu Impressum und Datenschutz aus den Gemeindeeinstellungen, Startseite `/oeffentlich` mit allem, was es gerade gibt. *api, web* · Abh.: – · Größe: 1,5 PT · Akzeptanz: Die Links stehen auf jeder öffentlichen Seite, auch beim Kontaktformular und bei Gastanmeldungen. Fehlen sie, weist die Verwaltung bei der ersten Freigabe darauf hin. Leere Bereiche erscheinen nicht. · Status: umgesetzt.
- **M7-12 Termin freigeben** — `events.publish.v1`, `events.withdraw.v1` und Angaben mit Vorschau genau dessen, was öffentlich wird: Titel, Zeit, Ort, Beschreibung. Dienste, Namen, Ablauf und Zusatzinfos sind nie dabei. Nur Events lassen sich freigeben, keine Termine ohne Event. Rechte: `public.publish` für die Eventgruppe. *backend, api, web* · Abh.: M7-11 · Größe: 2 PT · Akzeptanz: Mit `event.edit` allein geht es nicht. Nach einer Verschiebung zeigt die öffentliche Seite die neue Zeit ohne weitere Bearbeitung. · Status: umgesetzt.
- **M7-13 Serien und Absagen** — Freigabe für **Nur dieser Termin**, **Dieser und folgende** oder **Alle Termine** wie beim Bearbeiten. Neu erzeugte Termine übernehmen die Freigabe der Serie, auch nach einer Teilung. Beim Entfernen gilt E7-9. *backend, api, web* · Abh.: M7-12 · Größe: 2 PT · Akzeptanz: Ein zurückgezogener Einzeltermin wird vom täglichen Job nicht wieder freigegeben. Ein abgesagter Gottesdienst steht bis zum Abend als abgesagt auf der Seite. · Status: umgesetzt; entfällt ein Termin durch eine geänderte Serienregel, verschwindet er ohne Absage.
- **M7-14 Seite „Termine“ und Kalenderabonnement** — `/oeffentlich/termine` mit Filter nach Standort, Seite je Termin, Kalenderdatei und öffentliches iCal-Abonnement. Rate-Limit und kurzer Cache wie bei den Angeboten. *api, web* · Abh.: M7-12, M7-13 · Größe: 2 PT · Akzeptanz: Die Antwort enthält genau die freigegebenen Felder, geprüft über die vollständige Liste der Schlüssel. Nicht freigegebene und unbekannte Termine liefern dieselbe 404. Im Abonnement bleibt die Kennung eines verschobenen Termins gleich, und eine Absage kommt dort an. · Status: umgesetzt.
- **M7-15 Gruppe freigeben** — Gruppen des Gemeindelebens (`isParishGroup`) mit Beschreibung und Treffzeiten veröffentlichen. Sie stehen zusammen mit den Angeboten auf einer Seite, gefiltert nach Standort und Gruppentyp. Gruppen mit Anmeldung werden weiterhin nur über ihr Angebot veröffentlicht. `public.publish` erhält den Geltungsbereich Gruppe. *shared, backend, api, web* · Abh.: M7-11 · Größe: 2 PT · Akzeptanz: Mitgliederzahl, Namen und Orte einzelner Treffen erscheinen nicht, weil Hauskreise sich privat treffen. Eine Benutzergruppe lässt sich nicht freigeben. Endet die Gruppe, verschwindet sie. · Status: umgesetzt.
- **M7-16 Titelbild** — Ein Bild aus dem Bilderordner der Gruppe für Gruppe oder Angebot, eingetragen in `IMAGE_USAGE`. Der Bilderordner warnt vor dem Löschen wie bisher. *backend, api, web* · Abh.: M7-15 · Größe: 1 PT · Akzeptanz: Öffentlich abrufbar ist nur das gewählte Bild und nur während der Freigabe. Ein Alternativtext ist Pflicht. · Status: umgesetzt.
- **M7-17 Kontakt zur Leitung** — Kontaktperson je Gruppe oder Angebot festlegen. **Kontakt aufnehmen** öffnet das vorhandene Formular mit festem Bezug. Die Aufgabe geht an die Kontaktperson. Ist sie nicht mehr aktiv, gelten die Zuständigkeitsregeln aus M6-17. Kontaktperson und Aufgabenbezug gehören in Löschung, Zusammenführung und Datenauskunft. *backend, api, web* · Abh.: M7-15 · Größe: 2 PT · Akzeptanz: Eine Anfrage erzeugt genau eine Aufgabe. Die öffentliche Antwort enthält weder Namen ohne Freigabe noch Kontaktdaten oder Kennungen der Person. Ist das Formular ausgeschaltet, erscheint keine Schaltfläche, und die Verwaltung nennt den Grund. · Status: umgesetzt; der Bezug steht im Titel der Aufgabe, ein eigenes Feld dafür entfällt.

##### Website und Foyer

- **M7-18 Einbettung** — `/einbetten/termine` und `/einbetten/angebote` mit Filtern, dazu eine Seite, die den fertigen Code zum Kopieren erzeugt. Erlaubte Websites unter **Verwaltung → Einbettung** (`settings.manage`). Der Server setzt `frame-ancestors` nur für diese Adressen aus der Liste und lässt dort `X-Frame-Options` weg. *api, web* · Abh.: M7-14, M7-15 · Größe: 2 PT · Akzeptanz: Ein echter Browser zeigt die Seite auf einer erlaubten Website und blockiert sie auf einer anderen. Die Anmeldung und alle übrigen Seiten bleiben überall gesperrt. Die Liste nimmt nur vollständige `https`-Adressen ohne Platzhalter an. · Status: umgesetzt.
- **M7-19 Foyer-Bildschirm** — Bildschirm mit Standort und Zeitraum anlegen, Link einmal anzeigen, widerrufen. Die Ansicht zeigt heutige und kommende freigegebene Termine in großer Schrift, aktualisiert sich selbst und läuft über Mitternacht und bei Netzausfall weiter, dann mit dem Hinweis auf den letzten Stand. Rechte: `public.publish` für den Standort. *backend, api, web* · Abh.: M7-14 · Größe: 2 PT · Akzeptanz: Ein verlegter Termin erscheint nach spätestens fünf Minuten mit neuer Zeit. Ein widerrufener Link zeigt danach nichts mehr. Das Geheimnis steht hinter dem `#` der Adresse und damit nie in Serverprotokollen. · Status: umgesetzt.
- **M7-20 Abkündigungen im Foyer** — Der Bildschirm wechselt auf Wunsch zwischen Terminen und den Bildern aus **Abkündigungen**, mit deren Löschdatum und ohne zweites Hochladen. Zum Einschalten braucht man zusätzlich `announcement.manage`. Bei abgeschaltetem Bereich entfällt die Option. *api, web* · Abh.: M7-19 · Größe: 1 PT · Akzeptanz: Ein gelöschtes Bild verschwindet beim nächsten Aktualisieren. Ohne gültigen Link ist kein Bild abrufbar. Bei reduzierter Bewegung wechselt die Ansicht ohne Animation. · Status: umgesetzt.

##### Optionale Pakete und Abschluss

- **M7-21 Liednutzung (optional)** — Wie oft ein Lied im Zeitraum in Ablaufplänen stand, als CSV für die Lizenzmeldung. *backend, api, web* · Abh.: M7-09 · Größe: 1,5 PT · Startet, wenn: die Gemeinde Lieder an CCLI oder VG Musikedition melden muss. · Status: umgesetzt.
- **M7-22 Auslastung von Räumen (optional)** — Bestätigte Stunden je Ressource und Monat. *backend, api, web* · Abh.: M7-09 · Größe: 1 PT · Startet, wenn: über Räume oder Anschaffungen entschieden wird. · Akzeptanz: Zweck und Namen von Buchungen erscheinen nicht. · Status: umgesetzt.
- **M7-23 Startprofile und Doku** — Büro erhält `report.read` und `public.publish`, Leitung `report.read`. Vorhandene Installationen ergänzen die Rechte selbst, die Doku sagt wo. Neue Seiten `pages/auswertungen.md` mit allen Zählregeln und `pages/oeffentlichkeit.md` mit Freigabe, Einbettung und Foyer. Ein Test vergleicht die Zählregeln der Doku mit dem Katalog. *shared, Doku* · Abh.: M7-01 bis M7-20 · Größe: 1 PT. · Status: umgesetzt.
- **M7-24 E2E-Abnahme M7** — Playwright-Szenarien siehe unten. *infra* · Abh.: alle nicht optionalen M7-Aufgaben · Größe: 1,5 PT. · Status: umgesetzt.

**Abnahme M7 (E2E):**
1. Die Leitung öffnet die Auswertung eines Monats und sieht offene Dienste, Anmeldungen und gezählte Teilnahmen getrennt, jeweils mit Zählregel. Eine fehlende Besucherzahl erscheint als fehlend und nicht als 0.
2. Nach dem endgültigen Löschen einer Person, die in einem abgeschlossenen Monat gedient und sich angemeldet hat, bleiben dessen Zahlen gleich.
3. Eine Leitung mit Recht für einen Standort sieht nur dessen Zahlen, auch per API. Mit globalem Recht stehen beide Standorte nebeneinander und ergeben mit „Ohne Standort“ die Gesamtsumme.
4. Interessierte finden eine freigegebene Gruppe, schreiben über **Kontakt aufnehmen**, und die Kontaktperson bekommt genau eine Aufgabe. Name und Kontaktdaten der Leitung sind ohne Freigabe nirgends sichtbar.
5. Das Büro gibt eine Gottesdienstserie frei und verlegt einen Termin. Öffentliche Seite, eingebettete Ansicht und Foyer-Bildschirm zeigen die neue Zeit ohne zweite Bearbeitung. Ein nicht freigegebener Termin taucht nirgends auf.

**Kritischer Pfad und Reihenfolge:** M7-01 → M7-02 zuerst, weil sich der Personenstatus früherer Monate nicht verlässlich nachträglich ermitteln lässt: Jeder Monat ohne M7-02 fehlt in der Mitgliederentwicklung. Danach laufen zwei Stränge unabhängig voneinander: Kennzahlen M7-03 bis M7-09 und Öffentlichkeit M7-11 → M7-12 → M7-13 → M7-14 → M7-18/M7-19. M7-10 ist jederzeit möglich. **Summe:** etwa 35 PT, mit den optionalen Paketen etwa 38 PT.

**Bewusst nicht enthalten:** Anwesenheit und Check-in (E5-8), personenbezogene Spenden und Buchhaltung (F), Website-Baukasten, Suchmaschinenoptimierung mit serverseitig erzeugten Seiten, Zählung der Website-Besucher.

### M8 – Ökosystem (optional)
SSO (OIDC/SAML/LDAP), OAuth-Provider, Webhooks, Erweiterungssystem, Sync (Optigem, DaviP, Instanz ↔ Instanz), Gemeindeverzeichnis, Online-Zahlung für Anmeldungen.

### F – Finanzen (eigener Entscheidungsweg)
**Vorab mit der Kassenführung klären:** Genügt eine Übergabe an die bestehende Buchhaltung (Spendenexport, DATEV) oder soll die Kasse vollständig abgebildet werden? Bei vollständiger Umsetzung (PLAN2 4.17): Mandanten, Kontenrahmen, Buchungsjahre, zwei Buchungsansichten, Festschreibung nach GoBD (append-only, Storno statt Ändern), Bankimport, Budgets, Spenden, Zuwendungsbestätigungen, DATEV-Export. Einsicht nur für den zuständigen Personenkreis. Rechtlich anspruchsvoll, unabhängig planbar.

**Abnahme:** Kontoumsatz importieren → Spende zuordnen → Korrektur per Storno → Zuwendungsbestätigung → Jahresabschluss.

---

## 7. Nachverfolgbarkeit

### Verbindliche Anforderungen (PLAN.md)

| Nr. | Anforderung | Milestone / Aufgaben |
|---|---|---|
| 1 | Gottesdienstablauf planen | M4-01, Abnahme M4-02 |
| 2 | Lieder und Liedtexte hinterlegen | M4-01, M4-21, M4-22 |
| 3 | Personen einzelnen Aufgaben zuweisen | M4-01 (Aufgaben je Ablaufpunkt); Grundlage Dienstzuteilung M2-05 bis M2-09 |
| 4 | Ort und Zeit festlegen | M2-01, M2-02, M2-11, M2-12 |
| 5 | Neuigkeiten gruppenweise verwalten | M6-05 bis M6-08, Abnahme M6-22; Rechtegrundlage M1-10 bis M1-13 |
| 6 | Events im Kalender planen | M2-02, M2-03 |
| 7 | Rollen über Benutzergruppen vergeben | M1-07, M1-10, M1-11, Abnahme M1-25 |
| 8 | Einzelrechte je Gruppe/Eventgruppe | M1-08, M1-10, M1-12, M2-13, Abnahme M1-25 |

### Fachliche Regeln

| Regel | Umsetzung |
|---|---|
| Person ≠ Zugang | M1-02, M1-04 |
| Teamzugehörigkeit ≠ Diensteinsatz | M2-08, Abnahme M2-14 |
| Termin ≠ Treffen | M5-10, M5-11 |
| Anmeldung ≠ Zusage ≠ Anwesenheit | M2 (Zusage), M5-05 bis M5-08 (Anmeldung), M5-11 bis M5-16 (Anwesenheit), M7-03, M7-04, M7-07 (getrennte Auswertung), Abnahme M7-24 |
| Änderungen haben Folgen | M2-12 (Basis), M4-18 bis M4-20 |
| Zuständigkeit und öffentliche Freigabe | M1-12, M1-15, M7-12 bis M7-17 |
| Rechte gelten überall (Suche, Export, API) | M1-12, M1-13, M1-16, M1-21 |
| Jede Kennzahl hat eine Zählregel | M7-01, M7-09, M7-23 |

### Fallstricke aus PLAN2 §8.2

| Fallstrick | Maßnahme |
|---|---|
| Rechte-Modell | M1-09 bis M1-14, Erklärbarkeit als Feature |
| Mitgliedschaften zeitlich | M1-07 |
| Serientermine | M4-03 bis M4-06, Vorentscheidungen E4-1 und E4-2 |
| Felder schützen | M1-13 |
| Multi-Site | Standort-Dimension ab M1-01 |
| Automatisierung | M6-18, M6-19: Vorschau, Idempotenz, Audit |

## 8. Definition of Done (gilt für jede Aufgabe)

- Akzeptanzkriterien der Aufgabe sind erfüllt und durch automatisierte Tests abgedeckt (Unit- oder Integrationstest, bei Abnahmeaufgaben Playwright).
- Jeder Endpunkt hat eine Rechteprüfung und einen Test für den Fall „kein Recht“.
- Änderungen an Daten laufen durch das Audit-Log. Stammdaten und Planung werden archiviert. Personendaten müssen endgültig löschbar sein.
- OpenAPI ist aktuell, der Web-Client wurde neu generiert.
- Neue Texte liegen in vue-i18n, nicht im Code.
- Oberflächen funktionieren auf Smartphone-Breite.
- CI ist grün, Prisma-Migrationen sind enthalten und auf leerer Datenbank lauffähig.
