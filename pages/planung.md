# Kalender und Dienstplanung

## Termine ansehen und anlegen

Im **Kalender** wechselst du zwischen **Woche** und **Monat**. Mit **Liste** siehst du die Termine des gewählten Zeitraums untereinander. Über **Heute** springst du zum aktuellen Datum. Mit dem Eventgruppenfilter schränkst du die Anzeige auf eine Gruppe ein. Unter **Kalenderauswahl** kannst du bei **Alle Eventgruppen** mehrere farblich gekennzeichnete Eventgruppen gemeinsam anzeigen und **Einzeltermine** ein- oder ausblenden. Gibt es mehrere Standorte mit Eventgruppen, die du siehst, schränkst du Kalender und **Dienstplan** über **Standort** ein. Was zu keinem Standort gehört, bleibt sichtbar. Die Auswahl bleibt auf dem Gerät gespeichert. Auch die [Treffen deiner Gruppen](./verwaltung.md#treffen-einer-gruppe) erscheinen hier.

Wähle **Event anlegen** für eine Veranstaltung mit Eventgruppe, etwa einen Gottesdienst mit Dienstplanung. Wähle **Einzeltermin anlegen** für einen Termin ohne Eventgruppe. Trage Titel, Beginn, Ende und Ort ein und klicke auf **Speichern**. Die Uhrzeiten beziehen sich auf die Zeitzone Europe/Berlin. Beim Bearbeiten bleibt ein vorhandener Ort erhalten, auch wenn ihn die Verwaltung inzwischen archiviert hat. Du erkennst ihn am Zusatz **(Archiviert)**.

Zum Ändern öffnest du ein Event über seinen Titel und klickst auf **Bearbeiten**. Bei einem bearbeitbaren Einzeltermin öffnet der Titel direkt das Formular. In der Wochen- und Monatsansicht kannst du bearbeitbare Termine auch auf einen anderen Tag ziehen.

Für Events brauchst du das Recht **Events anlegen und bearbeiten** für die jeweilige Eventgruppe. Du kannst Orte am Standort dieser Gruppe auswählen. Gibt es dort noch keinen Ort, erscheint der Hinweis **Am Standort dieser Eventgruppe ist noch kein Ort angelegt.** Mit dem Recht **Veranstaltungsorte verwalten** führt dich der Link **Ort in der Verwaltung anlegen** direkt zu **Verwaltung → Orte und Räume**; der Standort der Eventgruppe ist dort schon vorausgewählt. Lege den Ort an und öffne danach **Event anlegen** erneut. Ohne dieses Recht bittest du die Verwaltung, den Ort anzulegen. Orte an anderen Standorten stehen für diese Eventgruppe nicht zur Auswahl. Änderst du den Ort, den Beginn oder das Ende eines Events, erhalten die betroffenen Personen mit aktiven Dienstanfragen oder Einsätzen eine E-Mail, sofern die Anwendung für sie eine E-Mail-Adresse hat. Über **Archivieren** auf der Eventseite blendest du das Event aus den Planungsansichten aus. Bestätige die Aktion im Dialog. Offene Anfragen und Zusagen werden aufgehoben. Vor Veranstaltungsbeginn informiert die Anwendung die betroffenen Personen per E-Mail, sofern ihre Adresse hinterlegt ist.

Für Einzeltermine brauchst du das Recht **Kalendertermine bearbeiten** am Standort des gewählten Orts. Verschiebst du einen Einzeltermin an einen anderen Standort, brauchst du das Recht an beiden Standorten.

## Eventgruppen verwalten

Eine Eventgruppe bündelt Termine wie „Morgengottesdienst“ an einem Standort. Öffne **Eventgruppen** im Hauptmenü und suche nach Gruppenname oder Standort. Auf der Gruppenseite findest du die Beschreibung und die für dich sichtbaren Termine der nächsten vier Wochen. Mit **Im Kalender ansehen** und **Dienstplan ansehen** öffnest du die jeweilige Ansicht mit dieser Gruppe als Filter. Die Links erscheinen entsprechend deinen Berechtigungen. Aus einem Event kommst du über den Gruppennamen zurück zur Gruppenseite.

Unter **Verwaltung → Eventgruppen** legst du **Name**, **Standort**, **Kalenderfarbe** und optional eine **Beschreibung** fest. Dafür brauchst du **Eventgruppen verwalten** am Standort. Sobald ein Event zu einer Eventgruppe gehört, ist ihr Standort festgelegt.

Unter **Verwaltung → Orte und Räume** pflegst du mit dem Recht **Veranstaltungsorte verwalten** die Orte deines Standorts. Gib mindestens einen **Raum** oder eine **Adresse** an. Sobald ein Ort in einem Termin verwendet wird, ist sein Standort festgelegt.

Unter **Gruppen** verwaltest du **Teams** für die Dienstbesetzung. [Benutzergruppen](./verwaltung.md#benutzergruppen) für die Rechtevergabe findest du unter **Verwaltung**.

## Dienst anlegen

1. Falls noch kein passendes Team existiert, wähle **Gruppen → Gruppe anlegen**, gib dem Team einen Namen, wähle einen Gruppentyp der Kategorie **Team** und klicke auf **Speichern**.
2. Öffne **Verwaltung → Dienstkategorien**. Falls die passende Kategorie fehlt, gib ihren Namen ein und klicke auf **Anlegen**.
3. Öffne **Verwaltung → Dienste**. Gib im Formular den **Namen** ein, wähle die **Dienstkategorie** und das **Zugehörige Team**. Klicke auf **Anlegen**.

Ein Hinweis unter **Dienste** zeigt dir, wenn eine Voraussetzung für das Formular fehlt. Du brauchst das globale Recht **Dienstkatalog verwalten**, mindestens eine nicht archivierte Dienstkategorie und ein unter **Gruppen** für dich sichtbares, nicht archiviertes Team. Beende gegebenenfalls eine laufende Personensimulation.

Falls der passende **Gruppentyp** beim Anlegen der Gruppe fehlt, öffne **Verwaltung → Gruppentypen und Rollen**. Gib einen Namen ein, setze **Kategorie** auf **Team**, ergänze eine **Rolle**, etwa „Mitglied“, und klicke auf **Anlegen**. Danach kannst du unter **Gruppen** eine Gruppe dieses Typs speichern.

## Dienste besetzen

Für die Planung braucht das Event eine Eventgruppe und einen Ort. Unter **Verwaltung** pflegst du **Standorte**, **Eventgruppen** sowie **Orte und Räume**. Füge unter **Gruppen** dem Team die Personen hinzu, die für den Dienst infrage kommen. Der Abschnitt **Dienstbedarf festlegen** erscheint, wenn du für das Event das Recht **Dienstbedarf und Besetzung verwalten** hast und dafür ein Dienst zur Auswahl steht.

1. Öffne das Event im **Kalender**.
2. Wähle unter **Dienstbedarf festlegen** den Dienst, gib die Anzahl der **Positionen** ein und speichere.
3. Wähle an einer offenen Position **Person anfragen**. Wähle im Dialog ein Teammitglied aus und bestätige mit **Person anfragen**. Der Zusatz **(zeitgleiche Einteilung)** weist auf eine weitere Anfrage oder Zusage hin, die du im Dienstplan sehen darfst. Du kannst die Person weiterhin auswählen. Die Anwendung plant den Versand der Anfrage per E-Mail ein.
4. Im **Dienstplan** siehst du die offenen Positionen und Zusagen der Eventgruppen, für die du den Dienstplan sehen oder Besetzungen verwalten darfst. Mit **Dienstkategorie filtern** blendest du die Spalten anderer Kategorien aus. Nach einer Absage wird die Position wieder offen. Über **Ersatz anfragen** kannst du eine weitere Person anfragen. Wähle im Dienstplan oder auf der Eventseite **Einteilung zurückziehen**, um eine Anfrage oder Zusage vor dem Beginn aufzuheben, und bestätige die Rückfrage mit **Zurückziehen**. Die Position wird wieder offen und der bisherige Rückmeldelink verliert seine Gültigkeit.

Beim Verringern des Dienstbedarfs werden offene Positionen entfernt. Wenn bereits zu viele Positionen angefragt oder besetzt sind, lässt sich der Bedarf so weit reduzieren, wie Positionen offen sind.

Eine Anfrage kannst du mit dem Link aus der E-Mail einmal beantworten, solange du am Tag des Events zum zuständigen Team gehörst. In **Meine Dienste** brauchst du zusätzlich das Recht **Auf eigene Dienstanfragen antworten**. Dort kannst du auch eine Zusage vor Veranstaltungsbeginn zurücknehmen. Eine unbeantwortete Anfrage läuft spätestens mit Beginn der Veranstaltung ab. Danach ist die Position wieder offen. Verschiebt sich der Veranstaltungsbeginn, passt die Dienstplanung die Antwortfrist laufender Anfragen an. Die Frist endet spätestens 90 Tage nach der ursprünglichen Anfrage. Bereits abgelaufene Anfragen bleiben geschlossen.

Öffne auf der Eventseite an einer Dienstposition **Verlauf**. Dort stehen Anfrage, Antwort und die Schritte eines Tauschs in zeitlicher Reihenfolge. Bei Anfragen und Antworten siehst du die jeweilige Person und den Zeitpunkt.

## Zusatzinfos und Einträge erfassen

Unter **Verwaltung → Veranstaltungstypen** legst du fest, welche **Zusatzinfos der Veranstaltung** einmal pro Event erfasst werden. Wenn du wiederholbare Datensätze brauchst, etwa eine Teilnehmendenliste, aktiviere **Eintragsliste verwenden**. Dann kannst du die Liste benennen und **Felder pro Eintrag** festlegen.

Mit **Vorbelegung** legst du fest, womit ein Feld startet, wenn jemand die Zusatzinfos zum ersten Mal ausfüllt oder einen neuen Eintrag anlegt. Der Wert lässt sich dort ändern oder leeren.

Bei neuen Typen ist die Eintragsliste zunächst ausgeschaltet. Schalte sie für bestehende Typen aus, um den Bereich in deren Veranstaltungen auszublenden. Beim Wiedereinschalten sind bereits erfasste Einträge wieder sichtbar. Einen zugeordneten Veranstaltungstyp kannst du wechseln, solange für das Event weder Zusatzinfos noch Einträge gespeichert sind.

Öffne das Event und wähle unter **Zusatzinfos** einen Veranstaltungstyp. Klicke auf **Typ übernehmen**. Anschließend kannst du **Zusatzinfos bearbeiten** und bei aktivierter Eintragsliste über **Eintrag hinzufügen** einen Datensatz erfassen. Für die Kalenderliste markierte Zusatzinfos erscheinen unter **Liste**, sofern du Zugriff auf die Eventdaten hast.

Pro Feldbereich kannst du bis zu 30 aktive Felder verwenden. Bereits gespeicherte Werte ausgeblendeter Felder können nur Personen mit Bearbeitungsrecht sehen. Beim Bearbeiten von Zusatzinfos oder eines Eintrags kannst du **Gespeicherten Wert für „…“ löschen** markieren und die Änderung speichern.

Wenn jemand den Veranstaltungstyp oder denselben Eintrag zwischenzeitlich ändert, fordert dich die Anwendung beim Speichern zum Neuladen auf. Prüfe danach den aktuellen Stand, bevor du deine Änderung erneut speicherst.

## Ablaufplan-Vorlagen pflegen

Öffne **Verwaltung → Veranstaltungstypen** und wähle den gewünschten Typ, etwa „Gottesdienst“. Unter **Ablaufplan-Vorlage** fügst du mit **Vorlagenpunkt hinzufügen** Punkte wie Begrüßung, Musik oder Predigt hinzu. Lege Dauer, Hinweise und bei Bedarf das **Zuständige Team** fest. Ändere die Reihenfolge mit **Nach oben** und **Nach unten** und bestätige mit **Typ speichern**. Dafür brauchst du **Gemeindeeinstellungen verwalten**.

Ordne der Veranstaltung unter **Zusatzinfos** den gewünschten Typ zu. Öffne den leeren Ablaufplan und wähle **Ablauf bearbeiten → Vorlage übernehmen**. Du kannst die übernommenen Punkte vor **Ablauf speichern** weiter bearbeiten. Für Vorlagen mit Teams brauchst du zusätzlich **Aufgaben im Ablauf zuweisen**. Die Teams müssen für den Standort der Veranstaltung verfügbar sein. Spätere Änderungen an der Vorlage gelten für die nächste Übernahme. Bereits gespeicherte Abläufe behalten ihre Punkte.

## Standardbausteine einzeln einfügen

Unter **Verwaltung → Veranstaltungstypen → Standardbausteine** kannst du wiederkehrende Punkte wie Begrüßung, Predigt, Musik oder Anspiel mit Dauer, Hinweisen und einem zuständigen Team hinterlegen. Wähle **Standardbaustein hinzufügen** und speichere den Typ. Die Auswahl der Bausteine ist unabhängig von der Ablaufplan-Vorlage.

Öffne bei einer Veranstaltung mit diesem Typ **Ablauf bearbeiten** und klicke auf **+ Standardbaustein einfügen**. Wähle den gewünschten Baustein aus. Er wird ans Ende des Entwurfs gesetzt, auch wenn bereits andere Punkte vorhanden sind. Du kannst denselben Baustein mehrfach einfügen, ihn frei verschieben und die Kopie vor dem Speichern anpassen. Für einen Baustein mit Team brauchst du **Aufgaben im Ablauf zuweisen**. Das Team muss für den Veranstaltungsstandort verfügbar sein.

## Ablaufplan erstellen

Öffne den Termin und wähle **Ablaufplan öffnen**. Über **Ablauf bearbeiten** kannst du den Plan entsprechend deiner Rechte ändern.

1. Wähle **Programmpunkt hinzufügen** und trage Titel, Dauer in Minuten und bei Bedarf Hinweise ein. Mit **Nach oben** und **Nach unten** änderst du die Reihenfolge. Die Startzeiten berechnen sich ab dem Terminbeginn. Über der Liste siehst du das Ende laut Ablauf im Vergleich zum Terminende.
2. Wähle unter **Verantwortung** einen Dienst oder direkt ein Team. Wenn du einen Dienst auswählst, übernimmt der Ablaufpunkt automatisch dessen zugehöriges Team. Das Team kann die Besetzung intern abstimmen. Die Verantwortung im Ablauf kannst du bereits festlegen, bevor du im Dienstplan Positionen anlegst.
3. Über **Aufgabe hinzufügen** kannst du einzelne Aufgaben für den Ablaufpunkt festhalten. Die Verantwortung dafür liegt beim Team des Ablaufpunkts. Wenn du eine Aufgabe persönlich zuweisen willst, wähle unter **Person (optional)** eine sichtbare Person aus der Kartei. Sie findet die Aufgabe mit Zeit und Ort unter **Meine Dienste**.
4. Über **Lied auswählen** suchst du in der Lieddatenbank. Für diesen Einsatz kannst du **Arrangement** und **Tonart** eintragen. Im gespeicherten Plan öffnet **Liedtext ansehen** den hinterlegten Liedtext.
5. Klicke auf **Ablauf speichern**. Über **Drucken** kannst du den gespeicherten Plan ausgeben. Wenn in der Zwischenzeit jemand anderes gespeichert hat, zeigt dir die Anwendung einen Konflikt. Mit **Plan neu laden** holst du den aktuellen Stand.

Nach dem Speichern zeigt der Ablaufplan den aktuellen Stand. Wenn dir nur Rechte zur Aufgaben- oder Liedzuordnung erteilt wurden, kannst du die entsprechenden Felder im Ablauf bearbeiten.

Die Rechte **Ablaufplan sehen**, **Ablaufplan bearbeiten**, **Aufgaben im Ablauf zuweisen** und **Lieder im Ablauf zuordnen** lassen sich für eine Eventgruppe vergeben. Mit der globalen Berechtigung **Gemeindeeinstellungen verwalten** stehen alle vier Aktionen zur Verfügung. Für die Auswahl einer Person brauchst du zusätzlich Sicht auf ihren Datensatz.

Wenn du für ein Lied ein **Arrangement** auswählst, übernimmt der gespeicherte Ablauf dessen Versfolge für SongBeamer. Über **SongBeamer-Datei herunterladen** erhältst du den Ablauf. Am ausgewählten Lied findest du **Arrangement als .sng herunterladen**. Die benötigten Dateien und ihre Ablage im SongBeamer-Liedordner sind in der [Lieddatenbank](./lieder.md#lieder-und-songbeamer-im-ablaufplan) beschrieben.

Bevorstehende persönliche Aufgaben findest du unter **Meine Dienste** im Abschnitt **Aufgaben im Ablaufplan**. Wenn du Zugriff auf den zugehörigen Ablaufplan hast, öffnest du ihn dort über den Veranstaltungstitel. Beim Zusammenführen zweier Personen übernimmt die beibehaltene Person auch die zugewiesenen Ablaufaufgaben.

Wie du Termine für alle sichtbar machst, steht unter [Termin veröffentlichen](./oeffentlichkeit.md#termin-veroffentlichen).

## Serientermine anlegen und bearbeiten

Wähle im **Kalender** **Event anlegen** und aktiviere **Wiederholen**. Stelle die **Häufigkeit**, das **Intervall** und bei Bedarf abweichende Wochentage ein. Bei der monatlichen Wiederholung kannst du zum Beispiel den ersten und dritten oder den letzten Sonntag wählen. Lege unter **Serienende** das Ende nach einer Anzahl, einem Datum oder ohne Enddatum fest. Termine werden zwölf Monate im Voraus eingetragen. Die Uhrzeit gilt in **Europe/Berlin** und bleibt bei jedem Wechsel der Sommerzeit auf der gewählten Ortszeit. Liegt eine Uhrzeit in der übersprungenen Stunde im Frühjahr, verschiebt sich der Termin um eine Stunde. Bei der doppelten Stunde im Herbst gilt die spätere Uhrzeit.

Kalender und Liste kennzeichnen die Termine der Serie. Beim Bearbeiten oder Ziehen auf einen anderen Tag wählst du **Nur dieser Termin**, **Dieser und folgende** oder **Alle Termine**. Bei **Dieser und folgende** und **Alle Termine** zeigt das Formular die vorhandene **Wiederholungsregel**. Du kannst Häufigkeit, Intervall, Wochentage, monatliche Ordnungszahlen und das Ende nach Anzahl oder Datum ändern. Vorschau und Bestätigung verwenden dieselbe Regel. Bei **Alle Termine** dient der ursprüngliche Serienbeginn als Bezugspunkt. **Dieser und folgende** teilt die Serie ab dem gewählten Termin. Frühere Termine gehören weiter zur bisherigen Serie. Eine neue Anzahl zählt ab dem gewählten Termin.

Nach einer Teilung bezieht sich **Alle Termine** auf die Teilserie des ausgewählten Termins. Wenn du Termine mit **Alle Termine** oder **Dieser und folgende** verlegst und die Wiederholungsregel beibehältst, verschiebt sich auch die Grenze, an der der bearbeitete Teil endet. Bearbeitest du die Wiederholungsregel, gilt das bisherige Datum der Teilungsgrenze weiterhin als Obergrenze.

Mit **Nur dieser Termin** passt du Datum, Uhrzeit oder Ort des einzelnen Termins an. Die Wiederholungsregel gilt weiterhin. Die Angaben zum Einzeltermin bleiben bei späteren Serienänderungen erhalten. Der einzeln geänderte Termin zählt weiterhin zur gewählten Terminanzahl. Auch ein einzeln entfernter Termin bleibt entfernt, wenn du die Serie verlegst. Hat die verlegte Serie in einem Monat keinen passenden Tag, etwa keinen fünften Sonntag, bleibt ein einzeln geänderter Termin als eigener Termin ohne Serie bestehen. Wenn bei einer Verlegung ein anderer Serientermin auf denselben Tag fällt, erscheinen beide im Kalender.

Du kannst bei bestehenden Serienterminen den bereits eingetragenen Ort mit dem Zusatz **(Archiviert)** beibehalten, etwa wenn du den Titel oder die Uhrzeit änderst. Für neu hinzugefügte Termine oder einen Ortswechsel wählst du einen aktiven Ort am selben Standort. Sobald der Serienort archiviert ist, werden keine weiteren Termine automatisch eingetragen.

Wenn du nach einer Verlegung nur den Titel änderst, werden ausstehende E-Mails zur Verlegung weiterhin verschickt. Ändert jemand parallel denselben Termin, lade den Termin neu und prüfe die Änderungen vor dem Speichern.

Termine, die durch eine geänderte Serie entfallen, werden archiviert. Dabei werden aktive Dienste und Buchungen aufgehoben. Bei einem bevorstehenden Termin erhalten Eingeteilte, Personen mit Ablaufaufgaben und Buchende jeweils eine Absage per E-Mail. Wer für mehrere Dienste eingeteilt war, findet sie in derselben Nachricht. Zum Anlegen und Ändern brauchst du **Kalendertermine bearbeiten** für die Eventgruppe.

## Eventvorlagen verwenden

Öffne **Eventgruppen** und wähle die gewünschte Gruppe. Unter **Eventvorlagen** legst du mit **Eventvorlage anlegen** Name, **Veranstaltungstyp**, **Dauer in Minuten** und **Ort** fest. Unter **Dienstbedarf** wählst du je Dienst die Zahl der Positionen. Unter **Ressourcenbedarf** markierst du die benötigten Ressourcen. Für dieses Formular brauchst du **Eventgruppen verwalten** am Standort. Dienste und Ressourcen müssen am Standort zur Verfügung stehen. Den Veranstaltungstyp und seine Ablaufvorlage verwaltest du unter **Verwaltung → Veranstaltungstypen**.

Wähle die **Eventvorlage** beim Anlegen einer Serie im Bereich **Wiederholungsregel**. Die Auswahl übernimmt Name, Ort und Dauer in den Dialog. Jedes erzeugte Event erhält den Veranstaltungstyp und eigene offene Dienstpositionen. Über **Ablaufplan öffnen → Ablauf bearbeiten → Vorlage übernehmen** übernimmst du den Standardablauf aus dem Veranstaltungstyp. Die verknüpften Räume und Ressourcen erscheinen unter **Ressourcenbuchungen**. Änderungen der Eventvorlage gelten für danach erzeugte Events. Die schon vorhandenen Positionen bleiben erhalten.

## Termin verlegen und Betroffene informieren

Ändere Beginn, Ende oder Ort über **Bearbeiten**. Mit **Speichern** öffnet sich die Vorschau **Folgen der Terminänderung**. Sie zeigt betroffene Einteilungen, Ablaufaufgaben und Ressourcenbuchungen. Die Anwendung markiert Buchungskonflikte, Abwesenheiten und zeitgleiche Einteilungen. Namen erscheinen gemäß deinen Leserechten für Personen. Beim Bestätigen prüft die Anwendung den aktuellen Stand. Bei einer zwischenzeitlichen Änderung lade den Termin neu und prüfe die Vorschau erneut.

Mit **Änderung bestätigen** wird der Termin gespeichert. Betroffene Eingeteilte, Personen mit Ablaufaufgaben und Buchende erhalten je eine E-Mail. Zusagen gelten standardmäßig weiter. Wähle **Zusagen erneut bestätigen lassen**, um neue Antwortlinks zu verschicken. Die Position bleibt besetzt und zeigt **Bestätigung ausstehend**. Bei einer Absage wird sie wieder offen. Die Erinnerungen richten sich nach den Gemeindeeinstellungen.

Mit **Kalenderdatei herunterladen** speicherst du einen einzelnen Termin als `.ics`. Für ein Abonnement der ganzen Eventgruppe öffne die Eventgruppe und wähle unter **Kalenderabonnements** **Abonnement erstellen**. Beide Aktionen brauchen **Kalender sehen** für die Eventgruppe.
