# Personen, Gruppen und Rechte

## Personen erfassen und einladen

Unter **Personen** suchst du nach Namen oder freigegebenen Kontaktdaten. Passe die sichtbaren **Spalten** und Filter an und verwende **Ansicht speichern**, wenn du dieselbe Auswahl erneut brauchst. Gespeicherte Ansichten gehören zu deinem Konto. Speichere eine Ansicht unter demselben Namen, um ihre Spalten und Filter zu aktualisieren.

- Über **Person anlegen** erfasst du einen Datensatz. Seine Detailansicht erreichst du über den Namen. Unter **Kontoeinladung** siehst du, ob schon eine Einladung verschickt wurde. Für eine Person mit hinterlegter E-Mail-Adresse kannst du dort die erste Einladung senden. Vor dem Zustellen prüft die Anwendung, ob der Link noch gültig ist und zur aktuellen E-Mail-Adresse passt.
- Über **CSV importieren** kannst du mehrere Datensätze übernehmen. Ordne die Spalten zu, prüfe die Vorschau auf Fehler und mögliche Dubletten und wähle die zu importierenden Zeilen aus. Beim Import werden die ausgewählten Zeilen gemeinsam übernommen. Schlägt eine Zeile fehl, kannst du die Auswahl oder die Datei korrigieren und den Import erneut starten.
- Über **CSV exportieren** lädst du die Personenliste mit den aktuellen Filtern als UTF-8-Datei mit Semikolon-Trennzeichen herunter. Beim erneuten Import entfernt die Anwendung den für Tabellenprogramme gesetzten Schutz vor einer internationalen Telefonnummer. Öffne **Dubletten zusammenführen** bei der Person, die du behalten möchtest. Wähle die zweite Person und die Felder aus, die du übernehmen möchtest. Mitgliedschaften, Dienste und Ablaufaufgaben werden dem verbleibenden Datensatz zugeordnet. Wenn sich Zeiten derselben Gruppenmitgliedschaft überschneiden, gelten im gemeinsamen Zeitraum die Einträge der Person, die du behältst. Eine aktive Mitgliedschaft hat dabei Vorrang vor einem Austrittseintrag. Freie Zeiträume werden aus der anderen Mitgliedschaft ergänzt. Scheitert die Zusammenführung, bleiben beide Datensätze mit ihren bisherigen Zuordnungen bestehen. Wenn beide Personen ein Konto haben oder für denselben kommenden Dienst eingeteilt sind, kläre zuerst die Kontozuordnung oder Besetzung. Hat nur eine Person ein Konto, übernimm deren E-Mail-Adresse. Sonst lässt sich das Passwort erst wieder zurücksetzen, wenn der [Zugang neu eingerichtet](#zugang-neu-einrichten) ist. Offene Einladungen der verbleibenden Person werden dabei ungültig.

Über **Bearbeiten** änderst du die Felder, für die du Schreibrechte hast. Bei einem Standortwechsel brauchst du die Berechtigung am bisherigen und am neuen Standort. Nach einer Änderung der E-Mail-Adresse kannst du unter **Kontoeinladung** eine neue Einladung versenden, solange noch kein Konto besteht.

### Zugang neu einrichten

Hat die Person schon ein Konto, gilt eine geänderte E-Mail-Adresse nicht sofort für die Anmeldung. Unter **Kontoeinladung** steht dann, dass das Konto noch die frühere Adresse verwendet. An diese Adresse verschickt die Anwendung keine Links zum Zurücksetzen des Passworts mehr. Die Person kann sich mit der früheren Adresse und ihrem Passwort weiter anmelden, bis der Zugang neu eingerichtet ist.

1. Prüfe, ob die neue E-Mail-Adresse wirklich der Person gehört.
2. Wähle **Zugang neu einrichten** und bestätige die Rückfrage. Dafür brauchst du das Recht **Rollen und Rechte verwalten**.
3. Die Person öffnet den Link aus der E-Mail und legt ein neues Passwort fest.

Danach gilt die neue Adresse. Alle Anmeldungen, Kalenderabonnements und der zweite Faktor werden zurückgesetzt. Den gleichen Weg nutzt du, wenn jemand den zweiten Faktor und die Wiederherstellungscodes verloren hat. Gib das Recht **Rollen und Rechte verwalten** deshalb mindestens zwei Personen. Sonst kann bei einem Verlust nur der Betrieb des Servers helfen.

Änderst du deine eigene E-Mail-Adresse, richte den Zugang gleich danach neu ein, solange du angemeldet bist. Verlierst du sonst dein Passwort, kann dir nur eine andere Person mit dem Recht **Rollen und Rechte verwalten** helfen. Deshalb sollten mindestens zwei Personen dieses Recht haben.

Wenn du eine Person archivierst und die Rückfrage mit **Archivieren** bestätigst, werden ihre laufenden Anmeldungen beendet und künftige Dienstpositionen wieder freigegeben. Nach dem Reaktivieren kann sich die Person erneut anmelden.

### Person endgültig löschen

Verlangt jemand die Löschung seiner Daten oder brauchst du sie nicht mehr, löschst du die Person endgültig. Archivieren allein reicht dafür nicht. Du brauchst die globalen Rechte **Personen archivieren und reaktivieren** und **Personen endgültig löschen**. Wer Mitglied einer Benutzergruppe ist, lässt sich nur mit **Rollen und Rechte verwalten** archivieren und löschen.

1. Archiviere die Person. Dadurch enden ihre Anmeldungen am System, und kommende Dienste und Plätze in Angeboten werden wieder frei.
2. Wähle im Profil **Endgültig löschen** und bestätige die Rückfrage. Archivierte Personen findest du unter **Personen** mit **Archiv anzeigen**.

Gelöscht werden das Konto, Mitgliedschaften, Beziehungen, Dienste, Abwesenheiten, Anmeldungen samt Antworten und alle Dubletten, die mit der Person zusammengeführt wurden. Auch die früheren Werte im **Audit-Log** werden entfernt. Dort bleibt sichtbar, dass es einen Datensatz gab und wann er gelöscht wurde. Im Audit-Log und im Versandverzeichnis der E-Mails kann noch die zufällige Kennung der Person stehen, aber kein Name und keine Kontaktdaten. Das lässt sich nicht rückgängig machen.

Beachte dabei:

- Kinder und andere Personen, die gemeinsam mit der Person angemeldet wurden, bleiben angemeldet. Als anmeldend gilt dann eine von ihnen, möglichst jemand, der noch teilnimmt.
- [Beiträge](./kommunikation.md), die die Person geschrieben hat, bleiben der Gruppe ohne ihren Namen erhalten.
- Einen Namen, der in Freitexten steht, etwa in Notizen, Beiträgen, Dokumenten oder Terminen, findet die Anwendung nicht. Lösche ihn dort von Hand.
- In Datensicherungen des Servers und in schon verschickten E-Mails oder exportierten Dateien bleiben die Daten, bis diese gelöscht werden.

Eine einzelne Anmeldung löschst du auf der [Seite des Angebots](./angebote.md#anmeldung-endgultig-loschen).

### Datenauskunft erstellen

Fragt jemand, welche Daten die Gemeinde über ihn gespeichert hat, erstellst du eine Datenauskunft. Du brauchst das globale Recht **Datenauskunft zu Personen erstellen**. Bei Mitgliedern einer Benutzergruppe ist zusätzlich **Rollen und Rechte verwalten** nötig.

1. Stelle sicher, dass die Anfrage wirklich von der Person kommt.
2. Öffne ihr Profil und wähle **Datenauskunft** und dann **Auskunft erstellen**.
3. Prüfe die Angaben. Notizen, Antworten und der Zweck einer Buchung können auch etwas über andere Personen verraten. Mache solche Stellen vor der Weitergabe unkenntlich.
4. Mit **Drucken** druckst du die Auskunft oder speicherst sie als PDF. **Als Datei speichern (JSON)** erzeugt eine Datei, die andere Programme einlesen können.

Die Auskunft enthält Stammdaten samt **Vertraulicher Büronotiz**, Beziehungen, Konto, Mitgliedschaften, Dienste, Abwesenheiten, Anmeldungen mit Antworten, Buchungen und frühere Änderungen an den Stammdaten. Daten zusammengeführter Dubletten gehören dazu. Passwörter und Codes stehen nicht darin, nur ob ein zweiter Faktor eingerichtet ist. Bei der protokollierten Aktivität nennt sie Zahl und Zeitraum der Einträge.

Nicht enthalten sind:

- Namen in Freitexten anderer Datensätze, etwa in Dokumenten, Terminen oder Notizen zu anderen Personen,
- verschickte E-Mails, Datensicherungen und Protokolle des Servers,
- Anmeldungen ohne Konto, die noch nicht über den Link in der E-Mail bestätigt sind,
- Daten aus lokalen Erweiterungen.

Suche dort bei Bedarf von Hand. Im **Verlauf** der Person und im **Audit-Log** steht jede Auskunft als `DISCLOSE` mit Zeitpunkt und der Person, die sie erstellt hat. Bewahre ausgedruckte und gespeicherte Auskünfte geschützt auf und lösche sie, wenn du sie nicht mehr brauchst.

### Familie und Verlauf

Unter **Familie und Beziehungen** kannst du über **Beziehung hinzufügen** eine Beziehung eintragen. Du brauchst Bearbeitungsrechte für beide Personen.

Unter **Verlauf → Anzeigen** siehst du die Änderungen an den Personendaten, für die du Leserechte hast. Das **Audit-Log** unter **Verwaltung** zeigt die letzten 200 Einträge und erfordert sowohl Zugriff auf das Audit-Log als auch die globale Lesestufe 5 für Personen.

Neben Änderungen stehen dort auch Zugriffe auf Personendaten:

- `DISCLOSE`: Jemand hat eine [Datenauskunft](#datenauskunft-erstellen) erstellt.
- `EXPORT`: Jemand hat Personen oder die Anmeldungen eines Angebots als CSV gespeichert. Der Eintrag nennt Zahl und Felder der Datensätze, aber keine Inhalte. Er steht nur im **Audit-Log**, nicht im Verlauf der einzelnen Personen.
- `SIMULATE`: Jemand hat die Anwendung mit den Rechten dieser Person angesehen.

## Gruppen und Mitgliedschaften pflegen

### Gruppentyp, Gruppe und Rolle

- **Gruppentyp:** Die Art einer Gruppe, zum Beispiel „Team“ oder „Freizeit“. Er legt die Kategorie und die möglichen Rollen fest. Mitglieder, Termine und Plätze gehören nicht zum Gruppentyp.
- **Gruppe:** Ein konkretes Team oder Angebot mit eigenen Mitgliedern, zum Beispiel „Kinderfreizeit 2027“. Jede Gruppe hat genau einen Gruppentyp.
- **Rolle:** Die Aufgabe eines Mitglieds in der Gruppe, zum Beispiel „Teilnehmer“ oder „Mitarbeit“. Zur Auswahl stehen die Rollen des Gruppentyps.

Die **Kategorie** des Gruppentyps bestimmt, wofür die Anwendung seine Gruppen verwendet:

| Kategorie           | Verwendung                                                                  |
| ------------------- | --------------------------------------------------------------------------- |
| **Team**            | Stellt die Mitglieder für Dienstanfragen.                                   |
| **Benutzergruppe**  | Erhält Berechtigungen für ihre Mitglieder.                                  |
| **Angebot**         | Erscheint unter [Angebote](./angebote.md) und kann eine Anmeldung bekommen. |
| **Sonstige Gruppe** | Verwaltet Mitglieder und Treffen, zum Beispiel für einen Hauskreis.         |

Gruppen der Kategorie **Benutzergruppe** stehen unter **Verwaltung → Benutzergruppen**, alle anderen unter **Gruppen**.

Gruppentypen verwaltest du unter **Verwaltung → Gruppentypen und Rollen**. Lege einen neuen an, wenn eine Art von Gruppe andere Rollen braucht oder in der Gruppenliste eine eigene Bezeichnung haben soll. Für jede einzelne Veranstaltung oder jedes Jahr legst du dagegen eine neue Gruppe an. Solange Gruppen einen Typ verwenden, lässt sich seine Kategorie nicht ändern.

### Gruppen und Mitglieder

Lege unter **Gruppen** eine Gruppe an und wähle ihren Gruppentyp. Angebote legst du einfacher direkt unter [Angebote](./angebote.md) an. Über **Gruppentyp** schränkst du die Auswahl der Gruppen auf eine Art ein.

Öffne die Gruppe und wähle **Mitglied hinzufügen**. Wähle die Person, die Rolle und den Beginn der Mitgliedschaft. Mit **Stichtag** prüfst du, wer an einem bestimmten Tag zur Gruppe gehört. Über **Austritt erfassen** beendest du eine Mitgliedschaft ab dem angegebenen Datum. Wenn du einen früheren Zeitraum ergänzt, reicht er höchstens bis zum Beginn einer bereits erfassten späteren Änderung. Das Enddatum muss nach dem Beginn liegen. Nach einem befristeten Abschnitt gilt eine zuvor länger laufende Rolle und Mitgliedschaft weiter. Beim Hinzufügen müssen dir die Person und die über diese Gruppe zugänglichen Personendaten bereits freigegeben sein. Die Mitgliedschaftshistorie zeigt archivierte Personen nur mit dem Recht zum Archivieren von Personen.

### Benutzergruppen

Benutzergruppen legen fest, wer welche Rechte in der Anwendung hat, zum Beispiel „Administration“ oder „Gemeindebüro“. Du verwaltest sie unter **Verwaltung → Benutzergruppen**. Den Bereich siehst du nur mit dem globalen Recht **Rollen und Rechte verwalten**.

1. Wähle **Benutzergruppe anlegen**, gib einen Namen ein und klicke auf **Speichern**.
2. Trage über **Mitglied hinzufügen** die Personen ein. Das funktioniert wie bei den anderen Gruppen.
3. Gib der Benutzergruppe unter **Rollen und Rechte** ihre [Rechte](#rechte-vergeben-und-prufen).

Die Mitglieder erhalten die Rechte, solange ihre Mitgliedschaft und die Gruppe aktiv sind. Eine bereits durch delegierte Personenverwaltung verschickte Kontoeinladung kann dabei ungültig werden. Anschließend kann die Rechteverwaltung eine neue Einladung versenden. Wenn bereits ein Konto aus einer delegierten Einladung oder einem delegierten Dubletten-Zusammenführen besteht, prüft die Rechteverwaltung die E-Mail-Adresse und verschickt im Personenprofil eine neue Kontoeinladung. Vor dem Versand fragt die Anwendung im Dialog **Zugang neu einrichten** nach. Nach der Annahme der Einladung kann die Benutzergruppen-Mitgliedschaft angelegt werden. Mit der neuen Einladung werden bisherige Anmeldungen und die bisherige Zwei-Faktor-Einrichtung bei Annahme zurückgesetzt.

### Treffen einer Gruppe

Unter **Treffen** stehen auf der Seite einer Gruppe ihre Termine, zum Beispiel die Abende eines Hauskreises oder die Proben eines Teams. Alle aktiven Mitglieder der Gruppe sehen sie. Andere brauchen dafür das Recht **Gruppentreffen einsehen**, zum Planen das Recht **Gruppentreffen pflegen** für die Gruppe, ihren Standort oder global. Über **Vergangene** siehst du frühere Treffen. Benutzergruppen haben keine Treffen.

1. Wähle **Treffen anlegen**.
2. Prüfe den **Titel**. Vorgeschlagen ist der Name der Gruppe.
3. Trage **Beginn**, **Ende** und bei Bedarf den **Ort** ein. Der Ort ist ein freier Text, damit auch private Adressen möglich sind. Alle, die die Treffen der Gruppe sehen, sehen auch den Ort.
4. Wähle bei Bedarf unter **Räume und Ressourcen** aus, was gebucht werden soll. Mehr dazu unter [Räume und Ressourcen buchen](#raume-und-ressourcen-buchen).
5. Setze **Wiederholen** für regelmäßige Treffen, zum Beispiel jeden Mittwoch um 18 Uhr, und lege die Wiederholungsregel fest. Ohne Auswahl gilt der Wochentag des Beginns.
6. Wähle **Speichern**.

Eine Serie plant Treffen für ein Jahr im Voraus und wird täglich ergänzt. Treffen in der Vergangenheit legt sie nicht an.

- **Ein Treffen ändern:** Wähle beim Treffen **Bearbeiten**. Bei einer Serie gilt die Änderung nur für dieses Treffen, solange **Nur dieses Treffen** ausgewählt ist. Es trägt danach den Hinweis **Einzeln geändert**.
- **Die Serie ändern:** Wähle unter **Umfang der Änderung** **Alle kommenden Treffen der Serie**. Einzeln geänderte und entfernte Treffen bleiben, wie sie sind.
- **Ein Treffen ausfallen lassen:** Über das Papierkorbsymbol oder **Entfernen** im geöffneten Treffen entfernst du ein einzelnes Treffen, zum Beispiel in den Ferien. Die Serie legt es nicht wieder an.
- **Die Serie beenden:** Öffne ein kommendes Treffen und wähle **Serie beenden**. Alle kommenden Treffen der Serie verschwinden, vergangene bleiben erhalten.

Die Gruppe wird über Änderungen nicht benachrichtigt.

Im [Kalender](./planung.md) siehst du die Treffen deiner Gruppen neben den anderen Terminen, auch ohne weitere Rechte. Unter **Kalenderauswahl** blendest du **Treffen meiner Gruppen** aus oder mit einem Recht für Gruppentreffen **Treffen anderer Gruppen** ein. Ist eine Eventgruppe als Filter gewählt, erscheinen keine Treffen. Wer Treffen pflegen darf, öffnet, verschiebt und entfernt sie auch dort. Über **Treffen anlegen** planst du neue und wählst dabei die **Gruppe**. Das geht auch ohne das Recht, Gruppen und Mitglieder zu sehen. Dein persönliches [Kalenderabonnement](./einstieg.md#kalender-abonnieren) enthält die Treffen der Gruppen, in denen du aktives Mitglied bist.

Gehört ein einzelnes Treffen zu einer Veranstaltung, wählst du es unter **Gehört zu Event** aus. Zur Auswahl stehen die für dich sichtbaren Events des Tages. Beginn und Ende werden dabei vom Event übernommen. So planst du zum Beispiel zwei Kindergruppen während desselben Gottesdienstes, jede mit eigenem Treffen. Verschiebt sich das Event später, passt du die Treffen selbst an.

Für beendete und archivierte Gruppen sowie für Benutzergruppen planst du keine Treffen.

### Räume und Ressourcen buchen

Ein Treffen bucht Räume, Fahrzeuge und Technik gleich mit. Die Auswahl **Räume und Ressourcen** zeigt alles, wofür du das Recht **Ressourcen buchen** hast. Wählst du einen Raum und ist der **Ort** noch leer, wird der Name des Raums als Ort eingetragen.

- **Bestätigt:** Die Ressource ist **Direkt buchbar** und in der Zeit des Treffens frei.
- **Angefragt:** Die Ressource ist schon belegt oder braucht eine Zustimmung. Über die Anfrage wird unter [Ressourcen](./ressourcen.md#buchen-und-freigeben) entschieden.
- **Abgelehnt:** Die Anfrage wurde abgelehnt. Wähle eine andere Ressource oder eine andere Zeit.

Unter der Ressource siehst du schon vor dem Speichern, wann sie **Belegt** ist. Bei einer Serie wird jedes Treffen einzeln geprüft und gebucht, auch die später ergänzten.

Verschiebst du ein Treffen oder die Serie, ziehen die Buchungen mit. Braucht die Ressource eine Zustimmung oder ist sie zur neuen Zeit belegt, entsteht eine neue Anfrage. Entfernst du ein Treffen, beendest du die Serie oder archivierst du die Gruppe, werden die Buchungen der kommenden Treffen storniert.

Wer Treffen pflegt, aber keine Ressourcen buchen darf, kann Treffen mit ihren Buchungen verschieben und Ressourcen abwählen, aber keine hinzufügen. Alle, die das Treffen sehen, sehen auch seine Ressourcen. Gehört das Treffen zu einem Event, ist dessen Raum schon über das Event gebucht. Wähle hier nur, was zusätzlich gebraucht wird.

## Rechte vergeben und prüfen

Unter **Rollen und Rechte → Rechtefreigaben** wählst du **Recht vergeben**. Gib die empfangende [Benutzergruppe](#benutzergruppen) an und wähle ein **Einzelrecht** oder ein **Rollenbündel**. Je nach Recht gilt die Freigabe global oder für eine bestimmte Gruppe, Eventgruppe oder einen Standort.

Mit dem globalen Recht **Rollen und Rechte verwalten** auf Stufe 5 bist du Administrator. Damit erhältst du automatisch alle Anwendungsrechte global auf Stufe 5, einschließlich der Rechte für neue Funktionen. Das gilt auch für bestehende Administratorkonten. Über **Zugriff erklären** kannst du prüfen, aus welcher Benutzergruppe die Freigabe stammt.

Beim Bearbeiten einer Rechtefreigabe wird die bisherige Freigabe beendet und eine neue angelegt. Archivierst du ein Rollenbündel und bestätigst die Rückfrage mit **Archivieren**, werden die zugehörigen Freigaben beendet. Wenn du das Bündel später reaktivierst, kannst du es erneut vergeben.

Unter **Zugriff erklären** kannst du prüfen, ob eine Person eine bestimmte Berechtigung hat. Mit **Person simulieren** kannst du die Oberfläche mit den Rechten dieser Person schreibgeschützt ansehen. Simulieren kannst du nur Personen, deren Rechte du selbst mindestens in derselben Stufe und für denselben oder einen globalen Geltungsbereich hast. Hat die Person weitergehende Rechte, lehnt die Anwendung die Simulation ab. Jede Simulation steht im **Verlauf** der Person und im **Audit-Log**, höchstens einmal je Stunde. CSV-Exporte sind während einer Simulation gesperrt.

Die Simulation zeigt, was die Rechte der Person erlauben, aber nicht ihre eigenen Daten. **Meine Dienste** bleibt deshalb leer, und unter **Anmeldungen** stehen Angebote ohne die Anmeldungen der Person. Auch Treffen, Ablaufpläne und Buchungen, die die Person nur sieht, weil sie selbst beteiligt ist, fehlen.

Benutzergruppen und deren Mitgliedschaften sind der Rechteverwaltung vorbehalten. Mindestens ein aktives Konto muss die globale Rechteverwaltung behalten. Standortbezogene Rechte eines archivierten Standorts sind inaktiv. Beim Reaktivieren eines Rollenbündels legst du die benötigten Freigaben neu an.

### Mitgelieferte Rollenbündel

Diese Rollenbündel sind nach der Installation vorhanden. Du kannst sie unter **Rollen und Rechte** anpassen.

| Rollenbündel          | Gedacht für                                                                                                                                                                                                                                                                                                                                                                                                                   | Vergeben für                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| **Büro**              | Personen, Gruppen, Treffen, [Beiträge](./kommunikation.md), Kalender, Dienste, Ressourcen, [Angebote](./angebote.md) mit allen Anmeldungen und [Abkündigungen](./abkuendigungen.md) verwalten, dazu [Newsletter](./newsletter.md), [Wiki](./wiki.md), [Begleitung](./begleitung.md) und [Routinen](./routinen.md), außerdem [Auswertungen](./auswertungen.md) sehen und [öffentliche Inhalte](./oeffentlichkeit.md) freigeben | global                                  |
| **Leitung**           | Events und Treffen planen, [Beiträge](./kommunikation.md) veröffentlichen, das [Wiki](./wiki.md) bearbeiten, Menschen [begleiten](./begleitung.md), Dienste einteilen und tauschen, Ressourcen buchen, [Auswertungen](./auswertungen.md) sehen, Mitgliedschaften und Abwesenheiten pflegen                                                                                                                                    | global oder einen Standort              |
| **Gruppenleitung**    | eine einzelne Gruppe oder Freizeit leiten: Mitglieder und ihre Kontaktdaten sehen, Mitgliedschaften und Abwesenheiten pflegen, Treffen planen, [Beiträge](./kommunikation.md) veröffentlichen, das [Wiki](./wiki.md) der Gruppe bearbeiten, Mitglieder [begleiten](./begleitung.md), Anmeldungen sehen und E-Mails senden                                                                                                     | eine Gruppe, einen Standort oder global |
| **Mitglied**          | Kalender, Gruppen und Ressourcen sehen, auf Dienstanfragen antworten, Dienste tauschen und Anmeldungen abgeben                                                                                                                                                                                                                                                                                                                | global oder einen Standort              |
| **Ressourcenmanager** | Ressourcen verwalten, buchen und Buchungen freigeben                                                                                                                                                                                                                                                                                                                                                                          | global oder einen Standort              |

Ein Rollenbündel lässt sich nur dort vergeben, wo alle seine Rechte gelten. Deshalb gibt es für einzelne Gruppen das Bündel **Gruppenleitung**.

So gibst du dem Team einer Freizeit Einblick in deren Anmeldungen:

1. Lege eine [Benutzergruppe](#benutzergruppen) an, zum Beispiel „Leitung Kinderfreizeit“, und trage das Team ein.
2. Wähle unter **Rollen und Rechte → Rechtefreigaben** **Recht vergeben** und diese Benutzergruppe.
3. Wähle das Rollenbündel **Gruppenleitung** und als Geltungsbereich die Gruppe der Freizeit.

Das Team sieht dann nur die Anmeldungen dieser Freizeit. Antworten ab der Stufe **Leiterdetails**, zum Beispiel Allergien, bleiben verborgen. Braucht das Team sie, vergib zusätzlich das Einzelrecht **Anmeldungen sehen** mit Stufe 4 für dieselbe Gruppe. Freigeben, Ablehnen und Vorziehen erlaubt erst **Anmeldungen und Warteliste bearbeiten**.

Fehlt nach einem Update ein Rollenbündel, ergänzt es der Betrieb des Servers, wie unter [Aktualisieren](./betrieb.md#aktualisieren) beschrieben. Vorhandene Bündel ändern sich dabei nicht. Neue Rechte trägst du dort selbst nach. Seit den Auswertungen und öffentlichen Seiten sind das **Auswertungen sehen** für **Büro** und **Leitung** und **Öffentliche Inhalte freigeben** für **Büro**.

## E-Mails verschicken

Für Neuigkeiten an die Mitglieder einer Gruppe eignen sich auch [Beiträge](./kommunikation.md).

Du brauchst das Recht **E-Mails senden** und erreichst nur Personen, die du sehen darfst.

1. Öffne **Nachrichten** und wähle unter **Versand** den Eintrag **E-Mail**.
2. Grenze die Empfänger nach Gruppe, **Rolle**, **Gespeicherte Ansicht** oder Name ein und markiere sie. Alle Filter gelten zusammen.
3. Wähle bei Bedarf eine Vorlage und schreibe Betreff und Nachricht.
4. Prüfe mit **Vorschau anzeigen**, was eine bestimmte Person bekommt.
5. Übergib die Nachricht mit **E-Mail einplanen** zum Versand.

Verfügbare Platzhalter sind `{{Vorname}}`, `{{Nachname}}`, `{{Email}}`, `{{Telefon}}`, `{{Anschrift}}` und `{{Geburtsdatum}}`. Fehlt eine Angabe oder darfst du sie nicht sehen, bleibt der Platzhalter leer. Die Vorschau nennt diese Platzhalter. Die Anwendung prüft die Empfänger beim Einplanen noch einmal.

Alle Gruppenleitungen erreichst du zum Beispiel so: Wähle unter **Personen** die Rolle **Leitung**, speichere die Ansicht und wähle sie unter **Nachrichten** aus. Die Ansicht enthält immer den aktuellen Stand, aber nur Personen, die du sehen darfst.

Unter **Mailvorlagen** pflegst du mit der entsprechenden Berechtigung wiederkehrende Texte. Eine Nachricht geht an höchstens 500 Personen, und pro Konto sind je Stunde bis zu 1.000 Empfänger möglich.

### Serienbriefe

Für Personen ohne E-Mail-Adresse wählst du unter **Versand** den Eintrag **Brief als PDF**. Personen ohne Anschrift sind gekennzeichnet. Ihr Brief entsteht ohne Anschrift.

Nach **Briefe erstellen** dauert es einen Moment, bis unter **Gesendet** der Link **Briefe herunterladen** erscheint. Die PDF-Datei enthält für jede Person einen Brief, der auf einer neuen Seite beginnt. Nur du kannst sie herunterladen. Nach sieben Tagen wird sie gelöscht. Wird vorher jemand daraus endgültig gelöscht, entsteht die Datei ohne diesen Brief neu.

### Gesendete Nachrichten

Unter **Gesendet** stehen deine eigenen E-Mails und Briefe. Bei E-Mails siehst du, wie viele zugestellt sind, noch warten oder fehlgeschlagen sind. **Empfänger und Text** zeigt die Einzelheiten. Nach einem Jahr werden die Einträge gelöscht.

Im Personenprofil erscheint bei einer endgültig fehlgeschlagenen Einladung **Versand fehlgeschlagen**. Prüfe die Adresse und sende die Einladung erneut.

## Gemeindeeinstellungen und Stammdaten

**Verwaltung** ist in Bereiche gegliedert. Links wählst du **Allgemein**, **Standorte**, **Orte und Räume**, **Eventgruppen**, **Dienstkategorien**, **Dienste**, **Gruppentypen und Rollen**, **Personenstatus**, **Audit-Log** oder **Veranstaltungstypen**; auf dem Handy stehen die Bereiche als Reihe über dem Inhalt. Du siehst nur die Bereiche, für die du ein Recht hast. Neben einem Bereich steht die Zahl seiner aktiven Einträge. Jeder Bereich hat eine eigene Adresse, zum Beispiel `/verwaltung/orte`. Du kannst sie als Lesezeichen speichern oder weitergeben.

Ein Warnsymbol (Dreieck mit Ausrufezeichen) neben einem Bereich zeigt, dass dort etwas fehlt oder geprüft werden sollte. Öffnest du den Bereich, erklärt ein Hinweis oben, was fehlt, und verlinkt bei Bedarf den Bereich, in dem du es nachholst. Ein Hinweis erscheint zum Beispiel, wenn

- es noch keinen aktiven Standort, keinen Ort, keine Eventgruppe, keine Dienstkategorie oder keinen Dienst gibt,
- für den Standort einer Eventgruppe noch kein Ort angelegt ist – die Eventgruppe zeigt dann **Kein Ort am Standort**,
- zum Anlegen von Diensten ein Team oder ein Gruppentyp der Kategorie **Team** fehlt,
- in den letzten 24 Stunden E-Mails endgültig nicht zugestellt werden konnten.

Sobald der fehlende Eintrag angelegt ist, verschwinden Symbol und Hinweis.

Unter **Verwaltung → Allgemein** änderst du den Gemeindenamen, die Zeit bis zur Erinnerung an eine Dienstanfrage, die [Löschfrist für Antworten aus Anmeldungen](./angebote.md#antworten-automatisch-loschen) und die [Links zu Impressum und Datenschutz](./oeffentlichkeit.md#impressum-und-datenschutz-verlinken). Unter **Standorte** und **Personenstatus** kannst du Einträge anlegen, umbenennen, archivieren und reaktivieren. Archivierte Einträge verschwinden aus Auswahllisten. Ein Standort lässt sich archivieren, sobald seine aktiven Eventgruppen archiviert sind.

Unter **Allgemein** siehst du die Zahl der E-Mails mit endgültigem Versandfehler in den letzten 24 Stunden.

## Zusätzliche Regeln für den Gemeindenamen

Wenn der Betrieb die Erweiterung `parish-note` aktiviert hat, muss der Gemeindename mindestens drei Zeichen lang sein. Eine von der Verwaltung reservierte Bezeichnung ist ebenfalls gesperrt. Wähle bei einer Ablehnung einen anderen Namen oder kläre die Reservierung mit der Verwaltung. Deine bisherigen Einstellungen bleiben bei einer Ablehnung erhalten.
