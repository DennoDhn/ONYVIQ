# Design-DNA

**Haltung:** ruhig, hochwertig, dunkel, präzise. Luxus entsteht durch Zurückhaltung, Material und Typografie – nicht durch Neon, Glassmorphismus oder Effekte.

## Farben (Obsidian Gold, Standard)

| Token | Wert | Einsatz |
|---|---|---|
| Obsidian | `#090B0E` | Grund |
| Graphite | `#171A20` | Flächen |
| Champagne Gold | `#D6BC8B` | Akzent, Marke, aktive Zustände |
| Platinum | `#F2F1EE` | Primärtext |
| Emerald | `#369F7C` | Positiv, online |
| Burgundy | `#782F43` | Kritisch, gesperrt |

Sechs Themes über `data-theme`: Obsidian Gold, Midnight Sapphire, Royal Emerald, Crimson Noir, Arctic Platinum (hell), Amethyst. Alle Text-Tokens erfüllen WCAG AA (≥ 4,5 : 1) auf ihren Flächen; automatisiert mit axe geprüft (Dunkel- und Hell-Theme).

## Typografie

- Inter (variabel) für Interface und Chat, tabellarische Ziffern für Zeiten und Zahlen.
- Instrument Serif nur für große Seitentitel und die Marke.
- Beide lokal eingebunden (keine externen Font-CDNs).

## Formen und Bewegung

- Radien 6–22 px, Blasen 18 px mit gerichteter Ecke.
- Schatten tief und weich, Linien mit geringer Deckkraft, leichte Körnung als Material.
- Bewegung kurz (120–280 ms), nur für Bedeutung (Eingang, Sheet, Reaktion). `prefers-reduced-motion` und Profil-Einstellung schalten sie ab.

## Marke

Bildmarke: offener Orbit mit facettiertem Kern und einem austretenden Funken – „Connect Beyond“. Eigene Zeichnung (`assets/mark.svg`), daraus Favicon, App-Icons und maskierbares Icon.

## Mobile First

Navigation unten mit vier Zielen (Global, Räume, Privat, Profil), ab 900 px seitliche Leiste, ab 1280 px Kontextspalte. Sheets unten auf Mobilgeräten, rechts auf großen Bildschirmen. Sichere Bereiche (`env(safe-area-inset-*)`) und virtuelle Tastatur (`interactive-widget=resizes-content`) berücksichtigt. Geprüft bei 320, 390, 768 und 1440 px.
