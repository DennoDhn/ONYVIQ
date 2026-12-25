# Demo-Modus

Die öffentliche Vorschau läuft vollständig im Browser. Es werden keine Anfragen an Server gesendet, keine Registrierung durchgeführt und keine echten personenbezogenen Daten verarbeitet. Alle Personen, Texte und Bilder sind fiktiv.

## Demo-Personas (alle erwachsen)

| Persona | Rollen | Zeigt |
|---|---|---|
| Amaro | Mitglied | Global Chat, Räume, private Nachrichten mit Anfragen und Bildzustimmung |
| Selin.Nord | Moderation, Senior-Moderation (Rolle gesondert geprüft, simuliert) | Council: Meldungen, Audit, Rechte, Betrieb |
| Edda | Host, nur Raum „Der Stammtisch“ (Rolle gesondert geprüft, simuliert) | Auf einen Raum begrenzte Rolle |

Porträts erscheinen nur bei diesen und weiteren fest zugeordneten fiktiven Demo-Personen und sind als „Fiktive Person · KI-generiertes Bild“ gekennzeichnet.

## Registrierung (simuliert)

„Registrierung ausprobieren (simuliert)“ auf dem Willkommensbildschirm:

- Felder: Vorname, Nachname, Nickname, Geburtsdatum, E-Mail, Passwort, Bestätigung „mindestens 18 Jahre“, Zustimmung zu den Nutzungsbedingungen, Interessen.
- Ein angegebenes Alter unter 18 wird abgelehnt, die Eingaben werden verworfen.
- Bitte keine echten Daten eingeben. Es wird nichts versendet. Lokal bleiben nur Nickname, Interessen und der Zeitpunkt der Bestätigung; selbst registrierte Demo-Identitäten erhalten ein Monogramm.

## Räume

Die Themenwelten sind dieselben wie in der Live-App, gefüllt mit fiktiven Räumen. Ein geschützter Raum zeigt die Tür und nimmt eine Anfrage an, über die in der Demo niemand entscheidet. Nachweise und Safe Zone gibt es in der Demo nicht.

## Demo Studio

Erreichbar über die Demo-Leiste oben bzw. „Demo Studio“ in der Seitenleiste.

- **Szenarien:** Ruhig (≈ 0,12 Nachrichten/s), 20 Personen (≈ 0,45/s), 500 Personen (≈ 3/s), 5.000 Personen (≈ 12/s, 5 s Slow Mode). Personenzahl ist nicht Nachrichtenrate.
- **Lasttest:** 1, 10, 25, 50 pro Sekunde sowie Burst 100/s für 3 s.
- **Messwerte:** konfigurierte und gemessene Rate getrennt, durchschnittliche und maximale Batch-Dauer, DOM-Zeilen im Verhältnis zu geladenen Nachrichten. Gemessen lokal; keine Aussage über Serverkapazität.
- **Netzwerk:** Offline simulieren (Nachrichten bleiben „wird gesendet“ und gehen nach Wiederverbindung raus), nächste Sendung fehlschlagen lassen (Erneut-senden-Ablauf), Systemmeldung einspielen.
- **Zurücksetzen:** löscht den lokalen Demo-Speicher.

## Simulation

- Fester Seed (mulberry32), damit Verläufe reproduzierbar sind. Zeiten sind relativ zum Seitenaufruf.
- 83 fiktive Gesprächsfäden ohne doppelte Texte. Ein Faden kehrt frühestens nach etwa 70 % des Vorrats zurück; beim Nachladen älterer Nachrichten werden Fäden vermieden, die im Verlauf schon vorkommen.
- Demo-Bilder in privaten Nachrichten sind eigene Vektor-Illustrationen (`public/demo/`).

## Speicher

`localStorage` unter `onyviq.demo` (Version 4, je Persona getrennt). Gespeicherte Stände aus v0.4.0 werden beim Start übernommen: Jugenddaten werden verworfen, Themes und Effektstufen umgeschrieben (`adapters/demo/migrate.ts`).
