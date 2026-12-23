# Module und Plugins

## Betrieb

`GEMEINDE_FEATURES` ist ein JSON-Objekt in der Prozessumgebung der API. Ohne Angabe bleiben alle bisherigen Funktionen aktiv und Plugin-Code erhält keine Aufträge. Beispiel für die Shell vor dem Start der API:

```sh
export GEMEINDE_FEATURES='{"modules":{"announcements":false,"documents":false,"resources":false,"songs":true,"agenda":false},"plugins":["parish-note"]}'
```

Die fünf Schalter akzeptieren ausschließlich boolesche Werte. Ohne Lieder schaltet sich der Ablaufplan automatisch ab. Ein ausdrücklich aktivierter Ablaufplan ohne Lieder verhindert den Start. Unbekannte Schlüssel, fehlende oder doppelte Plugins und unvereinbare Abhängigkeiten verhindern ihn ebenfalls. Konten, Sitzungen, Rechte, Audit, Personen, Gruppen, Kalender, Dienstplanung, Nachrichten und Stammdaten bleiben Kernfunktionen. Der erste Ausbau unterstützt diese fünf optionalen Bereiche. Es gibt keinen Schalter für Sicherheitsprüfungen.

Alle Instanzen verwenden dieselbe Konfiguration. Vor einem Wechsel Schreibzugriffe anhalten, Sicherung erstellen, die Kernmigrationen wie gewohnt anwenden, alle API-Prozesse neu starten und Browser neu laden. Kein Mischbetrieb verschiedener Datenstände. Die Oberfläche lädt nach der Anmeldung `GET /api/features`. Rechte gelten zusätzlich. Konfiguration und installierte Erweiterungen bleiben serverseitig. Für die Erzeugung des vollständigen OpenAPI-Vertrags die Variable weglassen.

Deaktivierung bewahrt die Daten. Ausgenommen sind Abkündigungen: Ihre Bilder werden auch bei abgeschaltetem Bereich am Tag nach dem Löschdatum gelöscht. Personenpflege und Absagen sichern weiterhin bestehende Verknüpfungen. Aktive Buchungen blockieren Verschiebungen bei abgeschalteter Ressourcenverwaltung. Neue Termine erzeugen dann keine Buchungen. Aufgaben erscheinen bei abgeschalteten Ablaufplänen weder im persönlichen Kalenderabo noch als Grund für eine Terminbenachrichtigung.

## Eine Erweiterung entwickeln

Der öffentliche TypeScript-Vertrag steht in `apps/api/src/plugin-api.ts` (Typen `Plugin` und `Values`). Eine Datei nach dem Vorbild von `apps/api/src/parish-note.ts` anlegen, statisch in `apps/api/src/features.ts` importieren, in das installierte Angebot von `resolvePlugins` aufnehmen und die API neu bauen. Nur explizit ausgewählte IDs laufen. Pfade, URLs und Paketnamen aus Anfragen werden nie geladen.

**Vertrauensgrenze:** Auch der Modulimport führt Code aus. Nur geprüften lokalen Code einbauen. Plugins laufen mit den Prozessrechten der API ohne Sandbox. Importe und Manifeste müssen frei von Nebenwirkungen sein. Keine Zugriffe auf Datenbank, Netzwerk, Uhr oder Dateien im Plugin. Migrationen, Aktionen und Prüfungen sind synchrone, deterministische Funktionen. Serialisierbare Transaktionen dürfen sie wiederholen.

- `api: 1` ist die einzige akzeptierte Schnittstelle. Innerhalb dieser Version bleiben bestehende Signaturen und Semantik unterstützt. Inkompatible Änderungen benötigen eine neue API-Nummer.
- `version` und Werte von `requires` bestehen aus drei dezimalen Teilen mit jeweils einer bis neun Stellen ohne führende Nullen. Ausschließlich exakte Gleichheit gilt. Beispiel: `requires: { basis: "1.2.0" }`. Keine Bereiche, Vorabversionen oder Build-Zusätze. Jede Abhängigkeit muss selbst ausgewählt sein. `modules` nennt erforderliche optionale Bereiche.
- IDs, Aktionsnamen und Feldnamen beginnen mit einem Kleinbuchstaben, gefolgt von höchstens 47 Kleinbuchstaben, Ziffern oder Bindestrichen. Aktionsnamen gelten pro Plugin. Die Route `POST /api/plugins/{plugin}/{action}` ist für Erweiterungen reserviert. Kernbefehle lassen sich damit nicht ersetzen.
- Vor der ersten Migration werden alle ausgewählten Manifeste und der gerichtete Graph geprüft. Die Tiefensuche besucht IDs und Abhängigkeiten lexikografisch, jeweils zuerst die Abhängigkeiten. Diese Reihenfolge gilt auch für Prüfungen. Zyklen brechen den Start ab.
- Die Länge von `history` ist die Datenrevision. Jeder Eintrag enthält die vollständige Feldbeschreibung und eine Funktion `upgrade`. Die erste erhält ein leeres Objekt. Weitere Schritte erhalten die validierten Werte der vorigen Revision. Neue Schritte nur anhängen. Die Feldsignatur aller bisherigen Schritte muss gleich bleiben. Änderungen allein am Funktionscode sind nicht automatisch erkennbar.
- Pro ID gibt es einen Datensatz in `PluginState`. Felder sind Pflichtfelder vom Typ `text` (bis 4096 Zeichen), `integer` (sichere Ganzzahl) oder `boolean`. Zusätzliche Felder, verschachtelte Werte und ungültige Ausgaben werden abgewiesen. Beziehungen und eigene SQL-Anweisungen sind nicht Teil von API 1. Keine Fremdschlüssel in Textfeldern nachbilden.
- Die API validiert vorhandene Daten und Signaturen vor der Umstellung. Alle aktiven Plugins migrieren in einer gemeinsamen serialisierbaren Transaktion vor dem Start der Hintergrunddienste. Schreibkonflikte werden begrenzt wiederholt. Fehler rollen die gesamte Umstellung zurück. Gleiche Revisionen werden nur geprüft. Ältere Datenrevisionen der Software werden abgewiesen. Abwahl oder Ausbau löscht keine Datensätze. Eine ID darf nie für eine andere Erweiterung wiederverwendet werden.
- Jede Aktion nennt ein globales Recht und ein Eingabeschema. Die API prüft Sitzung, Simulation und Recht, validiert die Eingabe und ruft `run` mit schreibgeschützten Daten auf. Die Rückgabe ersetzt nur den eigenen Zustand. Änderungen und Audit sind atomar. Das Audit verbirgt die Nutzdaten. Erfolg liefert `{"saved":true}`.
- `acceptSettings` kann die geprüften Gemeindeeinstellungen zusätzlich ablehnen. Nur der Rückgabewert `true` erlaubt die Fortsetzung. Fehler brechen die Transaktion ab. Das Plugin erhält weder den Akteur noch einen Datenbankzugang.

## Beispiel ausprobieren

Mit der obigen Konfiguration starten und als Bürokonto mit globalem Recht `settings.manage` anmelden. In der Browserkonsole auf derselben Website ausführen:

```js
await fetch("/api/plugins/parish-note/save", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ note: "Termin" }),
}).then((response) => response.json());
```

Die Notiz reserviert eine Bezeichnung. Beim nächsten Speichern der Gemeindeeinstellungen lehnt das Beispiel diesen exakten Namen und Namen unter drei Zeichen ab. Eine leere Notiz hebt die Reservierung auf. Revision 1 speichert die Notiz, Revision 2 ergänzt den Änderungszähler. Die Aktion erhöht ihn bei jedem Speichern. Zur Prüfung dienen `apps/api/test/plugins.test.ts` und die Unit-Tests von Konfiguration und Command.
