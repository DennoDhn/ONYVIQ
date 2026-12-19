# ONYVIQ

**Connect Beyond.** – Entwicklungsvorschau einer hochwertigen, mobilen Community-Plattform für Erwachsene: großer Global Chat, Räume, private Nachrichten und ein Council-Arbeitsbereich für berechtigte Rollen.

> **Wichtig:** Dies ist eine **öffentliche, ausdrücklich gekennzeichnete Demo**. Es gibt keine echten Nutzerkonten und keinen echten Nachrichtenaustausch. Alle Personen, Nachrichten, Bilder, Fälle und Zahlen sind fiktiv und werden ausschließlich lokal im Browser simuliert. Es gibt kein Backend, keine Altersverifikation und keine echte Moderation. Name und Marke „ONYVIQ“ sind vorbehaltlich rechtlicher Prüfung.

| OBSIDIAN | SAPHIR | PLATIN |
|---|---|---|
| ![Global Chat im Theme Obsidian](docs/screenshots/mobile-global.png) | ![Global Chat im Theme Saphir](docs/screenshots/mobile-saphir-global.png) | ![Global Chat im Theme Platin](docs/screenshots/mobile-platin-global.png) |

| Privat mit Bildzustimmung | Profil | Council |
|---|---|---|
| ![Private Nachrichten mobil](docs/screenshots/mobile-private.png) | ![Profil mobil](docs/screenshots/mobile-profile.png) | ![Council mobil](docs/screenshots/mobile-council.png) |

![Global Chat Desktop](docs/screenshots/desktop-global.png)

## Was die Vorschau zeigt (v0.5.0)

- **Nur für Erwachsene (18+).** Simulierte Registrierung mit Vorname, Nachname, Nickname, Geburtsdatum, E-Mail, Passwort, Bestätigung der Volljährigkeit und Zustimmung zu den Nutzungsbedingungen. Registrierungen mit einem angegebenen Alter unter 18 Jahren werden abgelehnt. Das Alter wird nicht technisch geprüft, und die App stellt die Selbstauskunft nie als geprüft dar. Es wird nichts versendet; lokal bleiben nur Nickname, Interessen und der Zeitpunkt der Bestätigung.
- **Global Chat** (Startansicht): nur Text und Emojis, Antworten mit Zitat, Erwähnungen, eigene Nachrichten bearbeiten und löschen, fünf Reaktionen, Suche mit Sprung, privat gespeicherte Nachrichten, Profilkarte (Kontaktanfrage, Stumm, Blockieren, Melden), Filter, Ansichten Classic/Compact/Comfort, begrenzte Liste mit Nachladen, Folgen mit „neue Nachrichten“-Hinweis, Slow Mode, Spam-Prüfungen.
- **Privat:** Gespräche erst nach angenommener Kontaktanfrage. Text, Emojis, Bilder, Antworten, Reaktionen, Archiv, Favoriten, Blockieren, Melden. Bilder nur nach Zustimmung der empfangenden Person und zuerst verdeckt (nur fiktive, lokale Demo-Bilder). Bilder und Kontaktanfragen lassen sich im Profil vollständig abschalten.
- **Räume:** Lounges, Themenräume, Favoriten, Rauminfo und Regeln, Community-Abende.
- **Profil:** Identitätskarte mit „Öffentlich“ und „Nie öffentlich“, Status, Interessen, Darstellung, Privatsphäre, Hinweise, Ranks (Member, Regular, Insider, Ambassador, Elite, Legacy, mit deutschen Erklärungen; Ranks verleihen keine Rechte).
- **Council** (nur für berechtigte Demo-Rollen): Meldungen mit Fallstatus (u. a. „Mutmaßlich minderjährig“), Audit (simuliert, nicht unveränderlich), Rechte-Matrix, Betrieb mit gekennzeichneten Beispielwerten. Besondere Rollen wirken nur nach gesonderter Rollenprüfung.
- **ONYVIQ Signal:** vorbereitet und per Feature-Flag ausgeblendet. Fiktive Einträge können nie als echte Meldung erscheinen; die Seite ist für Suchmaschinen gesperrt (`noindex`).
- **Design:** drei Themes **OBSIDIAN** (Haupttheme, Champagner-Titan), **SAPHIR** (Saphirglas, Platin) und **PLATIN** (Satinweiß, Aluminium); Effektstufen **Ruhig** (ohne Animation) und **Lebendig** (Mikroanimationen); reduzierte Bewegung, Schriftgröße, lokale Schriften. Wortmarke ONYVIQ mit offenem, facettiertem Diamanten. 16 synthetische Porträts nur für gekennzeichnete fiktive Personas, sonst Monogramme.
- **Demo Studio:** Personas wechseln, Szenarien (ruhig, 20, 500, 5.000 Personen), Lasttests bis 50/s und Burst 100/s, konfigurierte und gemessene Werte getrennt, Offline- und Fehler-Simulation.
- **PWA:** Manifest, Service Worker mit Update-Hinweis, Offline-Neustart, Installationshilfe.

Navigation: **Global · Räume · Privat · Profil** (mit freigeschaltetem Signal: Global · Signal · Räume · Privat · Profil).

Alle Änderungen dieser Version, Messwerte und offene Punkte: [docs/v0.5.md](docs/v0.5.md) · [CHANGELOG.md](CHANGELOG.md).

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

GitHub Actions (`.github/workflows/deploy.yml`) installiert per `npm ci` und führt Lint, Typecheck, Unit-Tests, Build und E2E-Tests aus. Nur wenn alles grün ist, wird `dist/` als normaler Commit auf den Branch `gh-pages` gelegt, den GitHub Pages ausliefert. Rechte: Prüf-Job `contents: read`, Deploy-Job `contents: write`. Es werden keine Secrets benötigt.

Die App nutzt Hash-Routing und relative Pfade (`base: './'`). Sie funktioniert daher unter jedem Pages-Unterpfad und bei Reload oder Deep-Links.

## Dokumentation

- [v0.5.0: Entscheidungen, Umsetzung, Prüfung](docs/v0.5.md)
- [Architektur](docs/architecture.md)
- [Rechte-Matrix](docs/permission-matrix.md)
- [Demo-Modus](docs/demo-mode.md)
- [Testprotokoll](docs/test-protocol.md)
- [Funktionsstatus](docs/feature-status.md)
- [Live-Gates](docs/live-gates.md)
- [Bekannte Grenzen](docs/known-limitations.md)
- [Roadmap](docs/roadmap.md)
- [Asset-Lizenzen](assets/LICENSES.md)
- Designgeschichte (intern): [Design-DNA](docs/design-dna.md), [ECLIPSE](docs/eclipse.md), [ECLIPSE ULTRA](docs/eclipse-ultra.md)
