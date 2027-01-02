# Grace Cadence vorstellen

Die statische Seite liegt vollständig in `site/`. Öffne `site/index.html` lokal oder starte `python3 -m http.server 8080 --directory site`. Das Plus im Beispieldienstplan simuliert eine Zusage, ohne eine Nachricht zu verschicken. Die [Funktionsübersicht](pages/funktionen.md) führt über sechs Themen und eine Suche zu den Aufnahmen in `tour.html`. Die Navigation entsteht aus den Überschriften und Artikeln dieser Datei. Für eine neue Ansicht fügt ihr einen Artikel mit stabiler ID, Menüname in `data-name` und beschreibendem Bildlink zur gleichnamigen WebP-Datei ein. Die Ansichten stammen aus der Anwendung mit fiktiven Daten. Das Teammotiv ist KI-generiert. Atkinson Hyperlegible Next und Mono liegen mit ihren Schriftlizenzen im selben Ordner.

Mit Node.js 22 und pnpm installierst du die Testwerkzeuge über `pnpm install --frozen-lockfile` und `pnpm exec playwright install chromium`. Prüfe die Dateien mit `pnpm check` und die Tour mit `pnpm test:e2e`. Für ein vorhandenes Chromium kannst du `CHROMIUM_PATH` setzen.

Jeder Push auf `website` startet die Veröffentlichung über [StaticHub](https://swarnat.github.io/statichub2/ci/#github-actions). Nur der Inhalt von `site/` wird übergeben. Die GitHub-Umgebung `website` stellt dem Deploy-Schritt `STATICHUB_TOKEN` bereit. Das Token bestimmt die Zieldomain.

## Beispiel für eine Freizeit

Über **Freizeiten** auf der [Startseite](site/index.html#freizeiten) gelangt ihr zum Beispiel einer Familienfreizeit. Klickt auf die Abbildung für die Gastansicht oder auf **Von der Ausschreibung zur Warteliste**, um den Ablauf im Büro zu sehen. In der Funktionsübersicht wechselt ihr mit den Pfeilen zwischen den Ansichten. Ein Klick auf eine Aufnahme öffnet die Großansicht.

Die [Änderungen an der Website](pages/changelog.md) und die [Neuerungen der Anwendung](https://github.com/swarnat/gracecadence/blob/master/pages/changelog.md) sind getrennt dokumentiert.
