# Betrieb und Sicherung

Diese Seite richtet sich an alle, die die Gemeindeplanung auf einem Server installieren und betreuen. Du brauchst Erfahrung mit der Kommandozeile und mit Docker.

## Voraussetzungen

- Ein Linux-Server mit Docker und Docker Compose ab Version 2.21. Für den Bau des Images braucht er etwa 4 GB Arbeitsspeicher.
- Eine Internetadresse, zum Beispiel `planung.example.org`, die auf den Server zeigt. Die Ports 80 und 443 müssen aus dem Internet erreichbar sein, damit die Anwendung ihr HTTPS-Zertifikat selbst abrufen kann.
- Ein Postfach oder Mailserver für den Versand.

## Installieren

1. Lade den Quellcode auf den Server und wechsle in den Ordner `deploy`. Alle Befehle auf dieser Seite führst du dort aus.
2. Lege die Konfiguration an:

   ```sh
   cp .env.example .env
   chmod 600 .env
   ```

3. Öffne `.env` und trage Adresse, Mailserver und die E-Mail-Adresse des ersten Bürokontos ein. Erzeuge die Werte für `POSTGRES_PASSWORD` und `APP_SECRET` jeweils neu mit `openssl rand -hex 32`. Setze bei `ADMIN_PASSWORD` ein Passwort mit mindestens zwölf Zeichen.
4. Baue das Image, richte die Datenbank mit dem ersten Konto ein und starte die Anwendung:

   ```sh
   docker compose build --pull app
   docker compose run --rm setup
   docker compose up --detach --wait
   ```

5. Entferne `ADMIN_PASSWORD` wieder aus `.env`.
6. Melde dich unter deiner Adresse mit dem Bürokonto an. Die Anwendung verlangt sofort die [Zwei-Faktor-Anmeldung](./einstieg.md#zwei-faktor-anmeldung-einrichten).
7. Bewahre eine Kopie von `.env` getrennt vom Server auf, zum Beispiel in einem Passwortmanager. Ohne `APP_SECRET` sind die zweiten Faktoren aller Konten verloren.

Welche Bereiche die Anwendung zeigt, legst du bei Bedarf mit `GEMEINDE_FEATURES` in `.env` fest, zum Beispiel `GEMEINDE_FEATURES={"modules":{"songs":false,"agenda":false}}`.

### Hinweise auf Geräten einschalten

Damit Mitglieder [Hinweise auf Handy oder Rechner](./benachrichtigungen.md#hinweise-auf-handy-und-rechner) bekommen, trage in `.env` bei `PUSH_PRIVATE_KEY` einen Wert aus `openssl rand -hex 32` ein und starte die Anwendung neu. Ohne Wert fehlt die Einstellung in der App.

- Der Server stellt Hinweise über die Dienste der Browser zu, also über Google, Mozilla, Apple oder Microsoft. Er braucht dafür ausgehende HTTPS-Verbindungen.
- Diese Dienste erfahren die Adresse deiner Anwendung und den Zeitpunkt. Der Inhalt ist für das Gerät verschlüsselt und nennt weder Titel noch Namen. Nimm die Dienste in deine Datenschutzhinweise auf.
- Bewahre auch diesen Schlüssel in deiner Kopie von `.env` auf. Nach einem Wechsel müssen alle die Hinweise auf ihren Geräten neu einschalten.

## Aktualisieren

Lies vorher im [Changelog](./changelog.md) den Abschnitt **Dependencies**. Hole danach den neuen Quellcode und führe aus:

```sh
docker compose exec backup sh /usr/local/bin/backup.sh now
docker compose pull proxy postgres
docker compose build --pull app
docker compose up --detach --wait
```

Nennt das Changelog neue Startdaten, zum Beispiel ein neues Rollenbündel, ergänze sie danach mit:

```sh
docker compose run --rm setup
```

Der Befehl legt nur an, was unter dem mitgelieferten Namen fehlt. Vorhandene Rollenbündel und Konten ändert er nicht. Hast du ein mitgeliefertes Rollenbündel oder einen Gruppentyp umbenannt, entsteht das Original dabei noch einmal.

Die Datenbank wird beim Start automatisch angepasst. Während des Neustarts ist die Anwendung kurz nicht erreichbar. Baue das Image auch ohne neue Version etwa einmal im Monat neu, damit Sicherheitsupdates von Node.js und Debian ankommen.

## Sichern

Der Dienst `backup` sichert alle 24 Stunden in den Ordner `deploy/backups`:

- Jede Datei `gemeinde-….dump` enthält die ganze Datenbank, auch Dokumente, Lieder und Abkündigungen.
- Der Unterordner `files` enthält die [Bilder der Gruppen](./kommunikation.md#bilder). Er gilt für alle Sicherungen gemeinsam, und jede Sicherung ergänzt nur neue Bilder.

Sicherungen werden nach 14 Tagen gelöscht, aber nur, wenn eine neue gelungen ist. Ein gelöschtes Bild bleibt so lange in `files`, wie eine Sicherung es noch braucht. Den Ordner und die Frist änderst du mit `BACKUP_DIR` und `BACKUP_KEEP_DAYS` in `.env`.

Eine zusätzliche Sicherung erstellst du mit:

```sh
docker compose exec backup sh /usr/local/bin/backup.sh now
```

**Kopiere den ganzen Ordner täglich auf ein anderes Gerät, auch `files`.** Fällt der Server aus, sind sonst auch sie weg. Die Dateien enthalten alle Personendaten unverschlüsselt. Verschlüssele sie deshalb vor der Übertragung, zum Beispiel mit `restic` oder `age`, und beschränke den Zugriff. Sichere `.env` getrennt davon.

### Sicherungen und gelöschte Personen

Löschst du eine Person oder ein Bild endgültig, bleiben sie in älteren Sicherungen enthalten, bis diese gelöscht werden. Halte die Frist deshalb kurz und wende sie auch auf Kopien an anderen Orten an. Nenne die Frist in deinem Verzeichnis der Verarbeitungstätigkeiten.

## Wiederherstellen

::: warning
Die Wiederherstellung ersetzt alle Daten. Was nach der Sicherung eingegeben wurde, geht verloren.
:::

1. Stoppe die Anwendung und sieh nach, welche Sicherungen es gibt:

   ```sh
   docker compose stop app backup
   ls backups
   ```

2. Stelle die gewünschte Sicherung wieder her:

   ```sh
   docker compose run --rm --no-deps backup restore gemeinde-2027-01-31T020000Z.dump
   ```

   Die bisherigen Daten werden erst ersetzt, wenn die Sicherung vollständig eingelesen ist.

3. Starte die Anwendung:

   ```sh
   docker compose up --detach --wait
   ```

4. **Lösche erneut, was seit der Sicherung endgültig gelöscht wurde.** Der Befehl zeigt dir dafür die Adressen der betroffenen Personen, Angebote und Bilderordner. Auf einem neuen Server fehlt dieser Vergleich. Notiere dir endgültige Löschungen deshalb mit Datum und der Kennung aus der Adresse des Profils, solange ältere Sicherungen bestehen.

E-Mails, die zum Zeitpunkt der Sicherung noch auf den Versand gewartet haben, werden nach der Wiederherstellung verschickt, auch wenn sie inzwischen angekommen sind.

**Auf einem neuen Server** installierst du zuerst wie oben mit der aufbewahrten `.env`. Lege danach die Sicherung und den Ordner `files` in den Ordner `deploy/backups` und stelle sie wieder her.

Probiere die Wiederherstellung einmal aus, bevor du sie brauchst, am besten auf einem zweiten Rechner.

## Überwachen

- `docker compose ps` zeigt den Zustand aller Dienste. Der Dienst `backup` wird **unhealthy**, wenn die letzte Sicherung älter als 26 Stunden ist.
- `https://deine-adresse/health` antwortet mit `{"status":"ok"}`, solange die Anwendung läuft. Trage die Adresse in einen Überwachungsdienst ein, der dich bei einem Ausfall benachrichtigt.
- `docker compose logs app` zeigt Meldungen der Anwendung, zum Beispiel zu fehlgeschlagenen E-Mails.
- Prüfe den freien Speicherplatz. Jede Sicherung ist etwa so groß wie die Datenbank. Die Bilder der Gruppen belegen etwa zweimal ihren Platz: einmal in der Anwendung und einmal in `files`. Ein Bild braucht meist weniger als 1 MB.

## Schlüssel wechseln

Mit `APP_SECRET` verschlüsselt die Anwendung die zweiten Faktoren und wartende E-Mails und erzeugt die Links in E-Mails. Wechsle den Wert, wenn er in falsche Hände geraten sein könnte.

1. Erstelle eine Sicherung.
2. Verschiebe in `.env` den bisherigen Wert von `APP_SECRET` nach `APP_SECRET_PREVIOUS`. Trage bei `APP_SECRET` einen neuen Wert aus `openssl rand -hex 32` ein.
3. Führe `docker compose up --detach --wait` aus. Beim Start stellt die Anwendung alle Daten auf den neuen Schlüssel um.
4. Entferne den Wert bei `APP_SECRET_PREVIOUS` und führe den Befehl noch einmal aus.
5. Aktualisiere deine aufbewahrte Kopie von `.env`. Behalte den alten Wert, solange es Sicherungen aus der Zeit davor gibt. Stellst du eine davon wieder her, trägst du ihn vorübergehend wieder bei `APP_SECRET_PREVIOUS` ein.

Das ändert sich für andere:

- Passwörter, zweite Faktoren, Sitzungen und Kalenderabonnements gelten weiter.
- Links aus bereits verschickten Dienstanfragen und Tauschangeboten funktionieren nicht mehr. Die Antwort ist weiterhin unter **Meine Dienste** möglich, und neue Erinnerungen enthalten einen gültigen Link.
- Auch die Links aus Anmeldungen ohne Konto werden ungültig. Betroffene wenden sich zum Zurückziehen an das Büro. Eine noch nicht bestätigte Anmeldung senden sie neu ab.

### Schlüssel verloren

Startet die Anwendung mit der Meldung „APP_SECRET passt nicht zu den gespeicherten Daten“ nicht, stimmt der Wert nicht mit dem bisherigen überein. Trage zuerst den Wert aus deiner aufbewahrten Kopie ein. Nur wenn er endgültig verloren ist, setzt du mit den folgenden Befehlen alle zweiten Faktoren zurück und brichst wartende E-Mails ab:

```sh
docker compose stop app
docker compose exec -T postgres psql -U gemeinde -d gemeinde <<'SQL'
BEGIN;
UPDATE "UserAccount" SET "totpSecret" = NULL, "totpPending" = NULL, "totpStep" = NULL;
UPDATE "RecoveryCode" SET "usedAt" = now() WHERE "usedAt" IS NULL;
UPDATE "Session" SET "revokedAt" = now() WHERE "revokedAt" IS NULL;
UPDATE "OutboundMail" SET "canceledAt" = now(), encrypted = ''
  WHERE "sentAt" IS NULL AND "canceledAt" IS NULL AND "failedAt" IS NULL;
COMMIT;
SQL
docker compose up --detach --wait
```

Danach melden sich alle neu an und richten den zweiten Faktor wieder ein. Bis dahin schützt nur das Passwort. Links aus bereits verschickten E-Mails funktionieren nicht mehr zuverlässig.

## Eigener Reverse Proxy

Läuft auf dem Server schon ein Webserver, der HTTPS übernimmt, kannst du ihn statt des Dienstes `proxy` verwenden. Er muss die Adresse des Besuchers in `X-Forwarded-For` selbst setzen, Uploads bis 20 MB annehmen und Antwortzeiten bis zu drei Minuten zulassen. Gib den Port der Anwendung in einer eigenen `compose.override.yaml` nur für den Server selbst frei:

```yaml
services:
  proxy:
    profiles: [unused]
  app:
    ports: ["127.0.0.1:3000:3000"]
```
