# Gestaltung 0.10.0 – „Horizont“

Grundlage ist eine Sichtung aller Hauptansichten der Version 0.9.0 (Handy 390 × 844, Desktop 1440 × 900,
Obsidian, Saphir, Platin). Die Bilder entstanden mit erfundenen Personen in einem Browser auf dem
Entwicklungsrechner, nicht auf echten Geräten. Dieselben Ansichten wurden nach dem Umbau erneut aufgenommen
(`docs/design/0.10.0/`).

## 1. Bestandsaufnahme 0.9.0

| Befund | Wo | Folge |
|---|---|---|
| Symbole einer verbreiteten Standardsammlung, dazu Schriftzeichen (◇ ⌘ ♪) als Themenzeichen | überall, Räume | austauschbar; die Schriftzeichen sahen je nach Gerät anders aus |
| Gleichförmige Kacheln mit kleinem Symbol oben links | Themenwelten, Kennzahlen | wirkt wie eine beliebige Vorlage |
| Mehrere Metallflächen gleichzeitig (Filter, Senden, Hauptknopf) | Global Chat, Räume, Privat | die eine wichtige Handlung hebt sich nicht ab |
| Rahmen im Rahmen: Karte um jeden Einstellungsblock, darin wieder Karten | Profil, Hilfe, Council | Unruhe, verschenkte Breite auf dem Handy |
| Kleine Überschriften in Großbuchstaben mit weiter Sperrung | Räume, Kennzahlen, Profil | schwer lesbar, laut statt ordnend |
| 10 bis 11 px große Beschriftungen | Council, Rangzeichen | zu klein |
| Lange Nicknames brechen mitten im Wort | Profil | beschädigter Gesamteindruck |
| Doppelte Abstände zwischen Formularfeldern | Hilfe, Anmeldung, Council | Formulare länger als nötig |
| Zwei Umschalter nebeneinander | Wünsche | unklar, was was filtert |
| Bis zu 24 Council-Bereiche als umbrechende Knopfreihe | Council, Desktop | kein Überblick |
| Umschalter „Entdecken / Meine / Favoriten“ fällt auf Handys zusammen, sobald die Raumliste länger ist als der Bildschirm | Räume | **Fehler**, nicht nur Geschmack; bestand schon in früheren Versionen |

Bewusst unverändert: Logo, Wortmarke, Farbwelt der drei Themes, die Lichtkante in Kopf und Navigation, der
Senden-Knopf, der Aufbau des Chats.

## 2. Leitgedanke

ONYVIQ kommt aus dem Norden: weiter Blick, wenig Dinge, eine Linie. Daraus folgen vier Regeln.

1. **Eine Metallfläche je Ansicht.** Sie gehört der Handlung, um die es geht. Umschalten ist keine Handlung und bekommt eine Linie.
2. **Linien und Raum statt Kästen.** Einen Rahmen bekommt nur, was sich öffnen, bewegen oder ausfüllen lässt.
3. **Eine geschnittene Ecke zeigt: Das öffnet etwas.** Sie stammt aus dem Schliff des Zeichens.
4. **Licht steht dort, wo jemand ist oder etwas neu ist.** Nie als Schmuck.

Umsetzung: `src/design/horizon.css`, `src/design/look.css` (Kosmetik) und die Stile der jeweiligen Ansicht.

## 3. Symbole

Eigenes Vektorsystem unter `src/design/icons/`, ohne fremde Sammlung und ohne Emojis:

- Raster 24, ein Strich von 1,6, geschnittene statt runder Ecken. Ein Kreis schließt sich nie ganz: Er öffnet sich oben rechts, woher das Licht kommt. `tests/unit/icons.test.ts` prüft diese Regeln.
- Höchstens ein „Licht“ je Symbol, ein kleiner Schliff in der Akzentfarbe. Auf Metallflächen und bei erzwungenen Farben wird es einfarbig.
- Themenzeichen und Auszeichnungen gehören zur selben Familie. In der Datenbank bleibt ein Zeichen je Themenwelt gespeichert; die App zeichnet es. Im Council wird aus Bildern gewählt statt getippt.
- Zwei Dateien: Was der Start braucht, wird sofort geladen, der Rest erst mit der jeweiligen Ansicht.

## 4. Änderungen im Einzelnen

- **Global Chat, Räume, Privat:** Umschalter als Linie; das Metall bleibt beim Senden.
- **Themenwelten:** das Zeichen der Welt groß in den Stein geschnitten, in ihrer eigenen Farbe.
- **Profil, Hilfe, Mitteilungen, Council-Listen:** Überschrift, Linie, Inhalt. Keine Karten mehr um Listen.
- **Council:** auf dem Desktop eine feste Gliederung links, auf dem Handy eine gegliederte Auswahl.
- **Formulare:** ein Abstand zwischen Feldern statt zweier addierter.
- **Neu:** ModBOT, Mein ONYVIQ, Fortschritt, Verkehr, Termine und Markt folgen denselben Regeln von Anfang an.

## 5. Rücksicht

- Reduzierte Bewegung gilt in jeder Effektstufe, auch für alles Neue. Neue Dauerbewegungen gibt es nicht.
- Kosmetik anderer lässt sich abschalten. Namen von Teammitgliedern bekommen nie eine Farbe, damit Rollen erkennbar bleiben.
- Flächen zum Tippen mindestens 44 px hoch, in dichten Council-Listen auf dem Desktop 36 px.
- Kontrast und Beschriftungen der neuen Ansichten werden automatisch geprüft (axe, WCAG 2 A und AA).
- Keine neuen Schriften, keine Bilddateien, keine zusätzliche Bibliothek. Start-JavaScript unter 120 kB (gzip).

## 6. Vorher und nachher

| Ansicht | 0.9.0 | 0.10.0 |
|---|---|---|
| Handy, Obsidian | ![vorher](design/0.10.0/handy-obsidian-vorher.webp) | ![nachher](design/0.10.0/handy-obsidian-nachher.webp) |
| Handy, Platin | ![vorher](design/0.10.0/handy-platin-vorher.webp) | ![nachher](design/0.10.0/handy-platin-nachher.webp) |
| Handy, Saphir | ![vorher](design/0.10.0/handy-saphir-vorher.webp) | ![nachher](design/0.10.0/handy-saphir-nachher.webp) |
| Desktop | ![vorher](design/0.10.0/desktop-vorher.webp) | ![nachher](design/0.10.0/desktop-nachher.webp) |

Neue Ansichten: ![neu](design/0.10.0/neu.webp)
