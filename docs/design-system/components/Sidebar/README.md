# Sidebar
Die feste, helle Hauptnavigation links: Kreuz-Kachel, App-Name, Mandant und nach Aufgaben gruppierte Navigationspunkte.

- Fläche `surface`, rechts eine Linie `line`, Breite 232 px.
- Logo: weißes christliches (lateinisches) Kreuz auf `primary`, 32 px, `radius-lg`; daneben App-Name (`body-strong`) und Mandant (12 px, `text-3`).
- Gruppen mit Überschrift (12 · 600, `text-3`): **Planen** (Kalender, Eventgruppen, Dienstplan, Meine Dienste, Ressourcen), **Gemeinde** (Personen, Gruppen, Nachrichten, Dokumente, Lieddatenbank), **Administration** (Verwaltung, Rollen und Rechte).
- Punkte 36 px hoch, `radius-md`, Text `text` 500. Aktiv: Fläche `primary-soft`, Text `primary-hover` 600, `aria-current="page"`. Hover `surface-2`. Zähler offener Anfragen als `danger`-Pille rechts.
- Unten über einer Linie: Initialen-Avatar (`primary-soft` / `primary-hover`), Name und „Mein Konto“, darunter „Abmelden“.
- Unter 820 px wird die Sidebar zur ausklappbaren Leiste über `overlay`.
