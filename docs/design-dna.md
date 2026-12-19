# Design-DNA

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

- Geometrie „Facet“: Oktogone für Marke, Avatare, Raum-Embleme und die Senden-Taste. Die Gruppen-Ecke der Chatblase ist geschliffen.
- Radien und Fasung kommen pro Theme aus Tokens (`--r-bubble`, `--bevel`, `--r-card`, `--r-control`), z. B. Obsidian Gold 16/11/14/12 px.
- Licht: eine Quelle pro Theme (`--atmosphere`), obere Kantenlichter (`--edge-hi`), leichte Körnung. Glas nur in Bedienleisten.
- Bewegung 120–560 ms, nur mit Bedeutung (Senden, Reaktion, Sheet, Statuswechsel, Theme-Wechsel, Logo). Kein Dauerblinken. Reduzierte Bewegung setzt alle Dauern und Verzögerungen auf null.

## Identität

- **Rank:** farbige Facetten-Sigille plus Rahmenmaterial; sechs Stufen von Member bis Legacy. Legacy ist erkennbar (Folie, langsam drehender Rahmen im Profil), dominiert aber nicht.
- **Titel:** kursive Instrument Serif, rein kosmetisch.
- **Offizielle Funktion:** neutrale, gravierte Plakette in Versalien. Sie wird nie mit Kosmetik vermischt.

## Marke

Bildmarke: Oktogon-Ring, an einer Facette geöffnet, mit Kern und austretendem Funken. Sie ist auch als 16-px-Favicon erkennbar. Eigene Zeichnung (`assets/mark.svg`), daraus Favicon, App-Icons und maskierbares Icon (`npm run icons`).

## Mobile First

Navigation unten mit vier Zielen (Global, Räume, Privat, Profil), ab 900 px seitliche Leiste, ab 1280 px Kontextspalte. Sheets unten auf Mobilgeräten, rechts auf großen Bildschirmen. Sichere Bereiche (`env(safe-area-inset-*)`) und virtuelle Tastatur (`interactive-widget=resizes-content`) berücksichtigt. Geprüft bei 320, 390, 768 und 1440 px.
