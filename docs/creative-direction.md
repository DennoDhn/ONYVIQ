# Creative Direction – ONYVIQ Signature Redesign

> **Historisches Dokument** (Designgeschichte bis v0.4.0). Seit v0.5.0 gelten drei Themes (OBSIDIAN, SAPHIR, PLATIN), die Effektstufen Ruhig und Lebendig und die Wortmarke ONYVIQ ohne Unterzeile; ECLIPSE ist nur noch der interne Name der Designsprache. Siehe [v0.5.md](v0.5.md).

## 1. Bestandsaufnahme (Vorschau v0.1.0)

Grundlage: 34 Screenshots aller Bereiche bei 320, 375, 390, 412, 768 und 1440 px, alle sechs Themes, alle Chatansichten, Rollen-Personas (`scripts/audit.mjs`).

| Bereich | Schwäche |
|---|---|
| Identität | Austauschbarer Dark-Mode-Messenger. Kleine Bildmarke, generische Serifen-Überschriften. Ohne Logo nicht als ONYVIQ erkennbar. |
| Themes | Sechs Themes unterscheiden sich fast nur im Hintergrundton. Gleiche Formen, gleiche Blasen, gleiche Schatten. |
| Chat | Graue Standardblasen und runde Initialen-Avatare. Pro Nachricht wird der Name wiederholt, die Uhrzeit vergrößert jede Blase. Bei 390 px sind nur etwa 6 Nachrichten sichtbar. |
| Reputation | Ranks erscheinen als 10-px-Raute, kaum unterscheidbar. Profilrahmen sind nahezu unsichtbar. Legacy ist nicht wiederzuerkennen. |
| Rollen | Team-Badge und kosmetische Titel haben eine ähnliche Pillenform. Offizielle Funktion und Auszeichnung sind schwer zu trennen. |
| Hierarchie | Demo-Leiste, „SIMULATION“-Tag und drei Header-Icons konkurrieren mit dem Titel. Die Systemmeldung ist so prominent wie Nachrichten. |
| Material | Flache Flächen ohne Lichtquelle. Das Gold erscheint nur auf Buttons. Keine Tiefenstaffelung zwischen Grund, Fläche, Chrome und Overlay. |
| Navigation | Die Tabbar ist funktional, aber ohne Charakter. Der aktive Zustand ist nur ein Pill-Hintergrund. |
| Bewegung | Nur Ein-/Ausblenden. Kein Senden-Feedback, keine Reaktionsanimation, kein Theme-Übergang, keine Logo-Animation. |
| Desktop | Blasen kleben links in einer sehr breiten Spalte. Die Kontextspalte ist eine Liste ohne Gestaltung. |

## 2. Drei Richtungen

### A · Atelier Noir – Editorial
Haarlinien, große Serifen, Chat als Ledger aus Zeilen statt Blasen, fast keine Materialität. Inspiriert von Kunstbüchern und Modemagazinen.

### B · Monolith – Architektonisches Material
Gestapelte Platten aus Rauchglas und gebürstetem Metall, kräftige Lichtquellen, starke Tiefe. Inspiriert von Brutalismus-Lobbys und Hi-Fi-Geräten.

### C · Facet – Der geschliffene Stein
Ein durchgängiges Formprinzip: die **Facette**, also die abgeschrägte Ecke eines geschliffenen Steins.
- **Marke:** ein Oktagon-Ring mit austretendem Funken.
- **Chat:** Nachrichtenblasen mit einer geschliffenen Ecke, die im Rank-Ton aufglimmt.
- **Avatare:** oktogonal geschliffen; der Rahmen verrät den Rank.
- **Bedienelemente:** Senden-Taste als Oktagon, Rollen als gravierte Plaketten.
- **Material:** Obsidian, Satin und Champagner-Gold mit **einer** kontrollierten Lichtquelle pro Theme.

### Vergleich (1 = schwach, 5 = stark)

| Kriterium | A Atelier | B Monolith | C Facet |
|---|:-:|:-:|:-:|
| Luxus | 4 | 5 | 5 |
| Wiedererkennbarkeit | 3 | 3 | **5** – die Geometrie trägt auch im 16-px-Favicon |
| Lesbarkeit bei hoher Frequenz | 5 | 3 – Material lenkt im Chat ab | 4 |
| Bedienbarkeit | 4 | 3 | 5 |
| Performance | 5 | 2 – viel Blur | 4 |
| Erweiterbarkeit | 4 | 3 | 5 – Facetten codieren Rank, Theme, Status |

**Entscheidung: C · Facet.** Aus A übernimmt Facet die Editorial-Typografie (Serif-Titel, gesperrte Mikrolabels, tabellarische Ziffern). Aus B übernimmt es kontrolliertes Glas und Metall, aber nur für die Bedienleisten (Header, Eingabe, Navigation, Sheets) und nie im Nachrichtenfluss.

## 3. Prinzipien

1. **Die Nachricht ist der Held.** Im Nachrichtenfluss gibt es kein Glas und keine Schatten pro Zeile. Material gehört zum Rahmen der Anwendung.
2. **Eine Lichtquelle pro Theme.** Glanzlichter, Verläufe und Schatten folgen ihr konsistent.
3. **Gold ist selten.** Champagner-Gold markiert die Marke, eigene Aktionen und Elite/Legacy und sonst nichts.
4. **Funktion vor Kosmetik.** Offizielle Rollen sind gravierte, rechteckige Plaketten in Versalien. Ranks sind farbige Facetten-Sigillen. Titel stehen in kursiver Serif. Diese drei Sprachen vermischen sich nie.
5. **Bewegung bedeutet etwas.** Nichts blinkt dauerhaft. Jede Animation entfällt bei reduzierter Bewegung ohne Funktionsverlust.

## 4. Umsetzung (v0.2.0-preview)

| Bereich | Umsetzung |
|---|---|
| Marke | Oktogon-Ring, an der oberen rechten Facette geöffnet, mit Kern und austretendem Funken. Favicon und App-Icons auf einer Obsidian-Kachel mit gebürsteten Haarlinien. Auf dem Startbildschirm wird der Ring einmal gezeichnet, dann steigt der Kern auf und der Funke zündet. |
| Material | Pro Theme gibt es `--atmosphere` (eine Lichtquelle), `--mat-satin` (Karten), `--mat-raised` (aktive Steuerungen), `--mat-chrome` (Glas nur für Header, Eingabe, Tab-Leiste, Sheets, Popover) und `--brushed` (Metall für Primäraktionen). |
| Global Chat | Satin-Blasen. Die erste Blase einer Gruppe hat eine echte geschliffene Ecke (`corner-shape: bevel`, ansonsten eine 4-px-Ecke) mit einer Haarlinie im Rank-Ton. Elite-Nicks sind champagnerfarben, Legacy-Nicks in Folie. Titel stehen in kursiver Serif und werden unter 420 px ausgeblendet. Compact ist eine Ledger-Ansicht (Zeit, Autor, Text), Comfort nutzt 40-px-Avatare. Die eigene Nachricht hebt sich beim Senden einmal mit einem Lichtstreif an. Reaktionen sind gefaste Marken; die eigene springt auf, und der Zähler rollt. |
| Identität | Sechs Rank-Sigillen (Hohl-Oktogon, Raute, doppelte Raute, drei Rauten, achtzackiger Stern, Mini-Marke), Rahmen-Materialien pro Rank und ein langsam drehender Legacy-Rahmen (nur im großen Profil-Avatar). Offizielle Funktionen haben eigene, neutral gravierte Plaketten (Moderation, Host, Redaktion, Presse, Support, Team). |
| Themes | Sechs vollständige Welten mit eigenem Licht, Metall, Blasen, Geometrie (Radius und Fasung) und Statusfarben. Die Theme-Karten im Profil sind echte Miniaturen, weil jede Vorschau ihr eigenes `data-theme` trägt. Der Theme-Wechsel blendet per View Transition über. |
| Navigation | Glas-Tab-Leiste; der aktive Tab wird durch eine gefaste Lichtkante markiert. In der Seitenleiste markiert eine Raute den aktiven Eintrag. Die Demo-Leiste ist eine 22-px-Gravur, „simuliert“ steht leise in der Kopfzeile. |
| Bewegung | Easing `--ease-out`, `--ease-spring`, `--ease-sheet`. Bei reduzierter Bewegung (System oder Profil) werden Dauer und Verzögerung aller Animationen auf null gesetzt; die Funktion bleibt vollständig erhalten. |

Neue Abhängigkeiten: keine.
