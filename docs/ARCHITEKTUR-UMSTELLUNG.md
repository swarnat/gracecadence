# Architekturumbau der Gemeindeplanung

**Stand** · Web-Funktionen migriert. Datenbank-Lese- und Schreibgrenzen umgesetzt. Fachliche REST-Aktionen zentral registriert. Weitere Schnittstellen geplant.

Die Gemeindeplanung wird schrittweise zu einem modularen Monolithen mit typisierten Commands umgebaut. TypeScript, NestJS, Vue, pnpm und PostgreSQL bilden die Ausgangsbasis. REST und Vue bleiben die ersten produktiven Schnittstellen. Der erste Umbau führt **Ablaufplan speichern** vollständig durch die neuen Schichten. Dafür bleiben der bestehende REST-Vertrag, die Daten und die Bedienung als Abnahmereferenz erhalten.

PhotoCraft dient als Vorbild für das Verhältnis zwischen Engine und Schnittstellen. Dort greifen Oberfläche, CLI und MCP auf gemeinsame Commands zu. Für die Gemeindeplanung liegt die Engine auf dem Server, damit alle Schnittstellen dieselben Rechte, Daten und Transaktionsregeln verwenden. [PhotoCraft – Agents and Under the Hood](https://github.com/storytold/photocraft#-agents)

## Ausgangslage und erster Schnitt

Vor der Umstellung lagen im [Ablaufplan-Controller](../apps/api/src/agenda.controller.ts) HTTP-Validierung, Berechtigungen pro Eventgruppe, fachliche Prüfungen und Prisma-Zugriffe zusammen. Er berührt Events, Dienste, Teams, Personen und Lieder. Die Dubletten-Zusammenführung in der [Personenverwaltung](../apps/api/src/infrastructure/people/merge.ts) schrieb zudem direkt in Ablaufpläne. Damit übt der erste Schnitt sowohl Schichtgrenzen als auch echte Modulgrenzen.

Die [Datenbankschicht](../apps/api/src/database.ts) übernimmt bereits serialisierbare Transaktionen, Wiederholungen bei Schreibkonflikten und Auditierung. Der [Sicherheitsinterceptor](../apps/api/src/security.ts) prüft Sitzung und wirksame Rechte bei Schreibvorgängen erneut innerhalb der Transaktion. Diese Garantien müssen über **jeden** Command-Einstiegspunkt gelten. Die [CI](../.github/workflows/ci.yml) liefert mit Typecheck, OpenAPI-Abgleich, Postgres-Integrationstests und Playwright die Ausgangsbasis für die Paritätsprüfung.

## Technische Schichten

| Schicht          | Verantwortung                                                                                   | Zulässige Abhängigkeiten                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Foundation       | Technische Grundtypen, `Result`, Uhr- und ID-Verträge, allgemeine Fehlerkategorien              | Standardbibliothek und ausdrücklich zugelassene reine Hilfsbibliotheken                                        |
| Domain           | Entitäten, Value Objects, fachliche Regeln und Domain Events eines Moduls                       | Foundation und eigene Domain                                                                                   |
| Application      | Command- und Query-Handler, Rechteprüfung, Orchestrierung, Transaktions- und Repository-Ports   | Foundation, eigene Domain und öffentliche Verträge                                                             |
| Infrastructure   | Prisma-Mapping, Transaktionen, Audit und Outbox, Authentisierung, SMTP, Worker und Dateiimporte | Foundation, eigene Domain und Application-Ports, öffentliche Verträge                                          |
| Interfaces       | HTTP-Controller, Vue, Windows-Desktop, CLI und MCP                                              | Öffentliche Verträge und öffentliche Use-Case-Schnittstellen. Netzgebundene Clients sprechen die Server-API an |
| Composition Root | Nest-Bootstrap, Registrierung und Verdrahtung von Handlern, Ports und Adaptern                  | Die zu verdrahtenden Schichten                                                                                 |

Pfeile zeigen Importabhängigkeiten. Application definiert die Ports, die Infrastructure implementiert. Zur Laufzeit liefert der Composition Root die Implementierungen.

```mermaid
flowchart TD
    I[Interfaces] --> A[Öffentliche Application-Schnittstellen]
    X[Infrastructure] --> A
    X --> D[Domain]
    A --> D
    D --> F[Foundation]
    A --> F
    C[Composition Root] --> I
    C --> A
    C --> X
```

Die Module liegen zunächst in einem Backend-Workspace-Paket mit einer festen Ordnerstruktur. Ein separates Foundation-Paket und ein öffentliches Vertragspaket begrenzen die Importe zwischen Anwendungen. So bleibt die fachliche Gliederung unabhängig von Deployment und Paketanzahl.

```text
packages/foundation/
packages/contracts/                     # Versionierte Eingaben und Ausgaben für Clients
packages/backend/src/modules/
  agenda/
    domain/
    application/
    public.ts                           # Öffentliche Use Cases und Verträge
  events/
  ...
apps/api/src/                           # REST-Adapter und Composition Root
  infrastructure/<modul>/               # Prisma- und Mail-Adapter je Modul
  composition/<modul>.ts                # Verdrahtung der Adapter je Modul
apps/web/src/                           # Vue und generierter HTTP-Client
```

Die Adapter eines Moduls liegen nicht unter `modules/<modul>/infrastructure/`, sondern unter `apps/api/src/infrastructure/<modul>/`. Sie brauchen Prisma und Nest, die das Backend-Paket nicht kennen soll. dependency-cruiser prüft, dass nur `apps/api/src/composition/` sie einbindet (W-06).

Das frühere Sammelpaket `packages/shared` ist aufgelöst (C-14). Jeder Inhalt liegt bei seinem Eigentümer: Schemas, Antwortformen und Rechtegruppen, die Web und Server gemeinsam prüfen, in `@gemeinde/contracts` (Rechtegruppen in `permission-groups.ts`, Lesemodelle des Dienstplans in `service-planning-views.ts`), die Startbündel der Rechte im Seed von `apps/api` und reine Anzeigehilfen wie Eventgruppenfarben und Sicherheitsstufen-Beschriftungen im Web. Die dependency-cruiser-Regel `no-shared-package` verhindert, dass das Paket zurückkehrt. Domain und Application verwenden weder Prisma-Typen noch Nest-HTTP-Fehler. Der REST-Adapter bildet fachliche Fehler weiterhin auf die bestehenden HTTP-Statuscodes und Fehlerantworten ab.

## Fachliche Module und Dateneigentum

| Modul                       | Besitzt                                                              | Öffentliche Zusammenarbeit                                                                 |
| --------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Identität und Rechte        | Konten, Sitzungen, Benutzergruppenfreigaben und Rechteauflösung      | Ermittelt Identität und wirksame Rechte für eine konkrete Aktion und einen Geltungsbereich |
| Personen und Gruppen        | Personenkartei, Teams, Gruppenmitgliedschaften                       | Liefert freigegebene Person- und Teamreferenzen und meldet Zusammenführungen               |
| Veranstaltungen             | Termine, Eventgruppen, Veranstaltungsorte und Zusatzdaten            | Liefert Beginn, Ort, Standort und Eventgruppe an die Planung                               |
| Gruppentreffen | Treffen und Serien einer Gruppe | Nutzt Gruppen, Mitgliedschaften und Events lesend |
| Dienstplanung               | Dienstkatalog, Positionen, Anfragen, Zusagen und Ersatz              | Liefert die Teamzuordnung eines Dienstes und verwaltet die Besetzung                       |
| Ablaufplanung               | Reihenfolge, Dauer, Verantwortung, Aufgaben und Liedbezüge pro Punkt | Nutzt öffentliche Veranstaltungs-, Dienst-, Team-, Personen- und Liedreferenzen            |
| Lieder                      | Lieddatenbank und SongBeamer-Originaldateien                         | Liefert Suchergebnisse und ausdrücklich freigegebene Lieddaten für den Ablauf              |
| Dokumente und Kommunikation | Jeweils eigene Dokumentserien bzw. Mailvorlagen und Zustellaufträge  | Stellen Veröffentlichung und Versand als eigene Use Cases bereit                           |

Dateneigentum gilt auch bei gemeinsamem PostgreSQL-Schema. Ein Moduladapter liest und schreibt seine eigenen Modelle. Modulübergreifende Leseansichten werden in der Application aus freigegebenen Daten zusammengesetzt oder über ausdrücklich benannte Read Models bereitgestellt. Infrastrukturübergreifende Joins für Read Models brauchen einen dokumentierten Eigentümer und eine Rechtefilterung. Sie geben keinen Zugriff auf fremde Schreibmodelle.

Die Dubletten-Zusammenführung zeigt eine synchrone Grenze. Die Application koordiniert die Umbuchung über einen öffentlichen Ablaufplan-Use-Case, der seine Aufgaben selbst ändert. Personenänderung und Umbuchung laufen gemeinsam in einer Transaktion. Für nachgelagerten Versand und andere asynchrone Effekte nutzen die Module versionierte Domain Events und eine transaktionale Outbox. Der vorhandene Mail- und Queue-Mechanismus bleibt dafür der Ausgangspunkt. Weitere ERP-Module wie Rechnungen oder Lager erhalten dieselbe Struktur, sobald ihr fachlicher Zuschnitt feststeht.

## Command-Vertrag und Ausführung

- **Commands** drücken eine fachliche Aktion aus, zum Beispiel `agenda.save.v1`. **Queries** lesen bestehende Daten, etwa `agenda.get.v1`. Versionierte Eingaben, Ausgaben und Fehlercodes beschreiben die öffentliche Schnittstelle. Clients können daraus ihre Typen ableiten.
- Der Eingangsadapter authentisiert den Aufrufer und validiert die äußere Eingabe. Der Server erzeugt daraus einen Kontext mit Identität, Geltungsbereich und Korrelations-ID. Rollen und Identitäten kommen aus der serverseitig geprüften Sitzung oder einem entsprechend berechtigten technischen Zugang.
- Application prüft die fachliche Berechtigung auf dem geladenen Ziel und validiert die betroffene Domain. Für Schreib-Commands umfasst eine gemeinsame Transaktionsgrenze auch die erneute Prüfung des Schreibzugriffs, Änderungen und den Audit- bzw. Outbox-Eintrag. Beim Wiederholen einer Transaktion werden Rechte und Invarianten erneut geprüft.
- Für parallel bearbeitete Daten bleibt die erwartete Revision Teil der Eingabe. Konflikte liefern einen stabilen Fehlercode und lassen sich im Client als Aufforderung zum Neuladen darstellen. Für wiederholbare Aufrufe mit externen Effekten wird ein Idempotenzschlüssel im fachlichen Geltungsbereich mit Eingabe und Ergebnis verknüpft.
- Der Adapter übergibt den Aufrufer als `Principal` aus `@gemeinde/foundation`: Simulationsstatus und eine Rechteprüfung gegen ein optionales Ziel (`principal(actor)` in `apps/api/src/access.ts`). Welche Rechte eine Fähigkeit ergeben, legt das Modul selbst fest und exportiert dafür Funktionen über seinen Einstiegspunkt, etwa `accessActor`, `administrationActor`, `songActor`, `eventEditor`, `calendarEditor`, `eventCapabilities` und `canEditEvent`. Adapter leiten keine Fähigkeiten aus Rechten ab.
- Die Registrierung führt pro öffentlicher Aktion Schema und Handler zusammen; die Rechte deklariert allein der Use Case. REST bildet bestehende Endpunkte darauf ab. CLI, Windows und MCP erhalten jeweils ausdrücklich freigegebene Operationen. Ein Audit erfasst Akteur, Aktion, Ziel und Ergebnis mit geeigneter Redaktion sensibler Inhalte.

Der erste Command übernimmt `PATCH /api/events/:id/agenda`. Die Application lädt Eventdatum, aktuelle Revision und Plan. Sie prüft getrennt, ob der Aufrufer Programmpunkte, Verantwortung oder Lieder ändern darf. Die Domain prüft Reihenfolge, Dauer und die Eindeutigkeit von Punkten. Die Application validiert sichtbare Personen, verfügbare Dienste und Teams am Standort über die Modulverträge. Der Dienst liefert sein aktuelles Team. Der Prisma-Adapter speichert den Plan wie bisher in `EventAgenda`. Der Query-Handler liefert die Namen, Startzeiten und Ansichtsrechte. Vue darf für die Bearbeitung eine Zeitvorschau anzeigen. Der gespeicherte Plan und die Berechtigungen werden auf dem Server bestimmt.

## Technisch erzwungene Architektur

1. Ein Architekturmanifest definiert Schichtkanten, Modulbesitz und öffentliche Exporte. TypeScript-Projektkonfigurationen und Paket-Exports grenzen die öffentlichen Einstiegspunkte ein. Pfadauflösung und interne Relativimporte werden zusätzlich geprüft.
2. `dependency-cruiser` prüft den aufgelösten TypeScript-Abhängigkeitsgraphen auf verbotene Kanten, Module-Zyklen, Type-only-Imports und dynamische Imports. ESLint ergänzt die Prüfung im Editor und in Vue-Komponenten. Die Vue-Abdeckung wird anhand verbotener Beispieldateien verifiziert. Dynamische Modulpfade bleiben auf explizit kontrollierte Einstiegspunkte begrenzt. [dependency-cruiser-Regeln](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md), [ESLint-Importregeln](https://eslint.org/docs/latest/rules/no-restricted-imports)
3. Migrierte Prisma-Adapter erhalten typisierte, auf die eigenen Modelle begrenzte Clients. Die Prüfung verbietet direkte Prisma-Client-Instanzen außerhalb der Verdrahtung. Modulübergreifende SQL-Leseabfragen werden als benannte Read-Model-Adapter im Manifest erfasst. Tests prüfen deren Rechtefilter und Datensicht.
4. Ein Pflichtschritt `pnpm arch:check` blockiert neue Verstöße. Temporäre Legacy-Ausnahmen gelten pro konkreter Abhängigkeit mit Begründung, zuständigem Migrationsschritt und Entfernungskriterium. Die CI führt Architekturprüfung, Typcheck, Unit-, Integrations- und Browsertests sowie OpenAPI-Abgleich aus. Der Repository-Schutz verlangt den grünen Status für den Hauptbranch.
5. `AGENTS.md` nennt die Modulgrenzen, erlaubte Importe, Testbefehle und Regeln für neue Commands. Ein Agent übernimmt jeweils einen bezeichneten fachlichen Schnitt. Änderungen am gemeinsamen Vertrag, Prisma-Schema und Architekturmanifest werden koordiniert. Ein Vertrag wird zuerst definiert und getestet, bevor die zugehörigen Adapter parallel umgesetzt werden.

Die Architekturtests enthalten absichtlich verbotene Beispiele, darunter `Domain → Prisma`, `Application → NestJS`, `Vue → Backend-Interna`, einen modulübergreifenden Deep Import und einen Zyklus. Ein paralleler Lauf mit erlaubten Beispielen stellt sicher, dass der Check die tatsächlichen Regeln prüft und die Migration vorankommen kann.

## Umstellungsreihenfolge und Abnahme

| Schritt                                            | Ergebnis                                                                                                                                                                                             | Abnahme                                                                                                                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0 · Ausgangsstand sichern                          | Öffentliche API, Rechtepfade, Legacy-Abhängigkeiten und Dateneigentum erfassen. Bestehende CI als Referenz ausführen                                                                                 | Aktuelle API- und Browserfälle sind reproduzierbar. Konflikte, Rechteänderungen während eines Schreibvorgangs und Auditierung sind durch Tests abgedeckt oder als Testlücke erfasst                                            |
| 1 · Schichten technisch vorbereiten                | Foundation und Vertragspaket anlegen, Paketgrenzen und Pflichtprüfung einführen, Regeln für Agenten dokumentieren                                                                                    | Erlaubte Testimporte bestehen. Verbotene Beispiele und neue Legacy-Kanten blockieren die CI                                                                                                                                    |
| 2 · Ablaufplan vertikal migrieren                  | Lesen, Speichern, Liedwahl und Ausgabe in getrennte Schichten überführen. Bestehende Endpunkte und Datenhaltung anbinden                                                                             | Ablaufplan speichern, umsortieren, drucken und unter **Meine Dienste** lesen. Teamverantwortung, getrennte Scoped-Rechte, alte Pläne und Revisionskonflikte bleiben abgedeckt. Zwei Adapter-Tests führen denselben Command aus |
| 3 · Kernmodule in Etappen migrieren                | Veranstaltungen und Dienstplanung, danach Personen, Gruppen und Rechte. Anschließend Lieder, Dokumente und Kommunikation. Kritische Abhängigkeiten schrittweise durch öffentliche Use Cases ersetzen | Pro Schnitt grüner API- und Browservergleich, keine neuen Legacy-Ausnahmen. Einladungen, Dienstanfragen, Sitzungsentzug, Personenzusammenführung und Mailzustellung behalten ihre Transaktions- und Sicherheitsgarantien       |
| 4 · Weitere Interfaces anbinden                    | Einen CLI-Einstieg für ausgewählte Commands und Queries anbieten. MCP mit begrenzten Toolrechten anbinden. Windows nutzt den gleichen Serververtrag                                                  | Ein Ablaufplan lässt sich über Web und CLI mit gleichem Ergebnis und gleichen Fehlercodes bearbeiten. MCP kann ausschließlich seine freigegebenen Aktionen im erlaubten Geltungsbereich ausführen                              |
| 5 · Erweiterungen und Veröffentlichung vorbereiten | Versionierte Plugin-Verträge, explizite Fähigkeiten, Testadapter und stabile Datenexporte definieren. Lizenzierung und Veröffentlichung als eigene Entscheidung dokumentieren                        | Beispielintegration erfüllt Modulgrenzen, Berechtigungsprüfungen und Vertragskompatibilität. Die gewählte Veröffentlichungsform und ihre Lizenzanforderungen sind geklärt                                                      |

Jeder Schnitt lässt sich separat ausrollen. Übergangsadapter verbinden die neuen öffentlichen Modulverträge entlang einer erfassten Abhängigkeit mit dem bestehenden Code. Falls später Strukturänderungen an Tabellen nötig werden, werden die neuen Strukturen zuerst additiv eingeführt, Daten nachgezogen und der Wechsel mit Integrationstests verifiziert. Alte Strukturen werden erst in einem späteren Schritt entfernt. Anwendungscode und alter Adapter bleiben während des Übergangs kompatibel mit dem bereits migrierten Datenbestand.

## Pilot und Entscheidungen

Der Pilot bleibt bis zur fachlichen Abnahme des Ablaufplans zurückgestellt. Als Startpunkt für die Umstellung dient Schritt 0 mit dem Ablaufplan als Referenzfall. Für die Pilotfreigabe arbeitet eine planende Person einen realen Gottesdienst durch, einschließlich Teamverantwortung, Liedwahl und persönlicher Aufgaben. Die weiteren Architekturpakete können danach entlang ihrer fachlichen Module fortgesetzt werden. [Projekt-Roadmap](ROADMAP.md)

Zur Abstimmung steht der vorgeschlagene Paketzuschnitt. Vor der Anbindung weiterer Interfaces werden deren Anmeldeverfahren, Toolumfang und Verteilung entschieden. Vor der Veröffentlichung wird festgelegt, welche Teile der Plattform und welche Integrationen unter welcher Lizenz verfügbar werden.

## Umsetzung der Ablaufplanung

`agenda.save.v1` liegt in `packages/backend/src/modules/agenda/application/`. Die Ablaufregeln liegen in der Domain. Der bestehende REST-Endpunkt delegiert über den in Nest verdrahteten Adapter an denselben Command, den der Test mit einem unabhängigen In-Memory-Adapter ausführt. Der Prisma-Adapter übernimmt die bestehende Transaktion, überprüft darin die Sitzung und Zugriffsrechte und schreibt über die vorhandene Auditierung.

| Vertrag | Eingabe und Berechtigung | Verhalten |
| --- | --- | --- |
| `agenda.get.v1` | Veranstaltungs-ID und ein Ablaufplanrecht für die Eventgruppe oder globale Einstellungsrechte | Lädt Plan und verknüpfte Angaben. Auswahloptionen für Dienste und Teams erfordern das Zuweisungsrecht. |
| `agenda.search-songs.v1` | Veranstaltungs-ID, Suchfilter und Recht zur Liedzuordnung | Durchsucht die Lieddatenbank mit der bestehenden Seitengröße. |
| `agenda.get-linked-song.v1` | Veranstaltungs-ID, Lied-ID und Zugriff auf den Ablaufplan | Liefert den Text eines verknüpften Liedes. Ohne Verknüpfung antwortet der Use Case mit `forbidden`. |
| `agenda.list-my-tasks.v1` | Authentifizierte Person aus dem Ausführungskontext | Liefert die bevorstehenden eigenen Aufgaben und zeigt an, ob der zugehörige Plan geöffnet werden darf. |
| `agenda.reassign-person.v1` | Quell- und Zielpersonen-ID aus der berechtigten Dubletten-Zusammenführung | Bucht persönliche Ablaufaufgaben in derselben Transaktion um und erhöht die Revision der betroffenen Pläne. Ungültige IDs ergeben `invalid`. Das Abbrechen der Zusammenführung rollt auch die Umbuchung zurück. |

Die REST-Integrationstests decken den Liedzugriff nach Eventgruppe, persönliche Aufgaben und die Umbuchung mit Revisionskonflikt ab. Der Ablaufplan-Controller delegiert vollständig über die verdrahteten Commands und Queries. Die Adapter greifen während der Umstellung über die in `scripts/architecture/` erfassten Übergänge auf Planung, Rechte und Liedsuche zu. `pnpm arch:check` prüft diese Grenzen in der CI.

## Umsetzung der Veranstaltungsplanung

| Command | Eingabe und Berechtigung | Transaktion und Fehlerfälle |
| --- | --- | --- |
| `events.create.v1` | Titel, Eventgruppe, Ort, Beginn und Ende. Erfordert `event.edit` für die Eventgruppe. | Legt Event und Termin gemeinsam an. Archivierte, fehlende oder standortfremde Orte ergeben `not_found`. Ende vor oder gleich Beginn ergibt `invalid`. |
| `events.update-schedule.v1` | Event-ID, Titel, Ort, Beginn und Ende. Erfordert `event.edit` für die bestehende Eventgruppe. | Aktualisiert den Termin, berechnet bei Zeit- und Ortsänderungen laufende Dienstanfragen neu und reiht Erinnerungen und E-Mails in derselben Transaktion ein. Persönliche Ansichten erhalten das Aktualisierungssignal nach dem Commit. Eine reine Titeländerung erhöht die Terminversion nicht. |
| `events.archive.v1` | Event-ID und `event.edit` für die bestehende Eventgruppe. | Archiviert Event und Termin mit demselben Zeitpunkt. Ein fehlendes oder bereits archiviertes Event ergibt `not_found`. |
| `appointments.create-standalone.v1` | Titel, Ort, Beginn und Ende. Erfordert `calendar.edit` am Standort des gewählten Orts. | Legt einen Einzeltermin an. Fehlende oder archivierte Orte ergeben `not_found`. Ungültige Zeiten ergeben `invalid`. |
| `appointments.update-standalone.v1` | Einzeltermin-ID und Termindaten. Erfordert `calendar.edit` am bisherigen und am neuen Standort. | Prüft beide Standorte und aktualisiert den Einzeltermin in einer Transaktion. Eventgebundene, archivierte oder fehlende Termine ergeben `not_found`. |
| `appointments.archive-standalone.v1` | Einzeltermin-ID und `calendar.edit` am zugehörigen Standort. | Archiviert den Einzeltermin. Eventgebundene Termine lassen sich nur über ihren Event-Command archivieren. |

Die Commands prüfen die Schreibberechtigung innerhalb der Eventgruppe oder am jeweiligen Standort und weisen simulierte Schreibzugriffe mit `forbidden` ab. Der Datenbankadapter bestätigt Sitzung und Rechte in der Transaktion. Integrationstests prüfen die Eventgruppengrenze, Standortbindung, Zeitvalidierung, gemeinsame Archivierung sowie ablaufende Dienstanfragen und wiederholte Terminänderungen mit Mailversand.

### Eventgruppen, Veranstaltungsorte und Kalenderabfragen

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `event-groups.create.v1` | Name, Standort, optionale Farbe und Beschreibung. Erfordert `eventGroup.manage` am aktiven Standort. Ohne Farbangabe wird eine Farbe aus der vorhandenen Palette gewählt. |
| `event-groups.update.v1` | Eventgruppen-ID und Gruppendaten. Erfordert `eventGroup.manage` am bisherigen und am Zielstandort. Die Standortänderung einer bereits verwendeten Gruppe führt zu `conflict`. |
| `event-groups.archive.v1` und `event-groups.restore.v1` | Eventgruppen-ID und `eventGroup.manage` am Standort. Aktive Events führen beim Archivieren zu `conflict`. |
| `venues.create.v1` und `venues.update.v1` | Name, Raum oder Adresse, Standort und beim Ändern die Ort-ID. Erfordert `venue.manage` am bisherigen und am Zielstandort. Fehlende Adressangaben führen zu `invalid`, ein Standortwechsel eines verwendeten Orts zu `conflict`. |

Die Commands prüfen Sitzung, Rechte und Referenzen innerhalb einer serialisierbaren Transaktion und verwenden die bestehende Auditierung. Fehlende Datensätze ergeben `not_found`. Der API-Test prüft Archivierung und Wiederherstellung, Standortkonflikte und das Ausblenden archivierter Gruppen.

Die Queries `events.list-calendar.v1`, `events.get-details.v1`, `appointments.list-standalone.v1`, `service-plan.list.v1`, `event-groups.list-visible.v1` und `venues.list-selectable.v1` bilden die bestehenden Ansichten ab. Kalenderübersicht und Eventdetails verwenden getrennte Rechte, und die Zeitraumabfragen akzeptieren höchstens 93 Tage. Der API-Test prüft beide Sichtbarkeitsstufen, die Ortsauswahl nach Eventgruppe und das Ausblenden von Einzelterminen bei Gruppenfilter.

## Umsetzung der Dienstplanung

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `service-categories.create.v1`, `service-categories.rename.v1`, `service-categories.archive.v1`, `service-categories.restore.v1` | Kategoriename bzw. Kategorie-ID. Erfordert das globale Recht `service.manage`. Aktive Dienste in einer Kategorie sperren die Archivierung mit `conflict`. |
| `services.create.v1`, `services.update.v1` | Name, Team und Kategorie. Beim Ändern zusätzlich Dienst-ID. Erfordert `service.manage` im Bezug auf das Zielteam und beim Ändern auch auf das bisherige Team. Fehlende Referenzen ergeben `not_found`. |
| `service-plan.set-demand.v1` | Event-ID, Dienst-ID und Anzahl. Erfordert `service.assign` für das Event. Mehrbedarf setzt einen verfügbaren Dienst voraus. Sind zum Reduzieren zu wenige Positionen offen, folgt `conflict`. |
| `service-assignments.request.v1` | Positions-ID und Person-ID. Erfordert `service.assign` für das Event. Die Person muss zur Auswahl stehen. Abgelaufene oder belegte Positionen ergeben `conflict`. |
| `service-assignments.answer-mine.v1` | Anfrage-ID und Antwort. Erfordert die Sitzung der angefragten Person, `service.respond` für das Event und die Teammitgliedschaft am Eventtag. Dieselbe Antwort ist wiederholbar. Bei gesperrter Anfrage folgt `gone`, bei einem ungültigen Zustandswechsel `conflict`. |
| `service-assignments.answer-link.v1` | Antworttoken und Antwort. Ein gültiges Token und die Teammitgliedschaft am Eventtag berechtigen zu einer Antwort. Verwendete oder abgelaufene Tokens ergeben `gone`. |
| `service-assignments.send-reminder.v1`, `service-assignments.expire.v1` | Anfrage-ID aus dem internen Worker. Erinnerungen und der Zustandswechsel bei Ablauf werden nur für entsprechend fällige Anfragen ausgeführt. |

Die Commands nutzen serialisierbare Transaktionen. Bei Anfragen bleiben Positionsstatus, Anfrage, E-Mail und geplante Jobs gemeinsam konsistent. Beim Antworten werden Anfrage und Position gemeinsam geändert. Unter **Meine Dienste** wird erst nach dem Commit eine Aktualisierung ausgelöst. Tests prüfen parallele Anfragen, Einzelversand bei wiederholter Erinnerung, einmalige Linkantwort, die Zuordnung von Personen und die Terminänderung laufender Anfragen.

Die Queries `service-categories.list.v1`, `services.list-selectable.v1`, `service-assignments.list-candidates.v1`, `service-assignments.list-mine.v1` und `service-assignments.preview-link.v1` decken die Lesewege ab. Die ehemalige Planungsservice-Klasse ist durch die Commands, Queries und den internen Worker abgelöst.

Der registrierte REST-Command `service-assignments.withdraw.v1` erhält die Positions-ID und erfordert `service.assign` für das jeweilige Event. Unbekannte oder archivierte Positionen ergeben `not_found`. Eine fehlende Berechtigung ergibt `forbidden`. Begonnene Events und Positionen ohne aktive Einteilung ergeben `conflict`. Versuch, Position und Absagemail werden in derselben Transaktion geändert. Persönliche Ansichten werden nach dem Commit benachrichtigt. Der API-Integrationstest prüft das Freigeben einer besetzten Position.

Beim Archivieren ruft die Eventplanung in ihrer laufenden Schreibtransaktion `service-assignments.cancel-event.v1` mit Event-ID und Zeitpunkt auf. Der Event-Command prüft vorher `event.edit`; der interne Command validiert seine Eingaben und ändert die dem Dienstplanungsmodul gehörenden Datensätze. Der API-Integrationstest prüft, dass danach keine aktiven Einteilungen bestehen.

## Umsetzung der Veranstaltungstypen und Zusatzdaten

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `event-types.create.v1`, `event-types.update.v1` | Struktur mit Felddefinitionen, beim Ändern auch Typ-ID und Revision. Erfordert `settings.manage`. Doppelte Feld-IDs, Typwechsel eines vorhandenen Feldes und ungültige Auswahloptionen ergeben `invalid`. |
| `event-data.assign-type.v1` | Event-ID, Typ-ID oder leere Zuordnung und Datenrevision. Ein Wechsel bei vorhandenen Daten oder Einträgen ergibt `conflict`. |
| `event-data.save-values.v1` | Event-ID, Typ-ID, Typ- und Datenrevision sowie Feldwerte. Pflichtfelder, Datumswerte und Auswahloptionen werden geprüft. |
| `event-entries.create.v1`, `event-entries.update.v1` | Event-ID, Titel, Feldwerte und Strukturrevision. Beim Ändern zusätzlich Eintrags-ID und -revision. Ein ausgeschalteter Eintragsbereich ergibt `conflict`. |
| `event-entries.archive.v1`, `event-entries.restore.v1` | Event-ID, Eintrags-ID und Revision. Eine Wiederholung mit dem aktuellen Stand lässt die Revision unverändert. |

Änderungen an Zusatzdaten und Einträgen erfordern `event.data.edit` für die sichtbare Veranstaltung oder Zugriff als berechtigte Person mit `settings.manage`. Der Adapter bestätigt Sitzung und Rechte in der Transaktion. Die Commands prüfen die zuständigen Revisionen und schreiben auditierte Änderungen gemeinsam. Ausgeblendete Felder und deaktivierte Eintragslisten behalten gespeicherte Werte. Der API-Test prüft Datumswerte, parallele Eintragsänderungen, gruppenbezogenen Zugriff, das Ausblenden und Wiederherstellen der Eintragsliste sowie Archivierung.

Die Queries `event-types.list.v1`, `event-data.list-overview.v1`, `event-data.get.v1`, `event-entries.list.v1` und `event-entries.get.v1` bilden die Lesezugriffe ab. Die Kalenderübersicht und Eintragsliste projizieren nur die dafür markierten aktiven Felder.

## Umsetzung der Personenstammdaten

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `people.create.v1`, `people.update.v1` | Stammdaten bzw. Personen-ID und Änderungen. `person.edit` in der höchsten benötigten Feldstufe. Bei einem Standortwechsel gilt die Standortberechtigung für beide Standorte. Archivierte Personen können nicht bearbeitet werden. |
| `people.archive.v1`, `people.restore.v1` | Personen-ID, globales `person.archive` und Leserecht für die Person. Zusammengeführte Datensätze können nicht einzeln reaktiviert werden. |
| `people.delete.v1` | ID einer archivierten Person, globales `person.delete` und Leserecht. Löscht die Person und ihre Dubletten endgültig. Jedes Modul mit Bezug zu Personen stellt dafür eine Löschfunktion unter `PERSON_ERASURE` bereit. |
| `people.disclose.v1` | Personen-ID, globales `person.disclose` und Leserecht. Sammelt alle gespeicherten Daten der Person und ihrer Dubletten und protokolliert den Zugriff. Jedes Modul mit Bezug zu Personen stellt seinen Teil unter `PERSON_DISCLOSURE` bereit. |
| `people.add-relationship.v1`, `people.archive-relationship.v1` | Personen-ID und Beziehung oder Beziehungs-ID. Erfordert `person.edit` ab Stufe 2 für beide Personen. Eltern-Kind-Beziehungen und Partnerschaften werden in einer kanonischen Richtung gespeichert. |
| `people.send-invitation.v1` | Personen-ID. Erfordert `person.invite` und Lesestufe 3 für die Person. Fehlende E-Mail-Adresse oder bereits belegte Kontozuordnung verhindern den Versand. |

Änderungen an Identitäten mit Mitgliedschaft in Benutzergruppen erfordern zusätzlich `access.manage`. E-Mail-Änderungen widerrufen offene Einladungen und Dienstanfragen. Beim Archivieren werden Sitzungen und offene Kontotokens widerrufen und kommende Dienstpositionen freigegeben. Rechte, Auditierung und diese Folgeschritte laufen in derselben Schreibtransaktion. Der CSV-Import `people.import-csv.v1` prüft die ausgewählten Zeilen neu. Er verwendet dieselben Regeln für das Anlegen von Personen und schreibt alle ausgewählten Datensätze in einer gemeinsamen Transaktion. `people.preview-import.v1` prüft Spalten, Werte und mögliche Dubletten. Beide Wege erfordern `person.import` und Lesestufe 5. Der Import erfordert zusätzlich Schreibstufe 5.

`people.get-invitation.v1` prüft dieselben Sichtbarkeitsregeln wie der Versand. Integrationstests prüfen den Schutz delegierter Konten, den Sitzungsentzug nach Archivierung sowie Archivierung und Wiederanlage derselben Familienbeziehung aus der Gegenrichtung.

### Dubletten, Ansichten und Personenabfragen

`people.merge-duplicates.v1` erwartet die ID der zu behaltenden Person, die Quell-ID und die zu übernehmenden Felder. Erfordert `person.merge`, globale Lese- und Schreibstufe 5 sowie `access.manage`, wenn eine der Personen zu einer Benutzergruppe gehört. Zwei Konten oder eine doppelte Besetzung desselben kommenden Dienstes führen zu `conflict`. Die Sammeltransaktion übernimmt Kontoverweise, Mitgliedschaftszeiträume, Dienste, Beziehungen und Ablaufaufgaben. Sie widerruft betroffene Zugänge und archiviert die Quelldublette. Die Ablaufplanung erhält den Auftrag über ihren eigenen Command in derselben Transaktion. Der Integrationstest prüft Rollback bei einer Doppelbesetzung und den erfolgreichen Transfer mit Revisionsprüfung des Ablaufplans.

`people.save-view.v1` speichert Name, Filter und Spalten pro Konto, `people.archive-view.v1` erwartet die ID einer eigenen Ansicht. Die Commands prüfen Sitzung und Schreibschutz in einer Transaktion und geben für fremde Ansichten `not_found` zurück. `people.list-views.v1` liefert aktive Ansichten des Kontos. Der Integrationstest prüft Kontotrennung, Archivierung und Wiederverwendung des Namens.

`people.search.v1`, `people.get-details.v1`, `people.get-activity.v1`, `people.get-history.v1`, `people.export-csv.v1` und `people.list-mail-recipients.v1` decken die Personenabfragen ab. Die Berechtigungs- und Feldstufen gelten auch in der Änderungshistorie, im CSV-Export und in der Empfängerliste.

## Umsetzung der Gruppen und Mitgliedschaften

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `group-types.create.v1`, `group-types.update.v1` | Name, Kategorie und Rollen, beim Ändern zusätzlich die Typ-ID. Erfordert `group.type.manage`. Ein verwendeter Typ behält seine Kategorie. Rollen können ergänzt werden. |
| `groups.create.v1`, `groups.update.v1` | Name, Typ, Standort, Status und optionale übergeordnete Gruppe. Beim Ändern zusätzlich die Gruppen-ID. Erfordert `group.edit`, Standortrechte beim Umzug und `access.manage` für den Zieltyp Benutzergruppe. Zyklen und Typwechsel einer verwendeten Gruppe ergeben `invalid`. Fehlende Referenzen ergeben `not_found`. |
| `memberships.record-period.v1` | Gruppen-, Personen- und Rollen-ID sowie Status, Beginn und optionales Ende. Erfordert `membership.edit` und bei Benutzergruppen `access.manage`. Neue Mitglieder müssen für die handelnde Person sichtbar sein. Falsche Rollen ergeben `not_found`, ungültige Zeiträume und Änderungen an archivierten Gruppen `invalid`. |

Sitzung und Berechtigungen werden in der Transaktion geprüft. Gruppenstatus und Statusverlauf werden gemeinsam gespeichert. Eine Änderung der Mitgliedschaft verkürzt einen überlappenden Zeitraum oder ersetzt seine Version am gleichen Beginn. Eine spätere Version begrenzt das Ende. Bei Benutzergruppen können delegierte Einladungen in derselben Transaktion widerrufen werden. Der Integrationstest prüft Rollenergänzung, gesperrten Kategorienwechsel, Zyklusvermeidung, zeitlich begrenztes Nachtragen und Ersetzen am gleichen Stichtag. Bestehende Fälle prüfen historische Sicht und den Widerruf von Einladungen.

`group-types.list.v1`, `groups.list-visible.v1`, `memberships.list-at-date.v1` und `memberships.list-history.v1` bilden die Lesezugriffe ab.

## Umsetzung der Rechteverwaltung

| Command | Eingabe, Rechte und Fehlerfälle |
| --- | --- |
| `role-bundles.create.v1`, `role-bundles.update.v1` | Name und eindeutige Rechte mit optionalen Stufen, beim Ändern zusätzlich Bündel-ID. Ein mit aktiven Freigaben unvereinbarer Geltungsbereich führt zu `invalid`. |
| `role-bundles.archive.v1`, `role-bundles.restore.v1` | Bündel-ID. Archivierung beendet gleichzeitig aktive Freigaben dieses Bündels. Bei Wiederherstellung können neue Freigaben angelegt werden. |
| `access-grants.create.v1`, `access-grants.replace.v1` | Benutzergruppe, optional ihre Rolle, ein Einzelrecht oder Bündel und der Geltungsbereich. Beim Ersetzen zusätzlich die bisherige Freigabe-ID. Ungültige Kombinationen führen zu `invalid`, fehlende Referenzen zu `not_found`. |
| `access-grants.archive.v1` | Freigabe-ID. Wiederholtes Archivieren liefert die bereits archivierte Version. |

Alle Commands erfordern `access.manage`. Der Adapter prüft Sitzung und Berechtigungen in der Schreibtransaktion. Bündeländerungen erzeugen eine Revision. Beim Ersetzen wird die vorherige Freigabe in derselben Transaktion archiviert, in der die neue angelegt wird. Der Integrationstest prüft Geltungsbereich, Rollback einer ungültigen Änderung, Bündelrevisionen und wirksame Rechte vor und nach der Archivierung und Wiederherstellung.

`role-bundles.list.v1` und `access-grants.list.v1` erfordern `access.manage`. `access.explain.v1` erfordert `access.simulate` und berechnet zu einem Ziel und optional einem Stichtag die Quellen, Feldstufe und Entscheidung. `access.resolve-effective.v1` ermittelt aktuelle und historische Rechte aus aktiven Mitgliedschaften, Gruppenstatus und der passenden Bündelrevision. Der Adapter behält die Datenbankabfragen und den revisionsabhängigen Cache für aktuelle Rechte.

## Umsetzung der Gemeindeeinstellungen und Verwaltungsstammdaten

`parish.update-settings.v1` speichert Gemeindenamen und Erinnerungszeit. `campuses.create.v1`, `campuses.rename.v1`, `campuses.archive.v1`, `campuses.restore.v1` und die entsprechenden `person-statuses.*.v1`-Commands bearbeiten die Stammdaten. Alle Änderungen erfordern `settings.manage` sowie eine gültige Sitzung. Sie werden in einer Schreibtransaktion auditiert. Ein Standort mit aktiven Eventgruppen lässt sich nicht archivieren und ergibt `conflict`. Fehlende IDs ergeben `not_found`. Integrationstests prüfen diese Sperre, die Auswahlliste nach Archivierung, scoped Sichtbarkeit und gespeicherte Erinnerungszeiten.

`directory.list-visible.v1` ermittelt die für die Person sichtbaren Standorte und Status. `directory.list-for-management.v1` liefert auch archivierte Stammdaten. `audit.list-recent.v1` liefert für berechtigte Personen die neuesten 200 Audit-Einträge.

## Umsetzung des Nachrichtenversands

`mail-messages.queue.v1` erwartet eine Gruppe oder Personen-IDs sowie Betreff und Text oder eine aktive Vorlage. Der Command ermittelt zulässige Empfänger und sichtbare Felder über die Personenabfrage in derselben Transaktion. Unvollständige Angaben und mehr als 500 Empfänger ergeben `invalid`. Eine nicht vollständig zulässige Empfängerauswahl ergibt `forbidden`, eine nicht verfügbare Vorlage `not_found`. Die personalisierten Nachrichten und Versandaufträge werden gemeinsam gespeichert. Der SMTP-Worker übernimmt die Zustellung.

`mail-templates.create.v1`, `mail-templates.update.v1`, `mail-templates.archive.v1` und `mail-templates.restore.v1` benötigen `mail.template.manage`. Vorlagenänderungen und das Einplanen prüfen Sitzung und Rechte innerhalb der Transaktion. `mail-templates.list.v1` liefert aktive Vorlagen an Personen mit Vorlagen- oder Versandrecht. `mail-recipients.list.v1` verwendet die bestehende Personenabfrage und liefert Namen und E-Mail-Adressen.

Integrationstests prüfen, dass bei einer teilweise unzulässigen Empfängerauswahl keine Nachricht eingeplant wird. Sie decken Vorlagenarchivierung, Personalisierung nach Feldfreigabe und SMTP-Wiederholungen ab.

## Umsetzung der Dokumentenverwaltung

`document-series.create.v1` und `document-series.rename.v1` verwalten Serien. Die Umbenennung ändert den Namen. Die Kennung für Serienlinks bleibt erhalten. `documents.upload-draft.v1` erwartet Metadaten und PDF, für Serienausgaben zusätzlich ein Titelbild. `documents.update-draft.v1` erwartet eine Dokument-ID, Metadaten und optionale Ersatzdateien. Ungültige Formate ergeben `invalid`, zu große Dateien `too_large` und Änderungen an veröffentlichten Ausgaben `conflict`.

`documents.publish.v1` und `documents.withdraw.v1` ändern den Veröffentlichungsstatus. Eine Wiederholung mit demselben Status erhält den bisherigen Veröffentlichungszeitpunkt. Alle Commands benötigen `document.manage` oder `settings.manage`. Der Adapter prüft Sitzung und Rechte innerhalb der Schreibtransaktion. Metadaten und Dateien werden gemeinsam gespeichert. Der Integrationstest prüft Dateivalidierung, unveränderte Dateien nach einem fehlgeschlagenen Update, Metadatenänderungen und die Wiederholung einer Veröffentlichung.

`document-series.list.v1`, `documents.list-editions.v1` und `documents.preview-file.v1` sind Lesezugriffe der Redaktion. `documents.get-published-file.v1` und `document-series.get-latest-file.v1` liefern veröffentlichte Dateien über öffentliche Links. Integrationstests prüfen identische Dateibytes, die Rückkehr zur vorherigen veröffentlichten Ausgabe und die Stabilität der Serienlinks.

## Umsetzung der Lieddatenbank

`songs.import-songbeamer.v1` übernimmt Dateinamen und Originalbytes. Erfordert `song.edit` oder `settings.manage`. Ungültige Dateinamen, Zeichenkodierungen, Folientrenner und zu große Dateien ergeben `invalid`. Der Adapter prüft Sitzung und Rechte in der Schreibtransaktion. Identische Bytes ergeben dieselbe Lied-ID, auch bei parallelem Import. Metadaten, Suchtext und Originalbytes werden gemeinsam gespeichert.

`songs.search.v1`, `songs.get-lyrics.v1` und `songs.download-original.v1` benötigen Zugriff auf die Lieddatenbank. Der Ablaufplan nutzt die Lieddaten über einen eigenen internen Port und prüft seine Eventgruppenrechte für Suche und verknüpfte Liedtexte. Das Verknüpfen validiert Lied-IDs innerhalb der Schreibtransaktion des Ablaufplans. Tests prüfen unterstützte Kodierungen, parallelen Import, unveränderte Downloadbytes und die getrennten Zugriffswege.

`songs.update-details.v1` erhält die Lied-ID sowie `youtubeUrl`, `spotifyUrl`, `songSelectUrl` und bis zu 30 Schlagwortnamen. Erfordert global `song.edit` oder `settings.manage`. Die Personensimulation ist schreibgeschützt (`forbidden`). Links müssen `https` verwenden und auf die freigegebenen Hosts zeigen. Andernfalls ergeben sie wie zu lange oder leere Schlagworte `invalid`. Ein unbekanntes Lied ergibt `not_found`. Die Application fasst Schlagworte ohne Rücksicht auf Groß- und Kleinschreibung und Leerzeichen zusammen. In einer Songs-Schreibtransaktion legt der Adapter unbekannte `SongTag`-Einträge über ihren eindeutigen Schlüssel an und speichert Links und `tagIds` am Lied. Beide Schritte werden auditiert. Da Datensätze nicht gelöscht werden, bleiben ungenutzte Schlagworte gespeichert. `songs.tags.list.v1` liefert mit Leserecht nur die Schlagworte, die einem Lied zugeordnet sind. `songs.search.v1` filtert optional nach einer Schlagwort-ID. `songs.get-lyrics.v1` liefert die CCLI-Nummer aus dem Dateikopf. Der wirksame SongSelect-Link ist der gespeicherte Link oder wird aus dieser Nummer erzeugt. Unit-Tests prüfen Hostprüfung, Rechte, Zusammenfassung und CCLI-Auswertung. Ein API-Test prüft Speichern, Wiederverwendung, Filter und Schlagwortliste.

Der benannte PostgreSQL-Lesezugriff `searchSongIndex` liegt im Liedadapter (`infrastructure/songs/song-search.ts`) und läuft über `Database.rawRead("songs", …)`. Er nutzt den generierten deutschen Suchvektor und einen Trigrammindex für akzentunabhängige und ähnliche Treffer. Ein Integrationstest prüft Titelpriorität, Tippfehler, Geltungsbereich und eine Antwortzeit unter 200 ms mit über 5.000 synthetischen Testliedern.

## Umsetzung der Kontofunktionen

| Command | Eingabe und Berechtigung | Verhalten und Transaktionsgrenze |
| --- | --- | --- |
| `accounts.sign-in.v1` | E-Mail, Passwort, optionaler zweiter Faktor, IP für Versuchsgrenzen und vorhandenes Sitzungstoken | Prüft das Passwort und kontrolliert vor dem Speichern, ob Konto oder Passwort zwischenzeitlich geändert wurden. Verbraucht den Faktor und erzeugt die neue Sitzung in einer Transaktion. Widerruft die bisherige Browsersitzung im Anschluss mit ihrer eigenen Audit-Zuordnung. Ungültige Anmeldedaten ergeben `unauthorized`, überschrittene Versuchsgrenzen `rate_limited`. |
| `accounts.sign-out.v1` | Sitzungstoken | Widerruft die zugehörige Sitzung idempotent und protokolliert die Änderung unter dem Konto. |
| `accounts.request-password-reset.v1` | E-Mail und IP für Versuchsgrenzen | Speichert Passwort-Link und Mailauftrag gemeinsam. Die Antwort gibt keine Auskunft darüber, ob die Adresse einem Konto gehört. |
| `accounts.reset-password.v1` und `accounts.accept-invitation.v1` | Zweckgebundenes Einmaltoken, neues Passwort und IP für Versuchsgrenzen | Prüfen Token, Person und konfiguriertes Passwortminimum. Verbrauchen das Token gemeinsam mit der Kontoanlage bzw. dem Passwortwechsel. Ein Reset widerruft bestehende Sitzungen und andere offene Reset-Links. Abgelaufene und verbrauchte Links ergeben `invalid`, ein zwischenzeitlicher Einladungs- oder Kontokonflikt `conflict`. |
| `accounts.issue-invitation.v1` | Personen-ID und die geprüfte Einladungsvollmacht aus der Personenverwaltung | Die Personenverwaltung prüft `person.invite`, Lesestufe 3 und bei Identitäten aus Berechtigungsgruppen zusätzlich `access.manage`. Innerhalb derselben Transaktion ersetzt das Kontomodul alte Einladungen und legt den Mailauftrag an. Eine fehlende E-Mail ergibt `invalid`, ein bestehendes Konto `conflict`. |
| `accounts.start-totp-enrollment.v1`, `accounts.confirm-totp-enrollment.v1` und `accounts.disable-totp.v1` | Aktive, nicht simulierte Sitzung. Je nach Aktion aktuelles Passwort, sechsstelliger Code oder Wiederherstellungscode | Bindet die Einrichtung zehn Minuten an ihre Sitzung. Die Bestätigung speichert den Faktor und die Wiederherstellungscodes gemeinsam. Aktivierung und Deaktivierung widerrufen andere Sitzungen. Eine ungültige Bestätigung ergibt `unauthorized` oder `invalid`, erneutes Einrichten eines aktiven Faktors `conflict`. |

`accounts.resolve-session.v1` und `accounts.check-session.v1` prüfen die Gültigkeit der Sitzung auch vor Schreiboperationen. `accounts.get-current-account.v1` liefert Kontoansicht und wirksame Rechte. `accounts.get-password-policy.v1` liefert die konfigurierte Mindestlänge. `accounts.simulate-account.v1` setzt `access.simulate` voraus und lehnt Personen ab, deren wirksame Rechte nicht vollständig durch die eigenen gedeckt sind (gleiche Berechtigung, mindestens gleiche Stufe, gleicher oder globaler Geltungsbereich). `accounts.get-invitation-status.v1` wird über die berechtigte Personenverwaltung aufgerufen.

`accounts.revoke-invitations.v1`, `accounts.revoke-person-access.v1`, `accounts.revoke-account-links.v1` und `accounts.transfer-person-account.v1` verarbeiten Kontoänderungen bei Änderungen an Personendaten, Eintritt in eine Berechtigungsgruppe, Archivierung und Dubletten-Zusammenführung. Die Commands erhalten die betroffenen Personen- und bei der Übernahme die Konto-ID. Der aufrufende Use Case prüft die Rechte und startet die Transaktion. Der Kontoadapter verlangt diese offene Transaktion und führt Widerrufe, Kontoübernahme und Audit-Einträge darin aus.

Die API-Tests prüfen Sitzungstausch, Versuchsgrenzen, abgelaufene und gleichzeitig eingelöste Links, Rechte auf Einladungen, Zwei-Faktor-Code und Wiederherstellungscodes sowie den Sitzungsentzug nach Faktorwechsel und Passwort-Reset. REST-Adapter behalten bestehende Routen, Cookies und Antwortformate.

## Datengrenzen beim Zusammenführen von Personen

`memberships.transfer-person.v1` übernimmt Mitgliedschaften vom Quelldatensatz für die verbleibende Person. Eingabe sind zwei verschiedene Personen-IDs und der Zeitpunkt für die Archivierung. Bereits belegte Zeiträume der verbleibenden Person haben Vorrang. Unbelegte Abschnitte der Quellmitgliedschaft werden mit ihrem ursprünglichen Status und ihrer Rolle ergänzt. Ungültige Eingaben ergeben `invalid`. Ob eine Person aktuell oder früher einer Berechtigungsgruppe zugeordnet war, beantwortet das Gruppenmodul über seinen internen Lesezugriff.

`service-assignments.release-for-person.v1` öffnet kommende Positionen einer Person erneut. Der Aufrufer wählt offene Anfragen oder alle aktiven Zuweisungen aus. Bei einer E-Mail-Änderung werden nur offene Anfragen freigegeben. `service-assignments.check-person-merge.v1` prüft zwei Personen-IDs und einen Stichtag und meldet doppelte kommende Besetzungen als `conflict`. `service-assignments.transfer-person.v1` ordnet Zuweisungen nach einer erfolgreichen Prüfung der verbleibenden Person zu. Ungültige Eingaben der Commands ergeben `invalid`.

Diese internen Aufrufe setzen die im Personen-Use-Case geprüften Rechte voraus. Für die Zusammenführung braucht es insbesondere `person.merge`, globale Lese- und Schreibrechte auf Stufe 5 sowie bei einer Berechtigungsgruppen-Identität `access.manage`. Gruppen- und Dienstadapter verlangen die offene, auditierte Transaktion der Personenverwaltung. Der Prisma-Client des Dubletten-Adapters erlaubt nur Personen und Beziehungen. ESLint blockiert direkte Schreibzugriffe auf Mitgliedschaften und Dienstpositionen in den Personenadaptern. Der API-Test prüft den vollständigen Rollback bei doppelter Besetzung und die Übernahme von Mitgliedschaftszeiträumen, Einsätzen und Ablaufaufgaben.

## Datengrenze zwischen Veranstaltungs- und Dienstplanung

`service-assignments.reconcile-event-schedule.v1` erhält Event-ID, neuen Beginn und Prüfzeitpunkt. Ungültige Eingaben ergeben `invalid`. Die Veranstaltungsplanung ruft den internen Command nach Prüfung von `event.edit` für die Eventgruppe und bei einer Änderung von Ort, Beginn oder Ende auf. Der Dienstplanungsadapter setzt die laufende autorisierte Transaktion voraus.

Die Dienstplanung setzt die Antwortfrist aktiver Anfragen auf den neuen Veranstaltungsbeginn oder auf 90 Tage nach Anfrage, je nachdem, welcher Zeitpunkt früher liegt. Sie schließt abgelaufene Anfragen, öffnet deren Positionen erneut und plant Ablauf und gegebenenfalls Erinnerung über die Queue. Die Veranstaltungsplanung verwendet die zurückgegebenen Personen und Empfänger, um die Terminänderung einmal pro Person und Terminversion einzureihen. Termin, Dienständerungen, Queue und Mailaufträge werden gemeinsam gespeichert. Die Ansicht **Meine Dienste** erhält ihre Aktualisierung nach dem Commit.

Der Prisma-Client für die Terminänderung ist auf Events, Termine, Eventgruppen und Orte begrenzt. Die Architekturprüfung deckt ausdrücklich die direkten Prisma-Schreibaufrufe auf Dienstzuweisungen aus Veranstaltungsadaptern ab. Der API-Test prüft die neue Antwortfrist, Ablauf- und Erinnerungsaufträge, das Schließen abgelaufener Anfragen und die Zustellung bei wiederholten Terminänderungen.


## Durchsetzung der Datenbank-Schreibgrenzen

Das [Modellverzeichnis](../apps/api/src/database-model-owners.ts) ordnet jedes Prisma-Modell genau einem Schreibverantwortlichen zu. Neue Modelle brauchen beim Typcheck einen Eintrag. Datenbankadapter eröffnen ihre auditierte Transaktion über `writeOwned`. Ein aufgerufenes Modul übernimmt über `joinOwnedWrite` vorübergehend sein eigenes Schreibrecht in derselben offenen Transaktion. Dazu gehören die Ablage des Mailauftrags, die Änderung von Dienstzuweisungen und die Umbuchung von Ablaufaufgaben. Die Zuständigkeit des aufrufenden Moduls gilt nach dem Aufruf wieder. Die bisherigen Sitzungs- und Berechtigungsprüfungen liegen am Einstieg des Use Cases.

Die Prisma-Erweiterung prüft die tatsächliche Mutation zur Laufzeit. Fremde Modellzugriffe und verschachtelte Relationsschreibvorgänge werden vor der Ausführung abgewiesen. Die Audit-Schicht erzeugt ihre Protokolle im internen Audit-Kontext. Welche Felder ein Audit-Eintrag enthält, legt die [Audit-Richtlinie](../apps/api/src/database-audit-policy.ts) pro Modell fest: `select` begrenzt die Felder, `redact` schwärzt Inhalte, `visible` markiert bewusst protokollierte Felder, `audited: false` nimmt ein Modell aus. Mit `satisfies Record<Prisma.ModelName, …>` braucht jedes neue Modell einen Eintrag. Ein Unit-Test gleicht die Richtlinie mit `Prisma.dmmf` ab und verlangt für jedes Json- oder Bytes-Feld und jedes Feld mit Namen wie `secret`, `token`, `hash`, `digest`, `password` oder `encrypted` eine ausdrückliche Einstufung. Wiederholungen, Wartezeiten und Zeitlimit der Schreibtransaktionen stehen in `transactionPolicy` (`database-transaction.ts`). Bricht PostgreSQL eine Transaktion wegen einer gleichzeitigen ab (`40001`, `40P01`), erkennt `isTransactionAbort` das in allen Fehlerformen von Prisma. Die Transaktion läuft dann nach einer zufälligen Wartezeit erneut und prüft Berechtigung und Regeln neu. Constraint-Konflikte, die eine Wiederholung auflöst, trägt das zuständige Modul dort in `retryableConflicts` ein. Folgeaktionen nach dem Commit (`afterCommit`) laufen einzeln; ein Fehler wird protokolliert und hält weder die übrigen Aktionen noch das Ergebnis auf. Der Startdatensatz hat eine eigene begrenzte Liste zulässiger Modelle. Das Bereinigen abgelaufener Zugriffslimits bleibt eine benannte Wartungsoperation.

Freies SQL aus Anwendungsadaptern wird in der CI abgewiesen. Lesendes SQL eines Moduls läuft über `Database.rawRead(owner, Prisma.sql…)`; die Anweisung liegt im Adapter des Moduls, zum Beispiel die Ablaufaufgaben einer Person in `infrastructure/agenda/agenda-person-index.ts`. ESLint verlangt als Eigentümer das Modul des Adapters. PgBoss schreibt seine Jobs ausschließlich aus dem Mail-Adapter in der laufenden Transaktion. Der Mail-Adapter besteht aus drei Teilen hinter der Fassade `Mail`: `JobQueue` (`job-queue.ts`) verwaltet pg-boss, die benannten Warteschlangen und die Worker, die jeden Job eines Stapels einzeln abschließen. `MailTransport` (`mail-transport.ts`) versendet per SMTP. `MailOutbox` (`mail-outbox.ts`) speichert Mailaufträge, prüft den versiegelten Inhalt mit einem zod-Schema und protokolliert Zustellung, Abbruch und endgültige Fehler. Fachliche Texte und Prüfungen registrieren die Module: Mailarten aus `mail-kinds.ts` über `registerDeliveryCheck`, die Dienstplanung ihre Anfrage- und Erinnerungsmails über `registerCurrentMessage` (`infrastructure/service-planning/service-request-mail.ts`). Die Architekturprüfung verbietet Werte-Importe aus `@prisma/client` in den Dateien direkt unter `apps/api/src` außer `database*.ts`; Typimporte bleiben erlaubt. Lesegrenzen gelten für alle Prisma-Modelle. Die folgenden Abschnitte beschreiben die besonders geschützten Bereiche und die modulübergreifenden Lesemodelle.

Die Architekturtests prüfen die Zuordnung der Schreibkontexte zu ihren Adaptern und den Zugang zu Prisma und SQL. Ein PostgreSQL-Test prüft die Abweisung fremder und verschachtelter Schreibvorgänge, den gemeinsamen Rollback mit Auditierung und die Rückkehr zum ursprünglichen Schreibkontext.

## Lesegrenzen für Konten und Mailaufträge

`readOwned` öffnet einen modulgebundenen Lesekontext für Konten, Sitzungen, Kontolinks, Wiederherstellungscodes, Zugriffslimits und Mailaufträge. Die Prisma-Erweiterung prüft direkte Modellabfragen und Relationen in Projektionen, Filtern, Sortierungen und Zählungen. Der Lesekontext erlaubt keine Mutationen. Bei einem internen Leseaufruf in einer Transaktion liest das zuständige Modul aus derselben Transaktion. Der Bootstrap darf wie bisher vorhandene Administrationskonten prüfen.

Die Personenverwaltung erhält bei Dubletten über den benannten Kontozugriff nur eine Konto-ID. Für die Zustellung von Konto-E-Mails erhält der Mailadapter eine Ja-Nein-Entscheidung vom Kontomodul. Dieser Zugriff prüft Gültigkeit, E-Mail und gegebenenfalls die Vollmacht für eine Einladung. Kontotoken, Passwort-Hashes und Anmeldedaten bleiben im Kontomodul. Der Versandadapter liest Mailaufträge in seinem eigenen Kontext.

Der PostgreSQL-Test prüft direkte Abfragen, verschachtelte Relationen, Filter und Zählungen sowie die angrenzende Schreibgrenze.

## Lesegrenze für das Audit-Protokoll

`AuditLog` lässt sich über den Datenbank-Lesekontext des Audit-Adapters abfragen. Die Verwaltung erhält nach Prüfung von `audit.read` und globaler Personen-Lesestufe 5 die neuesten Einträge. Die Personenhistorie erhält ausschließlich Einträge zur angefragten Person. Ihr Use Case prüft den Zugriff und filtert die Feldwerte und Namen nach den Sichtrechten.

Für Gruppen am Stichtag und die historische Rechteauflösung ermittelt der Audit-Adapter den Archivstatus der betreffenden Personen. Er gibt nur die IDs der zum Stichtag archivierten Personen zurück. Der Zugriff liest in einer laufenden Transaktion aus derselben Datenbanksicht.

Der Architekturtest prüft, dass Fremdmodule den Audit-Lesekontext nicht selbst öffnen können. Der PostgreSQL-Test prüft die Ablehnung direkter und fremder Abfragen. Bestehende API-Tests decken das Audit-Log in der Verwaltung, die Feldfilter in der Personenhistorie und archivierte Personen am historischen Stichtag ab.

## Lesegrenzen für alle Modelle

Jedes Prisma-Modell ist standardmäßig im Kontext seines Eigentümers lesbar. Das [Modellverzeichnis](../apps/api/src/database-model-owners.ts) nennt zusätzlich die Fremdmodelle, die für bestehende Lesemodelle freigegeben sind. Dazu gehören die Besetzung im Termindetail, die Mitgliedschaften und Einsätze im Personenprofil, die Kandidatensuche und die historische Rechteauflösung. Konten, Mailaufträge, Audit-Einträge, Dokumentdateien und Lieddaten haben keine solchen Fremdfreigaben. Der Startdatensatz verwendet die begrenzte Modellliste des Bootstraps.

Die Prisma-Erweiterung prüft jedes Modell, auch wenn es nur über eine Relation in Auswahl, Filter, Sortierung oder Zählung vorkommt. Die Adapter verwenden einen modulgebundenen Leseclient oder die Datenbanktransaktion ihres Moduls. Der Leseclient stellt nur Prisma-Leseoperationen bereit und bezieht sich bei einem Aufruf innerhalb einer Transaktion auf deren Datenstand. Die Architekturprüfung blockiert den ungebundenen Client und das direkte Öffnen eines fremden Modulkontexts. Die Zeilen- und Feldberechtigungen für Benutzer bleiben Teil der fachlichen Use Cases.

Die PostgreSQL-Tests prüfen fremde Modelle, verschachtelte Relationen, erlaubte Lesemodelle und die Lesesicht innerhalb einer zurückgerollten Transaktion. Neue modulübergreifende Abfragen müssen den benötigten Zugriff ausdrücklich im Modellverzeichnis benennen oder einen vorhandenen Modulvertrag verwenden.

## Zentrale Registrierung schreibender REST-Aktionen

Die REST-Adapter übergeben versionierte Befehle an die [Command-Registrierung](../apps/api/src/commands.ts). Jeder Eintrag entsteht mit `operation(schema, handler)` aus [command-registry.ts](../apps/api/src/command-registry.ts): Der Name kommt aus dem benannten Vertragsschema, der Handler hat die Form `(actor, command)` und erhält den geparsten Command unverändert. Rechte stehen nicht in der Registrierung, sondern genau einmal im Use Case. `createRegistry` weist unbekannte Namen, ungültige Eingaben und doppelt registrierte Namen ab.

Jedes Modul liefert seine Provider und Registry-Einträge in `apps/api/src/composition/<modul>.ts`. Ein Operationsprovider (`recordProvider`) bündelt dort die Adapter des Moduls zu `commands`, `queries` und gegebenenfalls `publicQueries` und `credentials`. `commands.ts`, `queries.ts` und `credential-commands.ts` sammeln diese Listen; `app.ts` bindet nur noch die Modulprovider ein. Nebenwirkungen beim Start laufen als Lifecycle-Hooks: Mail-Prüfungen in `onModuleInit`, Worker und der Mailversand in `onApplicationBootstrap`. ESLint verbietet den Zugriff auf `.options[n]` eines Vertrags; ein Unit-Test prüft, dass jeder versionierte Name in `apps/api/src` zu einem Vertragsschema gehört. Die Handler prüfen weiterhin den Geltungsbereich, Feldrechte und veränderliche Rechte in der Transaktion. Bei einer Personensimulation weist die Registrierung Schreibbefehle ab.

[Anmeldung, Passwort-Links und Dienstantworten per E-Mail](../apps/api/src/credential-commands.ts) verwenden dieselbe Registrierung mit einem eigenen Kontext für die vom REST-Adapter ermittelte IP-Adresse und das Sitzungscookie. Der jeweilige Handler prüft die Anmeldedaten oder das Token. Öffentliche Links und Dateien begrenzen benannte Profile aus [rate-limits.ts](../apps/api/src/rate-limits.ts) pro Client-Adresse. REST behält seine bestehenden Pfade, Antwortformate und Cookie-Verarbeitung. Interne Commands für Modulübergänge und Hintergrundjobs werden weiterhin direkt über die jeweiligen Modulgrenzen aufgerufen.

Die Use Cases prüfen ihre Eingabe, den Schreibschutz und die Rechte weiterhin selbst, weil andere Module und Hintergrundjobs sie ohne Registrierung direkt aufrufen. Die Registrierung prüft zusätzlich die nicht vertrauenswürdige HTTP-Eingabe. Beide verwenden dieselben Bausteine aus `@gemeinde/foundation`: `parseInput`, `assertWritable`, `requirePermission`, `requireAllowed`, `requireFound` und die Fabrikmethoden von `UseCaseError`. Kopien dieser Prüfungen entfallen damit; die doppelte Prüfung an Registrierung und Use Case ist bewusst als zweite Verteidigungslinie gewählt. ESLint verbietet in `packages/backend` eigene `safeParse`-Auswertungen, wiederholte Standardfehler und `new Date()` in Domain und Application.

Die Tests prüfen typisierte Ergebnisse, unbekannte Befehle, ungültige Eingaben und Schreibschutz in der Simulation. Die REST-Integrationstests prüfen die vorhandenen Rechte- und Konfliktfälle über die neue Verdrahtung. Weitere Schnittstellen brauchen eine ausdrückliche Auswahl der jeweils erlaubten Befehle.

## Zentrale Registrierung lesender REST-Aktionen

[Die Query-Registrierung](../apps/api/src/queries.ts) verbindet die versionierten Leseverträge mit den Abfragen der Fachmodule. Authentifizierte Abfragen erhalten den geprüften Nutzerkontext. Öffentliche Abfragen wie die Anzeige eines Antwortlinks oder einer veröffentlichten Ausgabe verwenden ein eigenes Register. Die Antwortlink-Vorschau behält ihre IP-basierte Begrenzung. Im Simulationsmodus bleiben Abfragen mit den Rechten der simulierten Person möglich.

Auch der Aktualisierungsstrom unter **Meine Dienste** hat einen benannten Query-Vertrag. Er prüft die Sitzung beim Öffnen und vor der Weitergabe einer Änderung. CSV-Exporte und Dateidownloads verwenden registrierte Queries. Die HTTP-Adapter setzen die Download- und Streaming-Header. Der technische Status unter `/health` bleibt ein Infrastruktur-Endpunkt.

Die Architekturprüfung blockiert direkte Importe von Modul-Ports und Datenbankzugriffen aus REST-Controllern. Der OpenAPI-Abgleich und die REST- und Browsertests prüfen die vorhandenen Routen, Rechte und Antwortformate.


## Ablaufplan-Vorlagen für Veranstaltungstypen

`event-types.create.v1` und `event-types.update.v1` nehmen optional eine geordnete Liste aus Titel, Dauer, Hinweisen und Team-ID entgegen. `settings.manage` bleibt erforderlich. Die Schreibtransaktion prüft neu referenzierte Teams auf aktiven Teamstatus. Ungültige Referenzen ergeben `invalid`. Die Typrevision schützt weiter vor konkurrierenden Änderungen. Bestehende Datensätze starten mit leerer Vorlage. Aufrufe ohne Vorlagenfeld erhalten die bisher gespeicherte Vorlage.

Die Query `event-types.list-agenda-teams.v1` liefert für berechtigte Verwalter die aktiven Teams und ihre Standorte. `agenda.get.v1` liest aus dem zugeordneten Veranstaltungstyp die Vorlage für berechtigte Ablaufplan-Bearbeiter. Das Übernehmen erzeugt einen bearbeitbaren Entwurf. Beim Speichern prüft `agenda.save.v1` die Eventgruppenrechte, Agenda-Revision und Standortgültigkeit der Team-Zuordnung in derselben Transaktion wie bei manuell erfassten Punkten. Der Browserfall prüft die Konfiguration, Übernahme mit Team und Bearbeitung des gespeicherten Ablaufs.


## Standardbausteine für Ablaufpläne

Die Commands `event-types.create.v1` und `event-types.update.v1` akzeptieren zusätzlich `agendaBlocks`. Feldschema und Teamvalidierung entsprechen denen der Vorlage. Beide Listen werden getrennt gespeichert. Die Migration ergänzt eine leere Bausteinliste für bestehende Typen. Ältere Typ-Updates ohne das Feld erhalten die Bausteine.

`agenda.get.v1` liefert die Bausteine an Bearbeiter des konkreten Ablaufplans. Jeder Klick erstellt im Entwurf eine eigenständige Kopie mit neuer ID. `agenda.save.v1` prüft wie bei jedem Ablaufpunkt die Revision, die Änderungsrechte und die Teamzuordnung. Der Browserfall prüft die separate Konfiguration, mehrmaliges Einfügen in einen bestehenden Ablauf und freie Reihenfolge. Der API-Test prüft Teamreferenzen und die Kompatibilität älterer Typ-Updates.

## Technischer Milestone 4

| Vertrag | Eingabe und Rechte | Transaktion, Fehler und Prüfung |
| --- | --- | --- |
| `calendar.series.create.v1`, `calendar.series.update.v1` | Eventgruppe, Ort, Wiederholungsregel und optionale Vorlage. Beim Ändern Termin-ID, erwartete Terminrevision, Zeit, Ort und Umfang. `calendar.edit` gilt für die Eventgruppe. | Serie und materialisierte Termine werden gemeinsam geschrieben. Ungültige Regeln ergeben `invalid`, fehlende Referenzen oder die Neuauswahl eines archivierten Orts `not_found`, überholte Revisionen `conflict`. Ein täglicher pg-boss-Job verlängert aktive Serien. Domain- und PostgreSQL-Tests prüfen Zeitumstellungen, Dubletten, Teilung, abgelöste Termine und Geltungsbereiche. |
| `event-templates.create.v1`, `update.v1`, `archive.v1` | ID der Eventgruppe, beim Ändern die Vorlagen-ID, Anlassdaten, Dienste und Ressourcen. `eventGroup.manage` gilt für den Standort. | Standortsübergreifende Referenzen ergeben `not_found`, doppelte Bedarfe `invalid`. Der Eventadapter speichert die Vorlage. Die Adapter für Zusatzdaten, Dienstplanung und Ressourcen übernehmen die Erzeugung ihrer Datensätze in derselben Serientransaktion. Der API-Test prüft unveränderten Altbestand und neue Events mit offenen Positionen. |
| `absences.create.v1`, `update.v1`, `delete.v1`, `service-preferences.save.v1` | Person und Zeitraum, optional Abwesenheits-ID und Grund. Eigene Abwesenheit oder `absence.edit` am Standort oder in der Gruppe. Der Grund setzt eigene Identität oder `person.read` auf Feldstufe 4 voraus. Präferenzen gelten für eigene Dienste im Team. | Die Dienstplanung prüft Zweck und Geltungsbereich in einer Schreibtransaktion. Sie archiviert gelöschte Zeiträume und schützt den Grund im Audit. Der API-Test prüft den Grundzugriff, Standortgrenzen, Abwesenheitswarnung und Sortierung im Kandidatendialog. |
| `service.swap.propose.v1`, `respond.v1`, `respond-link.v1`, `approve.v1` | Eigene eingeteilte Position und optional eine Teammitglieds-ID. `service.swap` gilt für das Event. Die Antwort prüft das adressierte Angebot über Sitzung oder einmaliges Token. Die Freigabe erfordert `service.assign` für das Event. | Angebot, Positionsstatus, Antworten, Ersatz, Ablaufjob und Mailaufträge laufen gemeinsam. Abgelaufene Links ergeben `gone`. Parallel angenommene Angebote können nur eine Ersatzperson festlegen. Wiederholte gleiche Antworten und Freigaben verwenden das gespeicherte Ergebnis. Tests prüfen Teamgrenzen, Statusgeschichte, genau eine Mail pro Person und Freigabe. |
| `resources.create.v1`, `update.v1`, `archive.v1`, `book.v1`, `decide.v1` | Standort, Art, Buchungsmodus, mögliche Freigabegruppe und Raumbezug. Buchungs-ID und Zeit bzw. Entscheidung und Begründung. `resource.manage`, `resource.book` und `resource.approve` gelten am Ziel. | Der Ressourcenadapter schreibt Ressourcen und Buchungen in einer serialisierbaren Transaktion. PostgreSQL erzwingt überschneidungsfreie bestätigte halboffene Zeiträume mit `btree_gist`. Buchen und Bestätigen warten vorher auf eine Sperre je Ressource (`lockUntilCommit`), damit sich gleichzeitige Vorgänge an diesem Constraint nicht gegenseitig blockieren. Eine Belegung ergibt `conflict`. API-Tests prüfen parallele Freigaben, gespeicherte Zustände, Wiederholungen, Audit, Mailaufträge und den Belegungsplan. |
| `events.preview-change.v1`, `events.reschedule.v1` | Event-ID, neuer Terminplan, erwartete Revision zur Bestätigung und die Wahl zur erneuten Zusage. `event.edit` für ein Event oder `calendar.edit` für die Serie. | Die Vorschau kombiniert öffentliche Ports für Ressourcen, Dienstplanung und Ablauf. Sie filtert Personen nach Feldrechten. Die Schreibtransaktion umfasst Termin, Umbuchung, `ChangeNotice`, `appointment.rescheduled.v1` im Event-Outbox und deduplizierte Versandaufträge. Überholte Revisionen ergeben `conflict`. Der PostgreSQL-Test prüft erneute Bestätigung, ursprüngliche Zusage und die Öffnung nach Absage. |
| `songs.arrangements.create.v1`, `update.v1`, `archive.v1`, `save-score.v1` | Lied-ID, metadata und gegebenenfalls Arrangement-ID oder PDF. `song.edit` gilt global. | Der Liedadapter validiert die Datei und prüft die Berechtigung vor der Änderung. Archivierte Fassungen bleiben über bestehende Pläne lesbar, neu hinzugefügte Referenzen auf archivierte Fassungen ergeben `invalid`. Der PostgreSQL-Test prüft Altangaben, Notenbytes und archivierte Fassungen. |
| `calendar.feeds.issue.v1`, `revoke.v1` | Persönlicher Feed oder Eventgruppen-ID. Eventgruppenfeeds erfordern `calendar.read`. Der Widerruf erfordert das besitzende Konto. | Das Kontomodul speichert einen Token-Digest. Der Abruf prüft aktuelle Kontozuordnung, Widerruf, Gruppenrecht und IP-Limit. Widerrufene gültig formatierte Tokens ergeben `not_found`. Integrationstests prüfen stabile UID, steigende Sequenz und Widerruf. |

Die übrigen registrierten Queries lesen Eventvorlagen, Kalenderdaten, Ressourcenauswahl und -verfügbarkeit, eigene Präferenzen, Abwesenheiten und Tauschangebote, Liedarrangements, Noten sowie die optionale SongBeamer-Ablaufdatei. Die zuständigen Module behalten ihre Schreibmodelle. Die Adapter für Ressourcen erhalten Datenbankkontext, Berechtigungsprüfung und Mail-Port am Composition Root. Die neuen modulübergreifenden Lesezugriffe sind im Modellverzeichnis benannt.

Bei einer Serienverschiebung folgt das logische Vorkommensdatum einer Ausnahme ihrer Position in der Wiederholungsregel. Die Termintransaktion gibt belegte logische Daten vor einer Wiederverwendung frei. Ein abgelöster Termin behält ID, Zeit, Ort und Revision. Die Metadatenänderung erzeugt keine Änderungsmail und kein `appointment.rescheduled.v1`. PostgreSQL-Tests prüfen die Eindeutigkeit bei Verschiebungen in beide Richtungen und wiederholte Läufe des täglichen Jobs.

Die Dienstplanung liest Termin und Ort für Kandidatensuche, Antwort und Tausch. Das Veranstaltungsmodul liest die Wiederholungsregel für die Serienbearbeitung. Der PostgreSQL-Test zur Lesegrenze prüft beide Projektionen und die Ablehnung der verschachtelten Serienrelation im Dienstplanungskontext. Bei Absagen fasst die Dienstplanung die Nachrichten pro Person und Event zusammen. Der Mail-Schlüssel enthält die sortierten IDs der betroffenen Einteilungen. Der Archivierungsvorgang verwendet die betroffenen Personen für den Abgleich mit Ablaufaufgaben und Buchungen.

Der Browserfall verbindet vier Sonntage, Raumkonflikt, Einzeländerung, deduplizierte Mails, Diensttausch und Ablehnung im fremden Geltungsbereich. Die technische Prüfung ersetzt die fachliche Pilotabnahme M4-02 nicht.

Der Serien-Command und die Vorschau prüfen die Terminrevision. Die Kalenderdatei verwendet sie auch für `SEQUENCE`. Die Versandversion steigt bei Zeit- oder Ortsänderungen und bei einer Absage. Ein PostgreSQL-/Mailpit-Test sperrt SMTP während einer Verlegung, benennt die Serie um und prüft nach Freigabe den einmaligen Versand. Ältere Versandversionen werden weiterhin verworfen.

Beim Bearbeiten darf ein bereits zugeordneter archivierter Ort am Standort der Eventgruppe erhalten bleiben. Neue Zuordnungen erfordern einen aktiven Ort. Der tägliche Job prüft den aktiven Serienort vor der Materialisierung. Domain- und PostgreSQL-Tests decken Einzeltermin, Teilserie, ganze Serie und die standortbezogenen Rechte ab.

## SongBeamer-Abschnitte und Versfolgen

| Vertrag | Eingabe und Rechte | Transaktion, Fehler und Prüfung |
| --- | --- | --- |
| `songs.get-lyrics.v1`, `agenda.get-linked-song.v1` | Lied-ID, im Ablauf zusätzlich die Event-ID. Die Modulrechte für Liedansicht und verknüpften Liedtext bleiben maßgeblich. | Der Liedadapter leitet Abschnitte und Originalfolge aus den gespeicherten Originalbytes ab. Unbekannte, leere und mehrdeutige Einträge bleiben mit leerer Abschnittsreferenz sichtbar. UTF-16- und Windows-1252-Bestandsdaten werden im Upgrade-Test geprüft. |
| `songs.arrangements.create.v1`, `songs.arrangements.update.v1` | Lied-ID, Arrangementdaten und eine optionale `verseOrder` mit bis zu 500 Markern. Beim Ändern zusätzlich die Arrangement-ID. Rechteprüfung mit globalem `song.edit`, Personensimulation schreibgeschützt. | Marker müssen im zugehörigen Lied eindeutig auflösbar sein. Unzulässige Zeichen, zu lange Listen und unbekannte Marker ergeben `invalid`. Fremde oder archivierte Änderungen ergeben `not_found`. Die Prüfung und der auditierte Schreibvorgang laufen in derselben Songs-Transaktion. Der API-Test deckt Wiederholungen, unabhängige Fassungen, Altaufrufe und erneuten Import ab. |
| `songs.arrangements.download-songbeamer.v1`, `agenda.download-arrangement-songbeamer.v1` | Lied-ID und Arrangement-ID oder Event-ID und verknüpfte Arrangement-ID. Es gelten die Liedleserechte bzw. die Ablaufplan-Leserechte am Event. | Nur die zur Route passende Song-Arrangement-Kombination wird im Songs-Lesekontext geladen. Der Ablauf-Use-Case überprüft die Verknüpfung am gespeicherten Ablauf, auch bei archivierten Fassungen. Die Integrationsprüfung deckt fehlende Sitzung, fremdes Ziel, Leserecht und Simulation ab. |
| `agenda.export-songbeamer.v1` | Event-ID und Zugriff auf den gespeicherten Ablaufplan. | Die vorhandene COL-Serialisierung schreibt die Versfolge des ausgewählten Arrangements als Delphi-String in `VerseOrder`. Bei einem explizit leeren Array verweist sie auf die innerhalb des Ablaufs herunterladbare Arrangement-SNG. Der API-Test prüft beide Fälle und die fremde Eventgruppe. |

Die additive Migration ergänzt `SongArrangement.verseOrder` als nullable JSONB im Eigentum des Songs-Moduls. SQL-`NULL` kennzeichnet frühere Fassungen oder Clients ohne Angabe und erhält den bisherigen COL-Dateiverweis. Ein explizites leeres Array wird gespeichert und verhindert, dass die Originalfolge im Arrangement-Export wieder erscheint. Ein fehlendes Feld lässt beim Aktualisieren den gespeicherten Wert bestehen. Der SNG-Export beider Leerzustände entfernt alle VerseOrder-Metadaten vor der ersten Folie. Er erhält den restlichen Inhalt und seine Zeilenenden und schreibt UTF-8 mit BOM. Die Originaldatei bleibt über ihren eigenen Download bytegleich verfügbar. Der Ablauf greift über seinen Songs-Port zu. Die Modelle erhalten keine zusätzlichen Fremdleserechte.

Die [SongBeamer-Versmarker](https://wiki.songbeamer.de/index.php?title=Song) und das [COL-Beispiel](https://forum.church.tools/topic/625/cs-songs-ablaufreihenfolge/4) bestimmen die Serialisierung. Die automatisierten Tests prüfen den Dateiaufbau. Das Öffnen in der SongBeamer-Desktopanwendung gehört zur manuellen Abnahme.
