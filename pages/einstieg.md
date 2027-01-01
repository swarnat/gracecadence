# Konto und eigene Dienste

## Lokale Testumgebung öffnen

Wenn du die Gemeindeplanung lokal ausprobieren möchtest, richte zuerst die `.env`-Datei nach der Anleitung in `README.md` ein. Du brauchst Make, Node.js ab 22.12, pnpm 10 und Docker mit Docker Compose. Starte im Projektordner `make start`. Öffne anschließend `http://localhost:5173` im Browser und melde dich mit der E-Mail-Adresse und dem Passwort des eingerichteten Bürokontos an. E-Mails aus der Testumgebung findest du in Mailpit unter `http://localhost:18025`.

## Konto aktivieren und anmelden

1. Öffne den Einladungslink aus der E-Mail deiner Gemeinde. Er ist sieben Tage lang gültig.
2. Vergib ein Passwort mit der im Formular angezeigten Mindestlänge und klicke auf **Einladung annehmen**.
3. Melde dich mit deiner E-Mail-Adresse und dem neuen Passwort an.

Für neue Passwörter sind mindestens acht Zeichen erforderlich. Deine Gemeinde kann eine höhere Mindestlänge vorgeben.

Wenn du dein Passwort vergessen hast, wähle auf der Anmeldeseite **Passwort vergessen?**. Gib deine E-Mail-Adresse ein und klicke auf **Link anfordern**. Über den Link in der E-Mail kannst du ein neues Passwort vergeben. Die Mindestlänge steht auch in diesem Formular und wird für deine Gemeinde eingestellt. Der Link ist eine Stunde lang gültig. Sobald du dein Passwort geändert hast, enden deine bisherigen Anmeldesitzungen. Wenn du die Zwei-Faktor-Anmeldung aktiviert hast, brauchst du sie auch bei der nächsten Anmeldung. Ein Passwort-Reset widerruft außerdem deine Kalenderabonnements. Lege sie danach unter **Meine Dienste → Kalenderabonnements** neu an. Forderst du innerhalb einer Stunde mehr als fünf Links für dieselbe Adresse an, verschickt die Anwendung keine weiteren E-Mails. Verwende dann den zuletzt erhaltenen Link.

Erscheint bei einer vorübergehenden Verbindungsstörung **Sitzung oder Bereichseinstellungen konnten gerade nicht geladen werden. Bitte versuche es erneut.**, bleibt dein angefordertes Ziel einschließlich Suchparametern erhalten. Bis Sitzung und verfügbare Bereiche geprüft sind, werden keine geschützten Seiten oder Menüpunkte angezeigt. Wähle **Erneut versuchen**, um beide Voraussetzungen erneut zu laden. Währenddessen erscheint **Sitzung und Bereichseinstellungen werden geladen …**. Bei Erfolg öffnet sich dein ursprüngliches Ziel; nur tatsächlich abgeschaltete Bereiche führen zum Kalender. Ist die Sitzung abgelaufen, führt dich die Anwendung zur Anmeldung zurück und merkt sich dein Ziel.

Erscheint bei der Anmeldung **Zu viele Versuche. Bitte warte einen Moment.**, warte bis zu 15 Minuten, bevor du es erneut versuchst. Auch erfolgreiche Anmeldungen zählen für dieses Limit.

Eine Anmeldung gilt höchstens 14 Tage. Benutzt du die Anwendung drei Tage lang nicht, endet sie schon vorher und du meldest dich neu an. Eine Seite, die nur offen steht, zählt nicht als Nutzung. Melde dich auf gemeinsam genutzten Geräten trotzdem immer mit **Abmelden** ab.

## Zwei-Faktor-Anmeldung einrichten

Mit der Zwei-Faktor-Anmeldung reicht dein Passwort allein nicht mehr zum Anmelden. Du brauchst zusätzlich einen Code aus einer Authenticator-App.

Hast du das Recht **Rollen und Rechte verwalten** auf Stufe 5, ist der zweite Faktor Pflicht. Bis du ihn eingerichtet hast, siehst du nur **Mein Konto**. Danach öffnen sich alle Bereiche. Für alle anderen Konten ist er freiwillig, aber empfohlen.

1. Öffne **Mein Konto** (unten in der Navigation über deinen Namen), gib dein aktuelles Passwort ein und wähle **Zweiten Faktor einrichten**.
2. Füge den Einrichtungsschlüssel in deiner Authenticator-App hinzu oder verwende **In Authenticator öffnen**.
3. Gib innerhalb von zehn Minuten in derselben Sitzung den sechsstelligen Code ein und klicke auf **Aktivieren**.
4. Bewahre die angezeigten Wiederherstellungscodes sicher auf. Du kannst jeden Code einmal für die Anmeldung verwenden. Durch die Aktivierung enden deine anderen Anmeldesitzungen.

Nach zwölf Anmeldeversuchen mit richtigem Passwort innerhalb von 15 Minuten sperrt die Anwendung weitere Versuche für dein Konto bis zum Ende dieses Zeitraums. Während der Sperre erscheint auch mit einem gültigen Code **Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und gegebenenfalls den zweiten Faktor.** Wenn du es mehrfach versucht hast, warte bis zu 15 Minuten und melde dich erneut an.

Zum Ausschalten öffnest du **Mein Konto**, gibst dein aktuelles Passwort und einen Authenticator- oder Wiederherstellungscode ein und wählst **Deaktivieren**. Dadurch enden deine anderen Anmeldesitzungen und die übrigen Wiederherstellungscodes verfallen. Verwaltest du Rollen und Rechte, richtest du den zweiten Faktor danach gleich neu ein, zum Beispiel auf einem neuen Gerät.

Scanne bei der Einrichtung den **QR-Code** mit deiner Authenticator-App oder übertrage den Einrichtungsschlüssel. Beim Bestätigen akzeptiert der Bestätigungscode auch eine Schreibweise mit Leerzeichen. Mit **Abbrechen** schließt du die Einrichtung. Nach dem Aktivieren kannst du die einmalig angezeigten Wiederherstellungscodes über **Codes herunterladen** sichern. Verlässt du **Mein Konto**, solange die Codes angezeigt werden, fragt die Anwendung nach: Mit **Abbrechen** bleibst du auf der Seite, mit **Seite verlassen** gehst du weiter. Die Codes lassen sich danach nicht erneut anzeigen.

## Benachrichtigungen und Newsletter einstellen

Unter **Mein Konto** legst du fest, was dich erreicht:

- **Benachrichtigungen:** Du bestimmst, wann E-Mails zu neuen Beiträgen und zu deinen Aufgaben kommen, und schaltest auf Wunsch Hinweise auf dem Handy oder Rechner ein. Mehr dazu unter [Benachrichtigungen](./benachrichtigungen.md).
- **Meine Newsletter:** Hier abonnierst du die Newsletter deiner Gemeinde oder bestellst sie ab. Der Abschnitt fehlt, solange es keinen gibt. Mehr dazu unter [Newsletter](./newsletter.md).

## In Auswahlfeldern suchen

Felder für Personen, Gruppen, Events, Ressourcen und Rechte haben eine Suche. Klicke in das Feld und tippe einen Teil des Namens. Groß- und Kleinschreibung, Akzente und Umlautpunkte spielen keine Rolle: „muller“ findet auch „Müller“. Mehrere Wörter dürfen in beliebiger Reihenfolge stehen. Mit den Pfeiltasten und der Eingabetaste wählst du ohne Maus aus.

## Eingaben in Dialogen

Klickst du neben einen Dialog oder drückst **Esc**, nachdem du etwas eingegeben hast, fragt die Anwendung **Eingaben verwerfen?**. Mit **Weiter bearbeiten** bleibt alles stehen, mit **Verwerfen** schließt sich der Dialog. **Abbrechen** im Dialog schließt ihn ohne Rückfrage.

## Auf Dienstanfragen antworten

Unter **Meine Dienste** siehst du deine bevorstehenden Einsätze mit Zeit, Ort und Status. Mit dem Recht **Auf eigene Dienstanfragen antworten** wählst du bei einer offenen Anfrage **Zusagen** oder **Absagen**. Vor einer Absage fragt die Anwendung nach, weil du danach nicht mehr selbst zusagen kannst. Im Menü zeigt eine Zahl neben **Meine Dienste**, wie viele Anfragen offen sind. Wenn du einen zugesagten Einsatz abgeben musst, kannst du ihn dort absagen, solange die Aktion angezeigt wird. Die Ansicht aktualisiert deine Einsätze automatisch, wenn sich während deiner Anmeldung etwas ändert. Schlägt die automatische Aktualisierung fehl, erscheint ein Hinweis, dass die Übersicht eventuell nicht aktuell ist. Er verschwindet nach der nächsten erfolgreichen Aktualisierung. Bei mehr als fünf gleichzeitig geöffneten Fenstern mit **Meine Dienste** aktualisieren sich weitere Fenster nur noch etwa alle 15 Sekunden.

Du kannst auch den einmaligen Antwortlink in der Anfrage-E-Mail öffnen und ohne Anmeldung direkt auf die Anfrage antworten.

## Abwesenheiten und Dienstpräferenzen

Wähle unter **Meine Dienste → Abwesenheiten** **Abwesenheit eintragen**. Gib **Von** und **Bis einschließlich** sowie optional einen **Grund** ein. Über **Bearbeiten** und **Abwesenheit löschen** änderst du deine Einträge. Wer **Abwesenheiten pflegen** für deinen Standort oder dein Team hat, kann den Zeitraum auch in deinem Personenprofil pflegen. Den Grund siehst du selbst sowie Personen mit der Lesestufe **Leiterdetails** im passenden Geltungsbereich.

Unter **Dienstpräferenzen** wählst du für einen Dienst in deinem Team **Bevorzugt**, **Ungern** oder **Keine Präferenz**. Optional gibst du **Max. Einsätze pro Monat** an. In der Personenauswahl für Dienstanfragen stehen verfügbare und bevorzugte Personen zuerst. Abwesenheit und erreichte Monatsgrenze erscheinen als Hinweise. Die Anzeige für die letzten acht Wochen zählt Zusagen. Sowohl diese Zahl als auch der Hinweis zur Monatsgrenze berücksichtigen nur Events, für die die planende Person Dienste lesen oder verwalten darf.

## Einen Dienst tauschen

Für einen eigenen zugesagten Einsatz wählst du unter **Meine Dienste** **Tausch anbieten**. Mit **Ersatzperson** wählst du ein verfügbares Teammitglied oder **Ganzes Team**. Dafür brauchst du **Diensttausch verwalten** für die Eventgruppe. Bis zur Entscheidung bleibst du eingeteilt und siehst **Tausch ausstehend**. Die angefragte Person kann über den E-Mail-Link oder unter **Meine Dienste** **Tausch annehmen** oder nach einer Rückfrage **Tausch ablehnen**. Nach Annahme wird die Einteilung übertragen. Beide Personen erhalten eine Bestätigung per E-Mail.

Ist unter **Verwaltung → Eventgruppen** **Tausch braucht Freigabe der Leitung** aktiv, erscheint am Event **Tausche zur Freigabe**. Wer dort **Dienstbedarf und Besetzung verwalten** darf, wählt **Tausch freigeben** oder **Tausch ablehnen**. Bei Ablehnung oder Ablauf bleibt die ursprüngliche Einteilung bestehen.

Wird ein Event mit **Erneute Bestätigung anfordern** verlegt, gilt dies auch für Dienste mit **Tausch ausstehend**: Der offene Tausch wird aufgehoben und seine bisherigen Antwortlinks werden ungültig. Die ursprüngliche Person bleibt für den Platz angefragt und erhält einen neuen Bestätigungslink samt neuer Antwortfrist. Bis zu ihrer Antwort steht der Dienst auf **Erneute Bestätigung ausstehend**, nicht auf zugesagt. Die frühere Zusage bleibt in der Historie erhalten; erst eine neue Zusage bestätigt den geänderten Termin. Bei Absage oder Ablauf der neuen Anfrage wird der Platz frei.

## Kalender abonnieren

Unter **Meine Dienste → Kalenderabonnements** enthält ein persönliches Abonnement deine Dienste, deine Ablaufaufgaben und die [Treffen deiner Gruppen](./verwaltung.md#treffen-einer-gruppe). Auch vorhandene Abonnements enthalten die Treffen. Nach einem Austritt verschwinden sie wieder. Klicke **Abonnement erstellen** und kopiere den **Abonnement-Link** in die Abonnement-Funktion deiner Kalender-App. Der Link wird beim Erstellen angezeigt. Über **Widerrufen** deaktivierst du ihn. Ein Passwort-Reset oder der Entzug deines Zugangs widerruft alle Abonnements automatisch. Behandle den Link wie einen privaten Zugang. Terminänderungen werden übernommen, sobald deine Kalender-App den Feed erneut abruft.

## Welche Bereiche sind verfügbar?

Die Gemeinde kann **Dokumente**, **Ressourcen**, **Lieder** und den **Ablaufplan** für alle Konten abschalten. Die Betriebsverantwortlichen ändern die Serverkonfiguration und starten die Anwendung neu. Lade danach die Seite neu. Deine persönlichen Rechte gelten weiterhin. Auch mit Verwaltungsrechten kannst du einen abgeschalteten Bereich über ein Lesezeichen nicht öffnen. Du gelangst zum Kalender.

Ohne **Lieder** entfällt auch der Ablaufplan. Aufgaben aus dem Ablaufplan fehlen dann unter **Meine Dienste** und im persönlichen Kalenderabo. Ohne **Dokumente** funktionieren öffentliche Dateilinks vorübergehend nicht. Ohne **Ressourcen** entstehen keine neuen Buchungen. Um einen Termin mit einer aktiven Buchung zu verschieben, lass die Ressourcenverwaltung vorher wieder einschalten. Eine Absage storniert weiterhin zugehörige Buchungen.

Beim Wiedereinschalten sind gespeicherte Daten wieder verfügbar. Für zwischenzeitlich erstellte Termine werden keine Buchungen nachgetragen.
