# Routinen

Eine Routine nimmt dir wiederkehrende Handgriffe ab: Wird jemand in eine Gruppe aufgenommen, bekommt die Person eine Begrüßungsmail, und die Leitung bekommt die Aufgabe, sie anzurufen.

## Routine anlegen

Du brauchst das Recht **Routinen konfigurieren** für die Gruppe. Für Routinen zum Status einer Person brauchst du es global. Das Rollenbündel **Büro** enthält es. In bestehenden Installationen trägst du es unter **Rollen und Rechte** im Bündel nach.

1. Öffne **Verwaltung → Routinen** und wähle **Routine anlegen**.
2. Wähle den **Auslöser**: Der Status einer Mitgliedschaft oder der Status einer Person ändert sich. Unter **Bisher** und **Danach** steht, bei welchem Wechsel die Routine startet. „Ausstehend → Aktiv“ passt zu einer Aufnahme, „Beliebig → Kein Mitglied“ zu einem Austritt.
3. Wähle eine Vorlage unter **E-Mail an die Person**, setze ein Häkchen bei **Aufgabe anlegen** oder nutze beides. Aufgaben erscheinen unter [Meine Aufgaben](./begleitung.md).
4. Prüfe das Ergebnis mit der **Vorschau**. Sie zeigt E-Mail und Aufgabe für eine Person deiner Wahl und löst nichts aus. Bleibt ein Platzhalter leer, nennt sie ihn.
5. Speichere die Routine. Sie gilt ab jetzt und nicht für frühere Änderungen.

In der E-Mail sind die Platzhalter `Vorname`, `Nachname`, `Email` und `Gruppe` möglich. Andere Angaben bleiben leer, damit keine vertraulichen Daten versehentlich in einer automatischen E-Mail landen.

## Wann eine Routine läuft

- Nur ein tatsächlicher Wechsel startet eine Routine. Speicherst du eine Mitgliedschaft mit demselben Status noch einmal, geschieht nichts.
- Gilt der neue Status erst ab einem späteren Tag, läuft die Routine an diesem Tag morgens. Gilt der Status dann nicht mehr, wird sie übersprungen.
- Neu angelegte oder importierte Personen lösen keine Routine zum Personenstatus aus.
- Ohne E-Mail-Adresse entfällt die E-Mail. Eine Aufgabe wird trotzdem angelegt.

**Letzte Ausführungen** zeigt, für wen die Routine gelaufen ist und ob sie ausgeführt oder übersprungen wurde. Jede Ausführung steht auch im Audit-Log.

Mit **Anhalten** ruht eine Routine, bis du sie fortsetzt. Wechsel in der Zwischenzeit holt sie nicht nach.
