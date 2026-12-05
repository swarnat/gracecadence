# ShiftSlot
Eine Position im Dienstplan (Zelle Event × Dienstkategorie): offen oder mit Person besetzt.

- Besetzt: weiße Karte, `border`, Titel „Position n“ + Badge „Zugesagt“, darunter der Name.
- Offen: Fläche `warning-surface`, Rahmen `warning-bg`, Badge „Offen“, darunter „Person anfragen“ als Outline-Button über volle Breite.
- Mehrere Positionen einer Zelle untereinander, Abstand `space-3`. Der Seitenkopf zählt offene Positionen („1 offen“).
