# CalendarEvent
Ein Termin im Kalenderraster: Uhrzeit, Titel und eine Nebenzeile.

Farbe markiert nur: ein 8-px-Quadrat in der Eventgruppenfarbe vor der Uhrzeit und eine helle Fläche in deren Tönung (`group-n-soft`, Rahmen etwas kräftiger). Der Text bleibt immer `text` – so ist jeder Termin lesbar, egal welche Farbe die Gruppe hat. Zeile 1: Uhrzeit fett in `text`, Rest `text-2`, 12 px. Zeile 2: Titel 13 px · 600. Zeile 3: Ort in `text-2`, 12 px. Radius `radius-md`. Entwürfe: weiße Fläche mit gestricheltem Rahmen `line-strong`; fehlende Angaben in `warning`.
