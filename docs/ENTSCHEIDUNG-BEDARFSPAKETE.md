# Entscheidungsvorlage: Bedarfspakete nach M6

Stand: 31.12.2026 · Aufgabe M6-20 · Entscheidung: **offen**

Vier Wünsche tauchen bei Gemeindesoftware regelmäßig auf, gehören aber nicht zum Grundumfang: Chat, ein externer Newsletter-Dienst, dynamische Gruppen und eine native App. Diese Vorlage beschreibt je Paket Nutzen, Aufwand, Datenschutz und das Kriterium, ab dem es sich lohnt.

**Grundlage fehlt noch:** Es gibt bisher keine Rückmeldungen aus einem Pilotbetrieb. Die Empfehlungen stützen sich nur auf den heutigen Funktionsumfang. Die Leitung sollte sie nach etwa drei Monaten Betrieb mit echten Zahlen bestätigen. Der Aufwand ist grob eingeordnet: klein (wenige Tage), mittel (eine bis zwei Wochen), groß (mehrere Wochen und dauerhafte Pflege).

## Überblick

| Paket                      | Was es heute schon gibt                                                                                | Aufwand | Empfehlung      | Entscheidung |
| -------------------------- | ------------------------------------------------------------------------------------------------------ | ------- | --------------- | ------------ |
| Chat                       | Beiträge je Gruppe, Rundmails, Aufgaben, Benachrichtigungen                                            | groß    | zurückstellen   | offen        |
| Externer Newsletter-Dienst | eigener Newsletter mit Double-Opt-in, Abmeldung mit einem Klick und Versand über den eigenen Mailserver | mittel  | zurückstellen   | offen        |
| Dynamische Gruppen         | gespeicherte Ansichten als Empfängerauswahl, Routinen bei Statuswechsel                                | mittel  | zurückstellen   | offen        |
| Native App                 | installierbare Web-App mit Hinweisen auf Handy und Rechner                                             | groß    | zurückstellen   | offen        |

## Chat

- **Nutzen:** Kurze Absprachen im Team bleiben in der Anwendung, statt in privaten Messengern zu landen. Der Nutzen entsteht nur, wenn fast alle mitmachen.
- **Aufwand:** groß. Nötig sind Echtzeit-Übertragung, Lesestände, Anhänge, Melden und Moderieren, Aufbewahrungsfristen und eine gute Bedienung auf dem Handy. Eine Anbindung an einen vorhandenen Dienst, zum Beispiel Matrix, spart die Übertragung, bringt aber eine zweite Rechte- und Kontenverwaltung mit.
- **Datenschutz:** hohes Risiko. In Chats stehen schnell vertrauliche Angaben, auch zu Gesundheit und Seelsorge. Alle Nachrichten müssten in Datenauskunft und Löschung einbezogen werden. Mit Jugendlichen braucht es Regeln für den Kinderschutz, etwa keine unbeaufsichtigten Einzelchats.
- **Kriterium für „umsetzen“:** Mindestens drei Teams wünschen den Chat ausdrücklich, Kommentare unter Beiträgen reichen ihnen nicht, und jemand übernimmt die Moderation.
- **Kleinerer erster Schritt:** Kommentare unter Beiträgen einer Gruppe.

## Externer Newsletter-Dienst

- **Nutzen:** Vorlagen, Auswertungen und eine verlässliche Zustellung bei sehr vielen Empfängern.
- **Aufwand:** mittel. Abos, Abmeldungen und unzustellbare Adressen müssen in beide Richtungen abgeglichen werden. Dazu kommt die Pflege, wenn der Dienst seine Schnittstelle ändert.
- **Datenschutz:** Adressen verlassen die Gemeinde. Nötig sind ein Vertrag zur Auftragsverarbeitung, ein Hinweis in der Datenschutzerklärung und eine Prüfung, wo der Dienst Daten speichert. Öffnungen und Klicks je Person auszuwerten, sollte ausgeschaltet bleiben.
- **Kriterium für „umsetzen“:** Der eigene Mailserver lehnt Ausgaben ab oder viele landen im Spam, obwohl SPF, DKIM und DMARC eingerichtet sind, oder eine Ausgabe geht regelmäßig an mehr als etwa 5.000 Adressen. Beim heutigen Limit von 100 E-Mails je Minute dauert das knapp eine Stunde.
- **Kleinerer erster Schritt:** Den Mailversand über einen SMTP-Anbieter leiten. Dafür genügt die Serverkonfiguration.

## Dynamische Gruppen

- **Nutzen:** Mitglieder ergeben sich aus Regeln, zum Beispiel „alle Leitungen“ oder „alle zwischen 14 und 18“. Das erspart Handarbeit.
- **Aufwand:** mittel. Die Regeln selbst sind überschaubar. Schwierig ist, dass Gruppen heute Rechte, Beiträge, Treffen und Dienste steuern: Jede Änderung an einer Person könnte dann Zugänge öffnen oder schließen.
- **Datenschutz:** Schon die Zugehörigkeit kann verraten, was sonst verborgen ist, etwa das Alter oder den Status. Regeln dürfen deshalb nur Felder nutzen, die alle Mitglieder der Gruppe ohnehin sehen dürfen. Benutzergruppen für Rechte müssen ausgenommen bleiben.
- **Kriterium für „umsetzen“:** Das Büro pflegt mindestens drei Gruppen regelmäßig von Hand nach einer festen Regel, und gespeicherte Ansichten in Rundmails lösen das nicht.
- **Kleinerer erster Schritt:** Gespeicherte Ansichten auch in anderen Auswahlfeldern anbieten, ohne Mitgliedschaften zu ändern.

## Native App

- **Nutzen:** Ein Eintrag im App Store und bei Google Play, dazu verlässlichere Hinweise auf manchen Geräten.
- **Aufwand:** groß. Eine Hülle mit Capacitor ist schnell gebaut. Dauerhaft fallen aber zwei Store-Konten mit Gebühren, Prüfungen durch die Stores, Signaturen, regelmäßige Veröffentlichungen und Tests auf echten Geräten an. Weil jede Gemeinde ihren eigenen Server betreibt, müsste die App außerdem die Serveradresse erfragen.
- **Datenschutz:** Hinweise laufen auch heute über die Dienste der Browserhersteller, aber ohne Titel und Namen. Dabei sollte es bleiben. Angaben zum Datenschutz in den Stores kommen hinzu.
- **Kriterium für „umsetzen“:** Mehr als ein Viertel der aktiven Mitglieder kann oder will die Web-App nicht zum Home-Bildschirm hinzufügen und verpasst dadurch Dienstanfragen, die auch per E-Mail nicht rechtzeitig ankommen.
- **Kleinerer erster Schritt:** Eine bebilderte Kurzanleitung für den Home-Bildschirm.

## So entscheiden

1. Nach etwa drei Monaten Betrieb fragt das Büro die Teamleitungen: Was fehlt euch? Womit behelft ihr euch heute?
2. Die Leitung prüft je Paket das Kriterium und trägt oben **umsetzen** oder **zurückstellen** mit Datum ein.
3. Für jedes Paket mit **umsetzen** entsteht eine eigene Planung in der [Roadmap](ROADMAP.md). Bei Chat und externem Dienst geht eine Datenschutzprüfung voraus.
