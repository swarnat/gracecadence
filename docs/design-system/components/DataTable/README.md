# DataTable
Tabelle in einer Karte für Listen von Datensätzen (Personen, Mitglieder, Dienstplan).

- Kopf `table-head` in `ink-muted`, darunter eine `border`-Linie; Zeilen durch Haarlinien getrennt, kein Zebra, kein Hover-Fill nötig.
- Die identifizierenden Spalten sind Links (`gp-link`) zur Detailseite.
- Zeilenaktionen rechts als Text-Buttons („Mitgliedschaft bearbeiten“, „Austritt erfassen“).
- Leere Zellen bleiben leer; in Detail-Kontexten „—“. Datumswerte in Tabellen erscheinen derzeit als ISO (2026-11-29) – vereinheitlichen auf TT.MM.JJJJ empfohlen.
