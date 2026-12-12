# Lieddatenbank

Unter **Lieddatenbank** findest du die SongBeamer-Dateien deiner Gemeinde. Suche nach **Titel, Autor, Melodie oder Liedtext**. Unter **Liedtext ansehen** findest du die Liedabschnitte und die Arrangements. Auf breiten Bildschirmen stehen sie nebeneinander und lassen sich getrennt scrollen. Auf schmalen Bildschirmen scrollst du im Dialog vom Liedtext weiter zu den Arrangements. **Schließen** bleibt unten sichtbar.

Für die Lieddatenbank brauchst du global eines der Rechte **Lieddatenbank sehen**, **Lieder bearbeiten** oder **Gemeindeeinstellungen verwalten**. In der Personensimulation gelten die Leserechte der simulierten Person.

## SongBeamer-Dateien importieren

1. Wähle unter **SongBeamer-Dateien (.sng)** eine oder mehrere Dateien aus. Eine Datei darf bis zu 1 MiB groß sein. Für den Import brauchst du **Lieder bearbeiten** oder **Gemeindeeinstellungen verwalten**.
2. Wähle **Importieren**. Dateien mit identischem Inhalt werden nur einmal gespeichert.
3. Über **.sng herunterladen** erhältst du die ursprüngliche Datei einschließlich Akkorden, Zusatzangaben und Folientrennern. Du kannst sie direkt in SongBeamer öffnen.

Im Liedtext werden Marker wie `Vers 1`, `Vers1a`, `Vers1b`, `Verse2`, `Pre-Chorus` oder benutzerdefinierte Marker (`$$M=`) als Abschnittsnamen angezeigt. Bei Markern mit Nummer bleibt die Schreibweise aus der Datei erhalten, mit oder ohne Leerzeichen vor der Nummer. Ein Abschnitt endet am nächsten Folientrenner `---` oder am Dateiende. Folien ohne Marker erscheinen als nummerierte, unbenannte Abschnitte. Wenn du solche Folien einzeln in eine Versfolge aufnehmen möchtest, gib ihnen in SongBeamer eindeutige Marker wie `Unbekannt 1` und `Unbekannt 2`.

## Links und Schlagworte

Oben unter **Liedtext ansehen** findest du die Links eines Lieds als Schaltflächen **YouTube ↗**, **Spotify ↗** und **SongSelect ↗**. Sie öffnen sich in einem neuen Tab. Darunter stehen die Schlagworte. Enthält die SongBeamer-Datei eine CCLI-Liednummer (`#CCLI=`), wird sie als **CCLI-Liednummer** angezeigt. Der SongSelect-Link entsteht dann automatisch als `https://songselect.ccli.com/songs/<Liednummer>/`.

1. Wähle **Links und Schlagworte bearbeiten**. Dafür brauchst du **Lieder bearbeiten** oder **Gemeindeeinstellungen verwalten**. In der Personensimulation ist die Schaltfläche ausgeblendet.
2. Trage unter **YouTube-Link**, **Spotify-Link** und **SongSelect-Link** die Adressen ein. Erlaubt sind nur `https`-Links zu YouTube (`youtube.com`, `youtu.be`), Spotify (`open.spotify.com`) und SongSelect (`songselect.ccli.com`). Ein leeres Feld entfernt den Link. Lässt du **SongSelect-Link** leer, gilt wieder der automatisch erzeugte Link aus der CCLI-Liednummer.
3. Wähle unter **Schlagworte** vorhandene Schlagworte aus der Liste aus. Für ein neues Schlagwort tippst du es ein und drückst **Enter**. Die Liste zeigt dabei „Enter legt … als neues Schlagwort an“. Mit **×** am Schlagwort entfernst du es wieder. Groß- und Kleinschreibung sowie doppelte Leerzeichen spielen keine Rolle: „lobpreis“ wird dem vorhandenen Schlagwort „Lobpreis“ zugeordnet. Ein Lied kann bis zu 30 Schlagworte mit je höchstens 50 Zeichen haben.
4. Wähle **Speichern**. Neue Schlagworte werden erst beim Speichern angelegt. Mit **Abbrechen** verwirfst du die Änderungen.

In der Liederliste stehen die Schlagworte unter jedem Lied. Über das Auswahlfeld **Schlagwort** zeigst du nur Lieder mit diesem Schlagwort an, auch zusammen mit einem Suchbegriff. **Alle Schlagworte** hebt den Filter auf. Das Auswahlfeld bietet nur Schlagworte an, die mindestens einem Lied zugeordnet sind.

## Arrangements und Versfolgen bearbeiten

1. Öffne **Liedtext ansehen** und wähle unter **Arrangements** die Aktion **Arrangement anlegen**. Gib den **Namen des Arrangements** und die **Standardtonart** an. Unter **SongBeamer-Variante (.sng)** kannst du den Dateinamen einer Fassung im Liedordner von SongBeamer angeben. Für Änderungen brauchst du global **Lieder bearbeiten**.
2. Wähle im Auswahlfeld unter **Versfolge** einen eindeutigen Versmarker und klicke **+ Hinzufügen**. Du kannst denselben Abschnitt mehrmals hinzufügen. Mit **↑** und **↓** neben einem Eintrag verschiebst du ihn, mit **×** entfernst du ihn. Lange Versfolgen lassen sich innerhalb der Liste scrollen.
3. Wähle **Speichern**. Jedes Arrangement speichert seine eigene Versfolge. Über **Bearbeiten** kannst du sie ändern. Über **Noten-PDF hochladen** kannst du einer gespeicherten Fassung Noten hinzufügen. Das PDF muss unverschlüsselt sein und darf keine aktiven Inhalte oder eingebetteten Dateien enthalten. Exportiere es andernfalls als statisches PDF.

Die **Originalreihenfolge** zeigt die Folge aus der importierten Datei, auch für früher importierte Lieder. Sie ist beim Anlegen eines Arrangements vorausgefüllt. Als **Nicht zugeordnet** markierte Einträge bleiben im Original sichtbar. Im Editor steht bei solchen Einträgen **Nicht eindeutig zugeordnet**. Das passiert auch, wenn der Name eines Abschnitts und die Schreibweise mit `$$M=` eines anderen Abschnitts gleich sind. Bei der Zuordnung bleiben Groß- und Kleinschreibung sowie Leerzeichen am Rand unberücksichtigt. Entferne mehrdeutige Einträge oder ersetze sie vor dem Speichern über das Auswahlfeld durch eindeutige Namen. Ein benutzerdefinierter Marker mit Komma bleibt im Liedtext sichtbar. Für die Versfolge dient das Komma als Trennzeichen. Eine Folge kann bis zu 500 Einträge enthalten.

**Originalreihenfolge übernehmen** kopiert die importierte Folge erneut in den Entwurf. Wenn du **Versfolge leeren** wählst und speicherst, bleibt die Folge leer. **Arrangement als .sng herunterladen** erzeugt aus der Originaldatei eine eigene Lieddatei für die Fassung. Sie enthält eine gespeicherte Versfolge oder bei leerer Folge die Folien in ihrer Dateireihenfolge. Die Originaldatei und andere Arrangements behalten ihren Inhalt.

## Lieder und SongBeamer im Ablaufplan

Für die Liedsuche und Arrangementauswahl im Ablaufplan brauchst du **Lieder im Ablauf zuordnen** für die jeweilige Eventgruppe. Mit Zugriff auf den Ablaufplan kannst du die verknüpften Liedtexte und Arrangement-Dateien öffnen. Archivierte Fassungen bleiben in bestehenden Ablaufplänen verfügbar.

Über **SongBeamer-Datei herunterladen** erhältst du die `.col`-Datei des gespeicherten Ablaufs. Sie verweist auf die Lieddateien in der Reihenfolge des Plans und übernimmt die Versfolge des ausgewählten Arrangements. Lege die referenzierte Originaldatei oder die angegebene **SongBeamer-Variante (.sng)** in SongBeamers Liedordner ab. Die Variante braucht die gleichen Marker, damit SongBeamer die gespeicherte Folge anwenden kann. Verwende für die Dateiverweise einfache Dateinamen mit der Endung `.sng`.

Wenn du eine Versfolge ausdrücklich leer gespeichert hast, verweist der Ablauf auf die erzeugte Arrangement-Datei. Lade sie am Lied über **Arrangement als .sng herunterladen** herunter und lege sie mit dem vorgeschlagenen Dateinamen in SongBeamers Liedordner ab. Bestehende Arrangements ohne gespeicherte Versfolge behalten für den Ablauf ihren bisherigen Dateiverweis. Öffne die `.col`-Datei in SongBeamer über **Datei → Ablaufplan öffnen**.
