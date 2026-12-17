# Demo-Modus

Die öffentliche Vorschau läuft vollständig im Browser. Es werden keine Anfragen an Server gesendet, keine Registrierung durchgeführt und keine echten personenbezogenen Daten verarbeitet.

## Demo-Personas

| Persona | Bereich | Rollen | Zeigt |
|---|---|---|---|
| Amaro | 18+ | Mitglied | Global Chat, Räume, private Nachrichten mit Anfragen, Bild-Demo |
| Selin.Nord | 18+ | Moderation, Senior-Moderation | Council: Meldungen, Audit, Rechte, Betrieb |
| Edda | 18+ | Host (nur Raum „Der Stammtisch“) | Scope-begrenzte Rolle |
| Jonte | 14–17 | Mitglied (Jugend) | Getrennter Jugendbereich, keine privaten Kontakte |

Zusätzlich: „Registrierung ansehen (simuliert)“ – Nickname, Altersbereich (ohne Geburtsdatum, ohne Prüfung) und Interessen. Es wird nichts versendet.

## Demo Studio

Erreichbar über die Demo-Leiste oben bzw. „Demo Studio“ in der Seitenleiste.

- **Szenarien:** Ruhig (≈ 0,12 Nachrichten/s), 20 Personen (≈ 0,45/s), 500 Personen (≈ 3/s), 5.000 Personen (≈ 12/s, 5 s Slow Mode). Personenzahl ist nicht Nachrichtenrate.
- **Lasttest:** 1, 10, 25, 50 pro Sekunde sowie Burst 100/s für 3 s.
- **Messwerte:** konfigurierte Rate und gemessene verarbeitete Rate getrennt, durchschnittliche/maximale Batch-Dauer, DOM-Zeilen im Verhältnis zu geladenen Nachrichten. Gemessen lokal; keine Aussage über Serverkapazität.
- **Netzwerk:** Offline simulieren (Nachrichten bleiben „wird gesendet“ und gehen nach Wiederverbindung raus), nächste Sendung fehlschlagen lassen (Erneut-senden-Flow), Systemmeldung einspielen.
- **Zurücksetzen:** löscht den lokalen Demo-Speicher.

## Determinismus

Die Engine verwendet einen festen Seed (mulberry32), damit Verläufe reproduzierbar sind. Zeiten sind relativ zum Seitenaufruf.

## Inhalte

Alle Nicknames, Texte, Fälle und Bilder sind frei erfunden. Die Demo-Bilder sind eigene Vektor-Illustrationen (`public/demo/`).
