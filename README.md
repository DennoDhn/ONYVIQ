# ONYVIQ

**Connect Beyond.** – Entwicklungsvorschau einer hochwertigen, mobilen Community-Plattform mit großem Global Chat, Räumen, privaten Nachrichten und einem Council-Arbeitsbereich.

> **Wichtig:** Dies ist eine **öffentliche Demo-Vorschau**. Alle Personen, Nachrichten, Fälle und Zahlen sind fiktiv und werden ausschließlich lokal im Browser simuliert. Es gibt kein Backend, keine echten Konten, keine echte Altersprüfung und keine echte Moderation. Name und Marke „ONYVIQ“ sind vorbehaltlich rechtlicher Prüfung.

| Mobil · Global | Mobil · Privat | Mobil · Council |
|---|---|---|
| ![Global Chat mobil](docs/screenshots/mobile-global.png) | ![Private Nachrichten mobil](docs/screenshots/mobile-private.png) | ![Council mobil](docs/screenshots/mobile-council.png) |

![Global Chat Desktop](docs/screenshots/desktop-global.png)

## Was die Vorschau zeigt

- **Global Chat** (Priorität): nur Text und Emojis, Antworten mit Zitat, Erwähnungen mit Autovervollständigung, eigene Nachrichten bearbeiten/löschen, fünf Reaktionen (Gefällt mir, Sympathisch, Lustig, Hilfreich, Respekt), Suche mit Sprung zur Nachricht, privat gespeicherte Nachrichten, Profilkarte (Kontaktanfrage, Stumm, Blockieren, Melden), Interessen- und Personenfilter mit Indikator und Reset, Ansichten Classic/Compact/Comfort, begrenzte Liste mit Nachladen, Follow-Modus mit „neue Nachrichten“-Hinweis, Lesemodus, Slow Mode, Burst-Limit, Spam-Prüfungen.
- **Altersbereiche** 14–17 und 18+ strikt getrennt (eigene Chats, Räume, Fälle). Jugendbereich: keine privaten Kontakte, kein Flirt, keine Reputation.
- **Privat**: Gespräche erst nach angenommener Anfrage; Bilder nur in privaten Erwachsenen-Chats, mit geschützter Vorschau und ausschließlich lokalen, fiktiven Demo-Illustrationen.
- **Räume**: Lounges, Themenräume, Favoriten, Raumvorschläge, Community-Abende.
- **Council** (nur für berechtigte Demo-Rollen): Meldungen mit Fallstatus, Audit (simuliert, nicht unveränderlich), Rechte-Matrix mit Richtlinien-Proben, Betriebsübersicht mit klar gekennzeichneten Beispielwerten.
- **Demo Studio**: Personas wechseln, Szenarien (ruhig, 20, 500, 5.000 Personen), Lasttests 1/10/25/50 pro Sekunde und Burst 100/s – konfigurierte und gemessene Werte getrennt angezeigt; Offline- und Fehler-Simulation.
- **Design „ECLIPSE ULTRA“** (v0.4.0, siehe [docs/eclipse-ultra.md](docs/eclipse-ultra.md) und [docs/eclipse.md](docs/eclipse.md)): rekonstruierte Marke (geteilter Diamant), Materialsystem (Obsidian-Glas, Titan gebürstet, Champagner-Titan, Satin-Platin), Lichtkanten aus einzeln steuerbaren Ebenen, Signature-Effekte mit drei Effektstufen (Eco, Signature, Ultra), Rang-Sigille mit eigenem Material; kurvige Titan-Rahmen mit Lichtkante für Kopf und Navigation, Champagner-Titan-Senden-Klinge, Schnellfilter mit Metallplatte, kompakte Chatzeilen mit Rank-Lichtleisten; eigenes Token-System, sechs Themes (Obsidian Gold, Midnight Sapphire, Royal Emerald, Crimson Noir, Arctic Platinum hell, Amethyst), Schriftgröße, reduzierte Bewegung, lokale Schriften.
- **PWA**: Manifest, maskierbares Icon, Service Worker mit Update-Hinweis, Installationshilfe für iOS/Android/Desktop.

## Entwicklung

Voraussetzung: Node.js 22+.

```bash
npm ci            # Abhängigkeiten exakt nach Lockfile
npm run dev       # Entwicklungsserver
npm run lint      # ESLint
npm run typecheck # TypeScript strict
npm test          # Unit-Tests (Vitest)
npm run build     # Produktionsbuild nach dist/
npm run preview   # Build lokal auf http://localhost:4173 ansehen
npm run e2e       # Playwright E2E inkl. axe-Barrierefreiheitsprüfung (startet preview selbst)
```

Weitere Skripte: `npm run icons` (PNG-Icons aus der Marke rendern), `node scripts/screenshots.mjs` (Doku-Screenshots von laufendem Preview).

## Deployment

Live-Vorschau: **https://dennodhn.github.io/ONYVIQ/**

GitHub Actions (`.github/workflows/deploy.yml`) installiert per `npm ci`, führt Lint, Typecheck, Unit-Tests, Build und E2E-Tests aus. Nur wenn alles grün ist, wird `dist/` als normaler Commit auf den Branch `gh-pages` gelegt, den GitHub Pages ausliefert. Rechte: Prüf-Job `contents: read`, Deploy-Job `contents: write`. Es werden keine Secrets benötigt.

Die App nutzt Hash-Routing und relative Pfade (`base: './'`), funktioniert daher unter jedem Pages-Unterpfad und bei Reload/Deep-Links.

## Dokumentation

- [Architektur](docs/architecture.md)
- [Design-DNA](docs/design-dna.md)
- [Rechte-Matrix](docs/permission-matrix.md)
- [Demo-Modus](docs/demo-mode.md)
- [Testprotokoll](docs/test-protocol.md)
- [Funktionsstatus](docs/feature-status.md)
- [Live-Gates](docs/live-gates.md)
- [Bekannte Grenzen](docs/known-limitations.md)
- [Roadmap](docs/roadmap.md)
- [Asset-Lizenzen](assets/LICENSES.md)
