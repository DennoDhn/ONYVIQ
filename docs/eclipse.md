# ONYVIQ ECLIPSE – Designsystem (v0.3.0, erweitert in v0.4.0: [ECLIPSE ULTRA](eclipse-ultra.md))

> **Historisches Dokument** (Designgeschichte bis v0.4.0). Seit v0.5.0 gelten drei Themes (OBSIDIAN, SAPHIR, PLATIN), die Effektstufen Ruhig und Lebendig und die Wortmarke ONYVIQ ohne Unterzeile; ECLIPSE ist nur noch der interne Name der Designsprache. Siehe [v0.5.md](v0.5.md).

Grundlage ist das verbindliche ECLIPSE-Mockup (mobiler Global Chat). Es wurde
nicht als Bild eingebunden. Jede Form ist als echte, bedienbare Oberfläche
nachgebaut: SVG-Pfade mit Bézier-Kurven, Clip-Pfade, Verläufe, Muster und
Pseudo-Elemente.

Code:
- Komponenten: `src/design/eclipse/Eclipse.tsx`
- Materialien, Kurven und Bewegung: `src/design/eclipse.css`, zuletzt geladen

## 1. Ebenen und Aufbau (mobil, von oben nach unten)

| Ebene | Umsetzung |
|---|---|
| Rahmen (Header und Navigation) | Material „brushed dark titanium“: dunkler Verlauf, feiner Bürststrich, gerichtetes Bronzelicht. Im Kopf kommt das Licht von oben rechts, in der Navigation von unten links. |
| Panel (Chatfläche) | Obsidian `--ec-panel`. Die Kopfkante ist ein SVG-Pfad mit zwei kubischen Bézier-Segmenten: Sie steigt von links zur rechten Schulter und fällt dann ab. Das Panel ist darunter geschlossen. |
| Lichtkante | `EclipseLightEdge`: Schattenlinie, weich gezeichneter Bloom und Haarlinie mit Verlauf. Die Kante liegt direkt auf der Kurve (`vector-effect: non-scaling-stroke`, Höhe per ResizeObserver). Am hellsten ist sie an der Schulter, dazu ein dezenter Flare. Eine auslaufende Haarlinie führt das Licht an der rechten Panelseite weiter. |
| Navigation | `EclipseNavEdge`: spiegelbildliche Kurve (diagonale Symmetrie zum Kopf). Das Licht ist unten links am hellsten. Der aktive Punkt hat ein wanderndes Lichtfeld (`--i`, Federkurve) und ein Champagner-Etikett. |

## 2. Komponenten

| Komponente | Zweck |
|---|---|
| `EclipseHeader` | Kopf mit Panelkurve, Lichtkante, Flare und Swooshes. Mit Inhalt als Hero (Global Chat), ohne Inhalt kompakt (Räume-Chat, 1:1, Listen „Räume“ und „Privat“). |
| `EclipseLightEdge` | Lichtkante entlang eines beliebigen Pfads, Lichtrichtung `left` oder `right`. |
| `EclipseNavEdge` | Kurvige Oberkante der unteren Navigation. |
| `EclipseWordmark` | „ONYVIQ“ weit gesperrt, darunter „ECLIPSE“. |
| `EclipseSegmented` | Schnellfilter: Rille mit gleitender Champagner-Metallplatte, Radiogruppe für Screenreader. |
| `EclipseSendButton` | Signatur-Senden-Klinge (siehe 3). |
| `LogoMark` (`src/design/Logo.tsx`) | Facettierter Blitz mit Fase, Schattenfacetten und Funken; daraus Favicon und App-Icons. |

Die Namensvorschläge aus dem Auftrag sind so abgebildet:
- `EclipseSurface` ist `PanelShape`.
- `EclipseFilter` ist `EclipseSegmented`.
- `EclipseRankIndicator` sind die Rank-Lichtleiste und die neuen Sigillen.
- `EclipseReaction` und `EclipseDialog` sind Stilschichten in `eclipse.css` über den bestehenden, getesteten Komponenten.
- `EclipseProfileFrame` sind die runden Avatarrahmen.

Die Logik wurde dafür nicht doppelt gebaut.

## 3. ECLIPSE Signature Send Button

- **Form:** asymmetrische Klinge, viewBox 128 × 50.
  - Ein langer, flacher Fuß läuft aus dem Eingabefeld heraus.
  - Darauf folgt eine S-Kurve, die zur Oberkante aufsteigt, und eine runde Nase (Bogen r = 23,8).
  - Die Klinge ist kein Rechteck, Kreis oder Pill.
  - Trefferfläche: 84 × 50 px. Der dekorative Fuß ist `pointer-events: none`.
- **Material:** Kupfer-Champagner-Titan. Dazu gehören:
  - ein sechsstufiger Verlauf
  - ein diagonaler Bürststrich als feines SVG-Muster
  - ein Glanzlicht und eine helle Kante (Rim)
  - ein versetzter Schatten
  - ein kupferner Lichtlauf, der der Kurve folgt und ins Feld übergeht
  - ein dunkles, gefaltetes Papierflieger-Symbol
- **Zustände:**
  - Ruhe: gedämpftes Metall.
  - Bereit (Text vorhanden): voller Glanz und Bloom.
  - Hover: leicht heller.
  - Touch/aktiv: Skalierung 0,965 und Lichtlauf.
  - Deaktiviert: entsättigt.
  - Senden: einmaliger Lichtlauf, das Symbol fliegt, kurzer Puls (620 ms).
  - Tastaturfokus: Ring auf der Kante.
  - Bearbeiten: Häkchen statt Flieger.
  - Reduzierte Bewegung: keine Bewegung, nur Zustandsfarben.

## 4. Global Chat

- Kompakte Zeilen, kein Blasenkörper:
  - runder Avatar (40 px) mit Online-Punkt
  - Kopfzeile in dieser Reihenfolge: Rank-Sigille, Nick (650), Zeit (dezent), Status, Titel
  - Text 14 px
  - Haarlinie zwischen Autoren
- Rank-Akzent: eine Lichtleiste am linken Panelrand (Insider blau, Ambassador grün, Elite orange-gold, Legacy Folie).
- Eigene Nachrichten und Erwähnungen bekommen einen leisen Verlauf. Erwähnungen erscheinen als Kapsel mit Lichtkante. Antworten zeigen eine gerahmte Zitatkarte mit „Antwort auf …“.
- Reaktionen: Kapseln mit Champagner-Haarlinie.
- Systemhinweise: eine ruhige, zentrierte Zeile.
- Nur Text und Emoji; im Global Chat gibt es keinen Anhang-Button (durch E2E geprüft).
- Privat (1:1): keine Global-Zeilen, sondern ruhige Kapseln. Das Gegenüber erscheint in Satin-Graphit, eigene Nachrichten in champagner getöntem Obsidian.

## 5. Mobile First

- Auf Handys gibt es im Global Chat keine Demo-Leiste. Der Demo-Hinweis bleibt in der Subline („Demo • 21 online“), im Willkommensbildschirm und im Menü „Mehr“ → Demo Studio.
- Sichere Bereiche und `interactive-widget=resizes-content` sind berücksichtigt. Beim Tippen klappt der Hero ein, damit das Eingabefeld über der Tastatur bleibt.
- Das Eingabefeld hat mindestens 16 px Schrift (kein Zoom unter iOS). Bei ≤ 360 px wird der Platzhalter auf „Nachricht …“ gekürzt.
- Tablet: Der Schnellfilter ist höchstens 520 px breit. Desktop: Seitenleiste und Kontextspalte bleiben, der ECLIPSE-Kopf sitzt im Chatpanel.

## 6. Themes

Alle sechs Themes erben die ECLIPSE-Geometrie. Die Tokens `--ec-light`, `--ec-bronze`, `--ec-panel`, `--ec-frame` usw. kommen pro Theme. Arctic Platinum (hell) verwendet entsättigtes Metall, Multiply statt Screen und helle Kapseln. Der Farbkontrast wurde mit axe in allen sechs Themes geprüft.

## 7. Abgleich mit der Referenz – ehrlich

**Exakt bzw. sehr nah umgesetzt**
- Aufbau des Bildschirms: Logo-Zeile, kurvige Kopfkante mit Licht an der Schulter, Titel „Global Chat“, Subline, dreiteiliger Schnellfilter mit Metallplatte, Zeilen-Chat, Kapsel-Eingabe mit Klinge, kurvige Navigation mit Licht unten links, aktives „Global“ in Champagner
- Die Senden-Klinge als eigenständige, metallische, asymmetrische Form
- Runde Avatare, Rank-Lichtleisten links, Rank-Symbole vor dem Nick, Reaktionskapseln, Zitatkarte, Erwähnungskapsel
- Wortmarke ONYVIQ/ECLIPSE, Navigationsziele und -symbole

**Bewusste oder technisch bedingte Abweichungen**
- **Fotoavatare:** Die Referenz zeigt Porträtfotos. Die Demo zeigt Monogramm-Avatare, weil die Vorgaben keine echten Personen und keine Stockfotos erlauben.
- **Zahlen und Inhalte:** „1.248 online“, die Nicks und die Texte der Referenz sind Mockup-Text. Die App zeigt die Werte des laufenden Demo-Szenarios (z. B. „21 online“) und fiktive Personas. Wie viele Ranks und Reaktionen zu sehen sind, hängt vom simulierten Verlauf ab.
- **Schriftdichte:** Die Referenz setzt sehr klein und dicht. Die App bleibt für die Lesbarkeit auf echten Geräten etwas größer: Text 14 px, Eingabe 16 px.
- **Gerätedetails:** Telefonrahmen, Uhrzeit, Akku und Home-Indikator gehören nicht zur App und sind nicht nachgebaut.
- **Licht:** Der Flare der Referenz ist ein gerendertes Fotolicht. In der App ist es ein CSS/SVG-Licht: weicher, ohne Dauerbewegung, damit es ruhig bleibt und performant ist.
- **Panelrahmen:** Die seitlichen Rahmenbänder der Referenz sind nur als auslaufende Lichtlinie am rechten Rand angedeutet. Ein echtes Inset-Panel würde auf 320 px zu viel Breite kosten.
- **Suche:** Die Referenz zeigt zwei Symbole im Kopf (Suche, Mehr). Die App zeigt drei, weil der Filter mit Aktiv-Zähler eine Pflichtfunktion ist.

## 8. Qualitätssicherung

- `tests/e2e/eclipse.spec.ts` – pixelbasierte, geräteunabhängige Regressionstests:
  - Die Klinge ist innen hell und warmes Metall, die Ecken sind offen. Ein Rechteck oder eine Pill würde daran scheitern.
  - Die Kontur ist ein Bézier- und Bogenpfad.
  - Zustände: deaktiviert, bereit, sendet.
  - Die Lichtkante ist an der Schulter messbar heller als das Panel.
  - Der aktive Navigationsmarker wandert, die Filterplatte wandert.
  - Das Eingabefeld liegt immer über der Navigation.
- Scroll-Leistung (Pixel 7, 5.000-Personen-Szenario):
  - 50 Nachrichten/s bei normaler CPU: p95 16,7 ms je Frame, keine langen Frames.
  - Bei 4-fach gedrosselter CPU im direkten Vergleich mit v0.2.0: gleich oder besser.
    - ECLIPSE: p95 117 ms, max. 183 ms
    - v0.2.0: p95 133 ms, max. 250 ms
  - Der DOM bleibt begrenzt: in der Messung 90 Zeilen, Obergrenze 320.
