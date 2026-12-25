# Testprotokoll

> Stand v0.5.0 und früher, nur Demo. Aktuelle Ergebnisse: [TEST_REPORT.md](TEST_REPORT.md).

## v0.5.0 (19.12.2026)

Lokaler Lauf in einer Linux-Umgebung (Node 22, Chromium über Playwright 1.63).

| Schritt | Befehl | Exit-Code | Ergebnis |
|---|---|---|---|
| Lint | `npm run lint` | 0 | keine Befunde (0 Warnungen) |
| Typecheck | `npm run typecheck` | 0 | TypeScript strict, keine Fehler |
| Unit-Tests | `npm test` | 0 | 6 Dateien, 54 Tests bestanden |
| Build | `npm run build` | 0 | `dist/` inkl. Service Worker, 51 Precache-Einträge |
| E2E | `npm run e2e` | 0 | 66 bestanden, 2 übersprungen (Lasttest nur Desktop, Navigationstest nur Mobil) |

**Neue oder neu geschriebene Tests in v0.5.0**
- Unit: Registrierung (Alter am 18. Geburtstag, 29. Februar, ungültige, übergelaufene und zukünftige Daten, Pflichtfelder, Bestätigungen, eindeutiger Nickname, kein „verifiziert“), Rechte mit gesonderter Rollenprüfung und Einschränkung, Migration aus v0.4.0, Signal-Regeln.
- E2E Registrierung: Regeltext sichtbar; Alter unter 18 abgelehnt, nichts gespeichert, kein Nicht-GET-Request; Erwachsenen-Ablauf braucht beide Bestätigungen und speichert weder Name, Geburtsdatum, E-Mail noch Passwort.
- E2E Privat: Anfrage annehmen und schreiben; Bildangebot erlauben → verdeckte Vorschau → anzeigen → Zustimmung zurücknehmen; um Zustimmung bitten; Bilder aus und Anfragen „Niemandem“; kein Bild-Button im Global Chat; Profil zeigt „Nie öffentlich“.
- E2E Design: drei Themes messbar verschieden (Senden-Klinge, Farbtemperatur), Wortmarke nur „ONYVIQ“; Effektstufen Ruhig und Lebendig mit Speicherung; Signal ausgeblendet, `/signal` zeigt Global.
- E2E Barrierefreiheit (axe, inkl. Kontrast): alle Hauptbereiche, SAPHIR und PLATIN auf Global und Privat, Registrierungsformular.
- E2E Last: Lesen per Touch (Mobil) und Trackpad-Schritten (Desktop) bei 50 Nachrichten/s. Der Test schlägt gegen v0.4.0 fehl und besteht gegen v0.5.0.

**Weitere Prüfungen** (Skripte, Ergebnisse in [v0.5.md](v0.5.md), Abschnitt 9): Breiten 320, 375, 390, 430, 768 und 1440 px in allen Themes und Stufen; reduzierte Bewegung; PWA-Offline-Neustart und Update unter `/ONYVIQ/`; Porträt-Ausfall; Layoutverschiebung; Leistung gegenüber v0.4.0 in drei Durchläufen im Wechsel.

**Dabei gefunden und behoben:** Liste fror in kurzen Gesprächen ein (neue Nachrichten unsichtbar); Scrollen unter Last unmöglich; PLATIN-Navigation mit blassem aktivem Punkt; abgeschnittene Nicknames bei 320 px durch das Antwortzeichen; „Anhalten“ verdeckte Text; Wiederholungen in der Simulation; Speichertest auf Mobil scheiterte an der verzögerten Speicherung (jetzt mit Warten auf den Speicher statt fester Zeit).

## Frühere Läufe

Lokaler Lauf am 19.12.2026 (nach dem Signature Redesign; erster Lauf am 17.12.2026) in einer Linux-Umgebung (Node 22, Chromium über Playwright 1.63), ausgehend von einem sauberen `npm ci`.

| Schritt | Befehl | Exit-Code | Ergebnis |
|---|---|---|---|
| Installation | `npm ci` | 0 | Lockfile-Installation |
| Lint | `npm run lint` | 0 | keine Befunde |
| Typecheck | `npm run typecheck` | 0 | TypeScript strict, keine Fehler |
| Unit-Tests | `npm test` | 0 | 3 Dateien, 34 Tests bestanden |
| Build | `npm run build` | 0 | `dist/` inkl. Service Worker, 31 Precache-Einträge |
| E2E | `npm run e2e` | 0 | 31 bestanden, 1 übersprungen (Lasttest nur Desktop) |

### Abgedeckte E2E-Fälle bis v0.4.0 (Projekte „mobile“ = Pixel 7 und „desktop“ = 1440 × 900)

- Global Chat: senden, reagieren (Respekt), antworten mit Zitat, bearbeiten („bearbeitet“), löschen mit Bestätigung; kein Bild-Button im Global Chat
- Suche mit Sprung zur Nachricht; privat speichern und im Tab „Gespeichert“ wiederfinden
- Filter „Nur an mich“: Indikator „Filter (1 aktiv)“, Zurücksetzen
- Ansicht Compact wird angewendet
- Deep Link + Reload behalten die Sitzung; Zurück-Navigation
- Privat: eingehende Anfrage annehmen, danach privat schreiben
- Jugendbereich (bis v0.4.0; in v0.5.0 entfernt): eigener Global Chat, keine privaten Nachrichten, kein Council
- Council: Mitglied ohne Zugriff; Moderatorin übernimmt einen Fall, verwarnt mit Begründung, Fall „Gelöst“, Eintrag im Audit
- Barrierefreiheit (axe, inkl. Farbkontrast, ohne „serious“/„critical“ Befunde): Welcome, Global, Räume, Privat, Profil sowie Global im hellen Theme
- ECLIPSE (visuelle Regression, `eclipse.spec.ts`): Pixelproben belegen die Klingenform und das Metall der Senden-Taste. Außerdem geprüft: Zustände deaktiviert/bereit/sendet, Lichtkante heller als das Panel, wandernder Navigationsmarker und wandernde Filterplatte, Eingabefeld über der Navigation.
- Zitat einer gelöschten Nachricht zeigt „Gelöschte Nachricht“ statt des alten Texts (durch den Global-Test aufgedeckt und behoben).
- Last (Desktop): Szenario 5.000 Personen, 50/s und Burst 100/s → gemessene Verarbeitung > 10/s, höchstens 320 DOM-Zeilen, Eingabe reagiert < 1,5 s

### Visuelle Prüfung

Manuelle Sichtprüfung von Screenshots bei 320 × 640, 390 × 844, 768 × 1024 und 1440 × 900 (dunkle und helle Themes, alle Hauptbereiche, Sheets, Council, Demo Studio). Dabei gefundene und behobene Fehler u. a.: abgeschnittene Segment-Steuerungen, überlappende Lesemodus-Taste, wiederholte Namenszeilen in 1:1-Chats, verschobene Avatar-Initialen, zu geringer Kontrast von Metatexten, verlorene Sitzung nach Reload (Persistenz wurde durch Debounce nie geschrieben).

Doku-Screenshots: `node scripts/screenshots.mjs` gegen `npm run preview`.

### Redesign-QA (19.12.2026)

- Vorher-Nachher-Aufnahmen mit `node scripts/audit.mjs <ordner>` bei 320, 375, 390, 412, 768 und 1440 px. Abgedeckt: alle sechs Themes, Classic, Compact und Comfort, Aktions-Sheet, Profil-Sheet, Filter, Erwähnung, Räume, Privat, 1:1-Chat, Profil, Council, Demo Studio und Jugendbereich. Ergebnis: keine Seitenfehler.
- Farbkontrast (axe `color-contrast`) in allen sechs Themes auf Global, Räume, Privat und Profil: keine Befunde.
- Dabei behoben: Rank-Haarlinie saß neben statt auf der geschliffenen Kante; abgeschnittene Lesemodus-Taste auf dem Desktop; „simuliert“ wurde bei 320 px abgeschnitten (dort wird es jetzt ausgeblendet, die Demo-Leiste bleibt); Autorenspalte in Compact war vertikal versetzt; verzögerte Einblendungen ignorierten reduzierte Bewegung; im 1:1-Chat wiederholte sich die Rank-Linie an jeder Blase.

### ECLIPSE-QA (19.12.2026)

- Mehrere Vergleichsdurchgänge: echte App bei 390 × 844 neben der Referenz, jeweils mit Korrekturen.
  - Ausrichtung des Hero
  - Proportionen von Titel, Zeilen, Filter, Eingabe und Navigation
  - grauer Schleier im Eingabefeld
  - Größe, Material, Bürststrich und Lichtlauf der Klinge
  - Stärke des Flares
  - Schriftdichte
- Weitere Prüfungen:
  - Breiten 320, 390, 412, 768 und 1440 px
  - Arctic Platinum und Jugendbereich
  - Räume-Liste, Raum-Chat, 1:1-Chat mobil und Desktop
  - Profil, Council, Willkommen, Aktions-Sheet
  - Tippen-Zustand
- Dabei behoben:
  - In 1:1-Chats wurde die Textspalte zusammengedrückt, und alte Blasen-Fasen sowie Rank-Leisten erschienen. Jetzt gibt es eigene ECLIPSE-Kapseln.
  - Der Platzhalter brach bei 320 px um.
  - Der Wortmarke fehlte eine zulässige Beschriftung (axe `aria-prohibited-attr`).
  - Die Lesemodus-Taste hatte in Arctic zu wenig Kontrast.
  - „simuliert“ wurde im kompakten Raumkopf abgeschnitten.
- Farbkontrast (axe) in allen sechs Themes auf Global, Räume, Privat und Profil: keine Befunde.
- Scroll-Leistung unter Last: siehe [eclipse.md](eclipse.md), Abschnitt 8.

### ECLIPSE-ULTRA-QA (19.12.2026)

- Fünf Vergleichsdurchgänge mit echten Screenshots, davon drei als Detailvergleich in 10 Regionen. Befunde und Verbesserungen je Durchgang: [eclipse-ultra.md](eclipse-ultra.md), Abschnitt 10.
- Breiten 320, 390, 412 px, Tablet 768 px, Desktop 1440 px; Arctic Platinum, Jugendbereich, Räume, Raum-Chat, Privat, 1:1-Chat, Profil, Council, Willkommen, Aktions-Sheet.
- Neue E2E-Tests:
  - Effektstufen Eco/Signature/Ultra (Attribut, Bloom aus bei Eco, Lichtlinie bleibt, Speicherung über Neuladen)
  - Navigation kehrt nach Verlassen eines fokussierten Eingabefelds zurück
- Angepasst: Die Lichtkanten-Prüfung misst jetzt am Eclipse-Punkt (x ≈ 236 von 400), wo der Glanzpunkt der neuen Kopfgeometrie sitzt.
- Beim Senden-Test fiel die wärmere Klinge mit Helligkeit 149 knapp unter die Schwelle 150. Die Klinge wurde aufgehellt; die Schwelle wurde nicht gesenkt.
- Farbkontrast (axe) in allen sechs Themes: keine Befunde.
- Leistung unter Last im direkten Vergleich mit v0.3.0: [eclipse-ultra.md](eclipse-ultra.md), Abschnitt 11.

## CI

Der Workflow `.github/workflows/deploy.yml` führt dieselben Schritte bei jedem Push auf `main` aus und veröffentlicht nur bei Erfolg auf den Branch `gh-pages`. Erster CI-Lauf auf GitHub (Run 50102602109): Prüf-Job mit Lint, Typecheck, Unit-Tests, Build und E2E grün; der damalige Deploy-Schritt über `actions/configure-pages` scheiterte, weil das Workflow-Token Pages nicht erstmalig aktivieren darf – daher die Umstellung auf den `gh-pages`-Branch.
