# Projektanweisungen

Ergänze oder aktualisiere bei jeder Projektänderung im selben Änderungssatz die passende Seite der VitePress-Dokumentation unter `pages/`. Richte die Dokumentation an Endnutzer aus. Beschreibe geänderte Abläufe, Menübezeichnungen, Berechtigungen und Voraussetzungen so, wie sie in der Oberfläche erscheinen.

Verwende für neue oder geänderte Oberflächen die Tokens und Komponentenvorgaben aus `docs/design-system/`. Pflege anwendungsspezifische Anpassungen in `apps/web/src/style.css` oder in der jeweils betroffenen Komponente.

Für migrierte Backend-Module gilt der [Architekturumbau](docs/ARCHITEKTUR-UMSTELLUNG.md). Domain-Code verwendet seine eigenen Typen und Foundation. Application nutzt Domain, öffentliche Verträge und eigene Ports. Adapter verdrahten die konkreten Implementierungen am Composition Root. Importiere andere Module über ihren öffentlichen Einstiegspunkt und prüfe Änderungen mit `pnpm arch:check`. Dokumentiere bei neuen Commands Eingabe, Rechte, Fehlerfälle, Transaktionsgrenze und Tests. Bestehende Übergangskanten sind in der Architekturprüfung benannt.

Prisma-Abfragen laufen im Datenbankkontext des zuständigen Moduls. Verwende für modulübergreifende Lesezugriffe einen vorhandenen Modulvertrag oder trage das benötigte Modell im Modellverzeichnis `apps/api/src/database-model-owners.ts` als Lesefreigabe ein. Die fachliche Rechteprüfung und Feldfilterung bleiben im Use Case.

Registriere fachliche REST-Aktionen mit ihrem versionierten Schema in der Command- oder Query-Registrierung. Der REST-Adapter übersetzt die Eingabe in den registrierten Command oder die registrierte Query. Zielbezogene Rechte, Transaktionen und Fachregeln bleiben im Use Case.
