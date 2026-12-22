# Grace Cadence vorstellen

Die statische Seite liegt vollständig in `site/`. Öffne `site/index.html` lokal oder starte `python3 -m http.server 8080 --directory site`. Das Plus im Beispieldienstplan simuliert eine Zusage, ohne eine Nachricht zu verschicken. Die Funktionsübersicht verlinkt auf die vergrößerbaren Screenshots in `tour.html`. Die zwölf Ansichten stammen aus der Anwendung mit fiktiven Daten. Das Teammotiv ist KI-generiert. Atkinson Hyperlegible Next und Mono liegen mit ihren Schriftlizenzen im selben Ordner.

Mit Node.js 22 und pnpm installierst du die Testwerkzeuge über `pnpm install --frozen-lockfile` und `pnpm exec playwright install chromium`. Prüfe die Dateien mit `pnpm check` und die Tour mit `pnpm test:e2e`. Für ein vorhandenes Chromium kannst du `CHROMIUM_PATH` setzen.

Jeder Push auf `website` startet die Veröffentlichung über [StaticHub](https://swarnat.github.io/statichub2/ci/#github-actions). Nur der Inhalt von `site/` wird übergeben. Die GitHub-Umgebung `website` stellt dem Deploy-Schritt `STATICHUB_TOKEN` bereit. Das Token bestimmt die Zieldomain.
