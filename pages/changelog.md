# Changelog

Hier stehen die Änderungen an der Gemeindeplanung. Unter **Unreleased** sammeln sich alle Änderungen, die noch zu keiner veröffentlichten Version gehören.

## Unreleased

### Features

- **Angebote:** Für Freizeiten, Kurse und ähnliche Gruppen legst du Zeitraum, Anmeldefrist, Plätze, Warteliste und Altersgrenzen fest. Die Anmeldung selbst folgt in einem späteren Schritt. Mehr dazu unter [Angebote](./angebote.md).
- **Abkündigungen:** Bilder lassen sich mit Löschdatum hochladen und als Video für Beamer oder Bildschirm herunterladen. Mehr dazu unter [Abkündigungen](./abkuendigungen.md).
- **Lieder:** Lieder haben Links zu YouTube, Spotify und SongSelect sowie Schlagworte, nach denen du die Liederliste filterst. Mehr dazu unter [Lieddatenbank](./lieder.md#links-und-schlagworte).
- **Verwaltung:** Die Verwaltung ist in Bereiche mit eigenen Adressen gegliedert. Ein Warnsymbol zeigt, wo noch Angaben fehlen.
- **Bereiche abschalten:** Dokumente, Abkündigungen, Ressourcen, Lieder und der Ablaufplan lassen sich in der Serverkonfiguration für die ganze Gemeinde abschalten.
- **Erweiterungen:** Der Betrieb kann geprüfte lokale Erweiterungen einbinden.

### Fehler

- Fehlt am Standort einer Eventgruppe noch ein Ort, erklärt das Formular für Events den Grund und verlinkt die passende Stelle in der Verwaltung.
- Während der Sperre nach zu vielen Anmeldeversuchen mit zweitem Faktor erscheint die gewöhnliche Meldung für eine fehlgeschlagene Anmeldung.
- Die Weboberfläche wird auch dann ausgeliefert, wenn die Anwendung in einem Verzeichnis liegt, dessen Pfad einen Ordner mit führendem Punkt enthält.

### Andere Themen

- Das Archivieren von Personen und Rollenbündeln sowie das Veröffentlichen und Zurückziehen von Dokumenten verlangen eine Bestätigung.
- Die Menüpunkte sind in die Gruppen **Planen**, **Gemeinde** und **Administration** geordnet.

### Dependencies

- Für das Abkündigungsvideo muss **ffmpeg** mit `libx264` auf dem API-Server installiert sein.
- Die Schriftart Inter (`@fontsource-variable/inter`) wird mit der Weboberfläche ausgeliefert.
