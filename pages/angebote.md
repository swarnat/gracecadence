# Angebote

Unter **Angebote** richtest du die Anmeldung für Freizeiten, Kurse und ähnliche Gruppen ein. Dafür brauchst du das Recht **Anmeldungen und Warteliste bearbeiten** für die jeweilige Gruppe, ihren Standort oder global. Du siehst nur Angebote, für die du dieses Recht hast.

Hier legst du die Bedingungen fest und siehst, wer teilnimmt. Mitglieder mit dem Recht **Anmeldungen abgeben** melden sich und ihre Kinder unter [Anmeldungen](./anmeldung.md) selbst an. Bei einer frischen Installation enthält das Rollenbündel **Mitglied** dieses Recht. In einer bestehenden Installation ergänzt du es unter **Rollen und Rechte**.

Bestätigte Anmeldungen erscheinen auf der Seite des Angebots als Teilnehmer. Die Warteliste, Anmeldungen mit manueller Freigabe und die Antworten auf die Formularfelder werden dort noch nicht angezeigt.

Administratoren mit dem globalen Recht **Rollen und Rechte verwalten** haben dieses Recht automatisch. Bei einer frischen Installation enthält es auch das Rollenbündel **Büro**. In einer bestehenden Installation ergänzt du es dort unter **Rollen und Rechte**, wenn andere Konten Angebote verwalten sollen.

## Angebot anlegen

1. Öffne **Angebote** und wähle **Angebot anlegen**.
2. Gib den **Namen** ein, zum Beispiel „Kinderfreizeit 2027“. Gibt es mehrere passende Gruppentypen oder Standorte, wählst du sie ebenfalls aus.
3. Fülle die Angaben zur Anmeldung aus, wie unter [Anmeldung einrichten](#anmeldung-einrichten) beschrieben, und klicke auf **Speichern**.

Dabei entsteht unter **Gruppen** eine Gruppe mit demselben Namen. Deshalb brauchst du zusätzlich das Recht **Gruppen verwalten** global oder für den Standort. Konnte nur die Anmeldung nicht gespeichert werden, bleibt die Gruppe unter **Angebote** stehen und du richtest die Anmeldung dort ein.

## Teilnehmer und Mitarbeitende verwalten

Klicke unter **Angebote** auf den Namen eines Angebots. Die Seite zeigt den Zeitraum, **Anmeldung bis** und die belegten Plätze. Darunter stehen die Mitglieder nach Rollen getrennt, zuerst die Rollen, die einen Platz belegen.

1. Wähle bei der passenden Rolle **Teilnehmer hinzufügen** oder **Mitarbeit hinzufügen**.
2. Wähle die Person und den Beginn der Mitgliedschaft und klicke auf **Speichern**.

Über **Austritt erfassen** trägst du jemanden wieder aus. Der Platz geht dann an die Warteliste. **Bearbeiten** ändert die Angaben zur Anmeldung.

Vor dem Beginn zählt, wer am ersten Tag dabei ist. Während des Angebots zählt der heutige Tag, danach der letzte. Der **Stand der Mitglieder** nennt den Tag. Von Hand kannst du mehr Personen eintragen, als Plätze vorhanden sind. Die Seite zeigt dann einen Hinweis. Von Hand Eingetragene zählen auch bei der Anmeldung mit.

Um die Mitglieder zu sehen, brauchst du das Recht, die Gruppe zu sehen. Zum Hinzufügen brauchst du außerdem Rechte für Mitgliedschaften und Personen. Die Mitglieder sind dieselben wie unter **Gruppen**.

## Warteliste und Nachrücken

Bei automatischer Freigabe vergibt die Anwendung freie Plätze sofort an die Warteliste, wenn

- sich jemand abmeldet,
- du einen Austritt erfasst, der am maßgeblichen Tag schon gilt,
- du die Zahl der **Plätze** erhöhst oder andere Bedingungen des Angebots änderst,
- eine teilnehmende Person archiviert oder mit einer anderen zusammengeführt wird.

Wer nachrückt, wird Mitglied der Gruppe. Die Person, die die Anmeldung abgegeben hat, bekommt eine E-Mail, sofern ihre Adresse hinterlegt ist. Auch nach dem letzten Anmeldetag rückt die Warteliste nach, bis das Angebot endet. Bei manueller Freigabe und bei Gruppen, die nicht aktiv sind, rückt niemand automatisch nach.

Mitglieder ziehen ihre Anmeldung bis zum letzten Anmeldetag selbst zurück. Danach erfasst du für sie einen Austritt.

## Eigene Arten von Angeboten

Der Gruppentyp beschreibt die Art eines Angebots, nicht das einzelne Angebot. **Freizeit** mit den Rollen „Teilnehmer“ und „Mitarbeit“ ist schon vorhanden.

Lege einen weiteren Gruppentyp an, wenn du andere Rollen oder eine eigene Bezeichnung brauchst. Ein Beispiel:

- **Gruppentyp „Festival“** mit den Rollen „Teilnehmer“, „Mitarbeit“ und „Bühnentechnik“. Ihn legst du einmal an.
- **Angebote „Sommerfestival 2027“ und „Sommerfestival 2028“** mit diesem Gruppentyp. Jedes hat eigene Mitglieder, Termine und Plätze.

Du legst den Gruppentyp unter **Verwaltung → Gruppentypen und Rollen** mit der **Kategorie** **Angebot** an. Wie Gruppentyp, Gruppe und Rolle zusammenhängen, steht unter [Gruppentyp, Gruppe und Rolle](./verwaltung.md#gruppentyp-gruppe-und-rolle).

Auch Gruppen, die du unter **Gruppen** mit einem solchen Gruppentyp anlegst, erscheinen unter **Angebote**. Archivierte Gruppen werden dort nicht angezeigt. Gibt es Angebote mit verschiedenen Gruppentypen, filterst du die Liste über **Gruppentyp**, zum Beispiel nach allen Festivals.

## Anmeldung einrichten

1. Lege ein Angebot an oder wähle unter **Angebote** bei einer vorhandenen Gruppe **Anmeldung einrichten**.
2. Gib **Beginn**, **Ende** und **Anmeldung bis** ein. **Anmeldung bis** ist der letzte Tag, an dem man sich anmelden kann. Er darf nicht nach dem Ende liegen.
3. Gib die Zahl der **Plätze** ein und wähle unter **Rollen, die einen Platz belegen** mindestens eine Rolle. „Teilnehmer“ ist vorausgewählt. Mitarbeitende belegen in der Regel keinen Platz.
4. Wähle die **Freigabe**: automatisch, solange Plätze frei sind, oder manuell durch die Leitung. Freigeben lassen sich Anmeldungen noch nicht. Wähle deshalb vorerst **Automatisch**, wenn sich Mitglieder selbst anmelden sollen.
5. Lege fest, ob auf der Warteliste die **strikte Reihenfolge** gilt. Geschwister rücken immer gemeinsam nach. Ohne strikte Reihenfolge dürfen einzelne Anmeldungen vorbeiziehen, solange für die Geschwister nicht genug Plätze frei sind.
6. Gib bei Bedarf **Mindestalter** und **Höchstalter** ein. Es zählt das Alter am ersten Tag.
7. Klicke auf **Speichern**.

Über **Bearbeiten** änderst du die Angaben später. Hat inzwischen jemand anderes gespeichert, erscheint ein Hinweis. Lade die Seite dann neu und wiederhole deine Änderung. Den Gruppentyp einer Gruppe kannst du nicht mehr wechseln, sobald ihre Anmeldung eingerichtet ist.

## Formularfelder festlegen

Mit Formularfeldern legst du fest, welche Angaben die Anmeldung zusätzlich abfragt, zum Beispiel „Essen“ mit der Auswahl „normal“ oder „vegetarisch“.

1. Klicke unter **Angebote** auf den Namen des Angebots. Die Anmeldung muss schon eingerichtet sein.
2. Wähle unter **Formularfelder** die Schaltfläche **Felder bearbeiten** und dann **Feld hinzufügen**.
3. Gib den **Feldnamen** ein und wähle den **Feldtyp**: kurzer oder langer Text, Zahl, Datum, Ja / Nein oder Auswahlliste. Bei einer Auswahlliste gibst du jede Auswahloption in einer eigenen Zeile an.
4. Setze bei Bedarf **Pflichtfeld**.
5. Wähle unter **Antworten sichtbar ab** die Sicherheitsstufe. Für Allergien und andere Gesundheitsangaben passt **Leiterdetails**. Antworten sieht dann nur, wer Anmeldungen mindestens mit dieser Stufe sehen darf.
6. Ordne die Felder mit **Nach oben** und **Nach unten** und klicke auf **Speichern**.

Es sind bis zu 30 Felder möglich. Den Feldtyp eines gespeicherten Feldes kannst du nicht mehr ändern. Ein nicht mehr benötigtes Feld blendest du über **Ausblenden** aus und später bei Bedarf **Wieder einblenden**. Die Sicherheitsstufe senken kann nur, wessen Recht **Anmeldungen und Warteliste bearbeiten** die bisherige Stufe umfasst.
