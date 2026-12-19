# ONYVIQ ECLIPSE ULTRA – Visual Fidelity & Luxury Upgrade (v0.4.0)

> **Historisches Dokument** (Designgeschichte bis v0.4.0). Seit v0.5.0 gelten drei Themes (OBSIDIAN, SAPHIR, PLATIN), die Effektstufen Ruhig und Lebendig und die Wortmarke ONYVIQ ohne Unterzeile; ECLIPSE ist nur noch der interne Name der Designsprache. Siehe [v0.5.md](v0.5.md).

ECLIPSE ULTRA baut auf [ECLIPSE (v0.3.0)](eclipse.md) auf. Es ist ein reines visuelles
Qualitäts-Upgrade. Es gibt eine einzige neue Einstellung: die Effektstufe (Eco, Signature, Ultra).
Der Stand v0.3.0 ist auf dem Branch `backup/v0.3.0-preview` gesichert.

Code:
- Marke: `src/design/Logo.tsx`
- Geometrie und Lichtebenen: `src/design/eclipse/Eclipse.tsx`
- Materialien und Lichtwerte: `src/design/eclipse.css`, Abschnitt „Material rendering“
- Signature-Effekte: `src/design/eclipse/fx.ts` und `fx.css`
- Flächen der übrigen Bildschirme: `src/design/eclipse/surfaces.css`
- Texturen: `src/design/eclipse/tex/*.png`, erzeugt mit `npm run textures`
- App-Icons: erzeugt mit `npm run icons` aus `assets/mark.svg`

## 1. Logo – der geteilte Diamant

Die Marke ist aus der Referenz rekonstruiert, als eigener Vektor auf einem 64er-Raster:
- Zwei Winkel greifen ineinander und bilden einen Diamanten mit offenem Kern.
- Der linke Winkel läuft oben in eine Nadel aus, der rechte unten.
- Jeder Schenkel ist in zwei Facetten geschliffen (außen/innen) und hat eine Mittelgrat-Linie.
- Das Licht kommt von oben links. Die steigende Nadel und die Außenfacette der fallenden Nadel sind hell. Der obere rechte und der untere linke Schenkel liegen im Schatten.
- Ebenen: Kontaktschatten und Bloom je Facette (der Kern bleibt dunkel), Facettenverläufe, Grate, Lichtkanten, Glanzpunkt.
- Kein Blitz und kein Zusatzstern.

Wortmarke:
- ONYVIQ in 22 px, weit gesperrt.
- ECLIPSE in 9,5 px, Laufweite 0,9 em, in Champagner, bündig unter ONYVIQ.

Die Marke ist überall dieselbe: Kopf, Willkommen (116 px), Favicon, App-Icons (192/512, maskable, Apple).

## 2. Geometrie mit einzeln steuerbaren Ebenen

`headerGeometry()` und `navGeometry()` liefern die Bézier-Pfade. `EclipseLightEdge` legt die Lichtkante aus getrennten Ebenen an. Jede Ebene hat eine eigene CSS-Variable für die Intensität:

| Ebene | Klasse | Steuerung |
|---|---|---|
| Äußere Silhouette / Panel | `ec-panel` | Füllung |
| Hintere Materialfläche | `ec-l-band`, `ec-mat` | `--ec-o-band`, `--ec-o-tex` |
| Bürststrich (Titan) | `ec-l-brush` | `--ec-o-brush` |
| Präzise Metallkante | `ec-l-metal` | `--ec-o-metal` |
| Feine Lichtlinie | `ec-l-line` | `--ec-o-line` |
| Lokale Glanzpunkte | `ec-l-glint` | `--ec-o-glint` |
| Diffuses Leuchten | `ec-l-bloom` | `--ec-o-bloom` |
| Kontaktschatten | `ec-l-contact` | `--ec-o-contact` |
| Titan-Schweif | `ec-l-sweep` | `--ec-o-sweep` |
| Mikrokorn | `ec-mat::after` | `--ec-o-grain` |

Die Kopfkante folgt der Referenz:
- links eine gerundete Schulter
- flach unter der Marke
- rechts abfallend in die Panelrundung

Ein Titan-Schweif kreuzt die Kante am „Eclipse-Punkt“ (x ≈ 236 von 400). Dort sitzt der warme Glanzpunkt, die Lichtquelle des Kopfs. Die Navigationskante spiegelt das unten links. `EclipseArc` überträgt dieselbe Geometrie auf den Willkommensbildschirm.

## 3. Materialsystem

Alle Materialien sind CSS-Variablen in `eclipse.css`:

| Material | Variable |
|---|---|
| Obsidian Glass | `--ec-mat-obsidian-glass` |
| Brushed Black Titanium | `--ec-tex-brush` mit `ec-mat--titanium` |
| Champagne Titanium | `--ec-mat-champagne` |
| Satin Platinum | `--ec-mat-platinum` (Arctic) |
| Dark Graphite | `--ec-mat-graphite` |
| Precision Metallic Edge | `--ec-edge-precision` |
| Ambient Reflection | `--ec-ambient` |
| Micro Grain | `--ec-tex-grain` |
| Specular Highlight | `--ec-specular` |
| Contact Shadow | `--ec-contact` |

Die Bürstung ist fein und diagonal, ausgerichtet auf die Kurve:
- Kopf −20°
- Senden-Klinge −36°

Die Texturen sind als kachelbare PNG gebacken (10 kB und 21 kB). Prozedurale SVG-Filter würden bei jedem Neuzeichnen neu gerastert.

## 4. Lichtsystem

`lightStops(at, spread, floor)` verteilt das Licht entlang einer Kurve gaußförmig. Jede Kante hat dadurch einen nachvollziehbaren Ursprung:
- Kopf: Eclipse-Punkt
- Navigation: unten links
- Klinge: Kamm und Nase

Gerichtetes Licht kommt immer von oben links. Bloom gibt es nur auf Kanten, nicht auf Flächen. Die Tiefenschatten sind auf das Panel beschnitten.

Der Lichtlauf `ec-l-wave` läuft einmal beim Öffnen, nicht dauerhaft.

## 5. Signature-Effekte

`playFx(el, kind)` setzt eine Klasse für 900 ms. Die Effekte werden übersprungen bei Eco und bei reduzierter Bewegung. Die Stärke folgt `--fx-i`: Eco 0, Signature 0,7, Ultra 1.

| Effekt | Wo |
|---|---|
| Champagne Sweep | Primärtasten, Filter, Navigation (beim Antippen) |
| Signature Pulse | Reaktion auf fremde Nachricht, Rang-Sigille beim Öffnen des Profils |
| Precision Feedback / Confirm | Toasts (Bestätigungsring) |
| Diamond Glints | Filterplatte, Kopf, Navigation (statisch) |
| Micro Sparkles | nur Ultra: Marke und Filterplatte, höchstens 3× im Abstand von 11 s, danach Ruhe |
| Material Response | `:active`-Helligkeit auf Filter und Navigation |
| Eclipse Sweep | Lichtlauf entlang der Kante beim Öffnen |

Es gibt keine Partikel im Nachrichtenbereich und kein Dauerblinken.

## 6. Senden-Klinge 2.0

Form, Größe und Position sind unverändert: dieselben Pfade wie in v0.3.0, kein Skalieren beim Drücken. Neu:
- wärmeres Champagner-Titan
- feine Bürstung (−36°)
- innere Fase
- kupferne Kantenbrechung unter dem Rand
- drei Glanzpunkte (Kamm, Nase, Kehle)

Beim Drücken wandert der Glanz 3 px. Beim erfolgreichen Senden:
- läuft ein Lichtimpuls einmal entlang der Eingabekante (`composer__pulse`)
- glänzt die Klinge auf

In Arctic ist die Klinge Satin-Platin.

## 7. Ranks und Profile

Jeder Rang hat ein eigenes Sigill aus der Formensprache des geteilten Diamanten, mit eigenem Material:

| Rang | Sigill und Material |
|---|---|
| Member | Graphit-Kontur in der Themefarbe |
| Regular | gebürsteter Stahl, Kern dunkel |
| Insider | Saphir im Brillantschliff |
| Ambassador | Smaragd-Siegel mit graviertem Diamant |
| Elite | Champagner-Wappen mit Flügeln |
| Legacy | Eclipse-Folie: Diamant im Ring mit Lichtpunkt |

Keine Emoji-Kronen. Die Sigille sind statische SVG-Bilder: ein dekodiertes Bild je Rang für alle Zeilen.

Profilrahmen sind Medaillons:
- Obsidian-Fläche, getönt mit der Personafarbe
- graviertes Monogramm
- konischer Metallrand je Rang
- Lichtpunkt

Beim Öffnen eines Profils läuft einmal eine kurze Freischalt-Animation (Lichtlauf über das Rangschild, Puls des Sigills), außer in Eco.

Offizielle Rollen bleiben gravierte neutrale Schilder in Versalien und damit klar getrennt von kosmetischen Ranks.

**Porträts:** Es wurden keine synthetischen Demo-Porträts erzeugt. In dieser Umgebung steht kein Bildgenerator zur Verfügung, und Fotos realer Personen sind ausgeschlossen. Die Monogramm-Medaillons sind daher die Darstellung.

## 8. Einheitliche Sprache auf allen Bildschirmen

Diese Bildschirme nutzen dieselben Flächen (`surfaces.css`):
- Willkommen
- Räume
- Privat
- Profil
- Einstellungen
- Sheets und Dialoge
- Filter
- Menüs
- Toasts
- Council

Die Flächen:
- Obsidian-Glas mit Präzisionskante oben
- Graphit-Abschnitte mit Mikrokorn
- Champagner-Titan für Primärtasten und aktive Segmente
- Überschriften in der UI-Schrift (Gewicht 330)

Die Serifenschrift bleibt dem Claim „Connect Beyond.“ vorbehalten.

## 9. Effektstufen

Einstellung unter Profil → Darstellung → Effektstufe, gespeichert lokal. Wirkt über `html[data-fx]`.

| Stufe | Wirkung |
|---|---|
| Eco | Kein Bloom, kein Bürststrich-Overlay, kein Korn, schwächere Glanzpunkte, keine Signature-Effekte, kein Lichtlauf. Für ältere Geräte und Akku. |
| Signature (Standard) | Ausgewogen: alle statischen Lichtebenen, kurze Effekte bei Interaktion. |
| Ultra | Volle Textur und volles Korn, maximale Glanzpunkte, seltene Micro Sparkles. |

Reduzierte Bewegung (System oder App) schaltet in jeder Stufe alle Bewegungen ab.

## 10. Visuelle Prüfung – Durchgänge

Verglichen wurden echte Screenshots (Playwright, 390 × 844, 3-fach) neben Ausschnitten der Referenz. Die Detailvergleiche decken 10 Regionen ab: Logo, Header, Lichtkanten, Materialoberflächen, Filterleiste, Nachrichten, Eingabefeld, Senden-Button, Navigation, Gesamteindruck. Werkzeug: `scripts/.tmp/details.mjs`, lokal und nicht im Repo, weil es die Referenzdatei braucht.

| Durchgang | Befund | Verbesserung |
|---|---|---|
| 1 – Gesamtbild nach Neubau der Geometrie | Bürstung grob und streifig, Glanzpunkt am Eclipse-Punkt zu schwach. Das Logo wirkte flach, der Kern bräunlich, weil Bloom und Schatten die ganze Kontur füllten. | Bürstung feiner, Texturstärke 0,26. Glanzpunkt 240 × 60 mit drei warmen Schichten. Bloom und Schatten je Facette, der Kern bleibt schwarz. Facettenkontrast zweimal nachgeschärft. |
| 2 – Logo-Detail und Filter | Der Filter war zerschoben: ein Effekt überschrieb die Position der Metallplatte. Der Navigations-Glanzpunkt zeigte ein hartes Rechteck. | Effektklassen setzen keine Position mehr. Der Navigations-Glanzpunkt hat eigene, passend große Verläufe. |
| 3 – Detailvergleich, 10 Regionen | Senden-Klinge blass und grau-beige statt Champagner. Navigationskörper zu braun, Bürstung dort zu sichtbar. | Klinge mit wärmerem Verlauf (Rosé-Champagner bis Bronze). Navigation dunkler: weniger Glow, Material mit Deckkraft 0,6. |
| 4 – alle Bildschirme und Arctic | In Arctic waren die Monogramme kaum lesbar (heller Text auf heller Fläche), die Klinge wirkte bronzefarben. Fehler: Wer einen Chat mit fokussiertem Eingabefeld verließ, verlor die Navigation. | Porzellan-Medaillon mit dunkel graviertem Monogramm. Klinge in Arctic als Satin-Platin. Tippen-Zustand wird beim Verlassen zurückgesetzt, mit eigenem E2E-Test. |
| 5 – Gesamtbild und Leistung | Unter 50 Nachrichten/s zeichnete v0.4 rund 30–70 % mehr als v0.3.0. Ursache: Medaillons und Verlaufs-Sigille in allen 90 gerenderten Zeilen. | Sigille als gemeinsame Bilder, Monogramm ohne Filter, Texturen gebacken, Zeilen außerhalb des Sichtfelds mit `content-visibility: auto`. Das Bild bleibt gleich, und v0.4 zeichnet jetzt weniger als v0.3.0 (siehe 11). |

## 11. Leistung

Messung: Pixel 7 emuliert, CPU 4-fach gedrosselt, 5.000-Personen-Szenario, Mittel aus 3 Läufen, beide Stände lokal gebaut:

| Stand | Last | Zeichnen | lange Frames | p95 je Frame |
|---|---|---|---|---|
| v0.3.0 | ohne Zufluss | 1.393 ms | 22 | 100 ms |
| v0.4.0 Signature | ohne Zufluss | 305 ms | 10 | 60 ms |
| v0.3.0 | 50 Nachrichten/s | 4.408 ms | 71 | 155 ms |
| v0.4.0 Signature | 50 Nachrichten/s | 1.096 ms | 46 | 105 ms |

Die Messungen schwanken stark (± 30 %). Eco und Ultra lagen in Einzelläufen im selben Bereich.

Die Scroll-Verankerung bleibt beim Zurückblättern unter Last stabil: 0 px Versatz, geprüft bei 400–2.600 px Abstand.

## 12. Ehrliche Abweichungen

- **Porträts:** Die Referenz zeigt Fotoavatare. Die App zeigt Monogramm-Medaillons (siehe 7).
- **Licht:** Der Flare der Referenz ist gerendertes Fotolicht. Die App baut ihn aus Vektor- und CSS-Ebenen nach: etwas weicher, dafür ruhig und leistungsfähig.
- **Dichte:** Die Referenz setzt kleiner. Die App bleibt bei 14/16 px für Lesbarkeit.
- **Kopf:** Er hat drei Symbole statt zwei, weil der Filter mit Aktiv-Zähler Pflicht ist.
- **Zahlen und Namen:** Sie stammen aus dem fiktiven Demo-Szenario, nicht aus dem Mockup.
