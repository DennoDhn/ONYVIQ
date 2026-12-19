# Design-DNA

> **Historisches Dokument** (Designgeschichte bis v0.4.0). Seit v0.5.0 gelten drei Themes (OBSIDIAN, SAPHIR, PLATIN), die Effektstufen Ruhig und Lebendig und die Wortmarke ONYVIQ ohne Unterzeile; ECLIPSE ist nur noch der interne Name der Designsprache. Siehe [v0.5.md](v0.5.md).

**Haltung:** ruhig, hochwertig, dunkel, präzise. Luxus entsteht durch Zurückhaltung, Material und Typografie – nicht durch Neon, Glassmorphismus oder Effekte.

## Farben (Obsidian Gold, Standard)

| Token | Wert | Einsatz |
|---|---|---|
| Obsidian | `#07080A` | Grund |
| Graphite | `#171A20` | Flächen |
| Champagne Gold | `#D8BF8E` | Akzent, Marke, aktive Zustände |
| Platinum | `#F2F1EE` | Primärtext |
| Emerald | `#369F7C` | Positiv, online |
| Burgundy | `#782F43` | Kritisch, gesperrt |

Sechs Themes über `data-theme`: Obsidian Gold, Midnight Sapphire, Royal Emerald, Crimson Noir, Arctic Platinum (hell), Amethyst. Alle Text-Tokens erfüllen WCAG AA (≥ 4,5 : 1) auf ihren Flächen. Automatisiert mit axe geprüft: in der E2E-Suite Obsidian Gold und Arctic Platinum, beim Redesign zusätzlich alle sechs Themes auf Global, Räume, Privat und Profil.

## Typografie

- Inter (variabel) für Interface und Chat, tabellarische Ziffern für Zeiten und Zahlen.
- Instrument Serif nur für große Seitentitel und die Marke.
- Beide lokal eingebunden (keine externen Font-CDNs).

## Formen und Bewegung

- Geometrie „ECLIPSE“ (seit v0.3.0, Details in [eclipse.md](eclipse.md)):
  - Kopf und Navigation sind kurvige Rahmen aus gebürstetem Titan mit einer Lichtkante, die der Kurve folgt. Im Kopf ist sie an der rechten Schulter am hellsten, in der Navigation unten links.
  - Die Senden-Taste ist eine asymmetrische Champagner-Titan-Klinge.
  - Avatare sind rund, der Schnellfilter hat eine gleitende Metallplatte.
- Die frühere Facetten-Geometrie (v0.2.0) lebt in Rank-Sigillen und Raum-Emblemen weiter.
- Bewegung 120–620 ms, nur mit Bedeutung (Senden-Lichtlauf, wandernder Navigationsmarker, Filterplatte, Reaktion, Sheet, Logo). Keine Daueranimation. Reduzierte Bewegung setzt alle Dauern und Verzögerungen auf null.

## Identität

- **Rank:** farbige Facetten-Sigille plus Rahmenmaterial; sechs Stufen von Member bis Legacy. Legacy ist erkennbar (Folie, langsam drehender Rahmen im Profil), dominiert aber nicht.
- **Titel:** kursive Instrument Serif, rein kosmetisch.
- **Offizielle Funktion:** neutrale, gravierte Plakette in Versalien. Sie wird nie mit Kosmetik vermischt.

## Marke

Bildmarke (ECLIPSE ULTRA, seit v0.4.0): der geteilte Diamant – zwei ineinandergreifende Winkel aus Champagner-Titan mit offenem Kern, oben und unten in Nadeln auslaufend, jeder Schenkel in zwei Facetten geschliffen, Licht von oben links (Details in [eclipse-ultra.md](eclipse-ultra.md)). Die Wortmarke ist „ONYVIQ“ weit gesperrt mit der Editionszeile „ECLIPSE“. Die Bildmarke ist auch als 16-px-Favicon erkennbar. Eigene Zeichnung (`src/design/Logo.tsx`, exportiert nach `assets/mark.svg`), daraus Favicon, App-Icons und maskierbares Icon (`npm run icons`).

## Mobile First

Navigation unten mit vier Zielen (Global, Räume, Privat, Profil), ab 900 px seitliche Leiste, ab 1280 px Kontextspalte. Sheets unten auf Mobilgeräten, rechts auf großen Bildschirmen. Sichere Bereiche (`env(safe-area-inset-*)`) und virtuelle Tastatur (`interactive-widget=resizes-content`) berücksichtigt. Geprüft bei 320, 390, 768 und 1440 px.
