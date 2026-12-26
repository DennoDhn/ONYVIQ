# ONYVIQ

**Connect Beyond.** – Entwicklungsvorschau einer hochwertigen, mobilen Community-Plattform für Erwachsene: großer Global Chat, Räume, private Nachrichten und ein Council-Arbeitsbereich für berechtigte Rollen.

> **Wichtig:** Die Vorschau unter GitHub Pages ist eine **öffentliche, ausdrücklich gekennzeichnete Demo**. Es gibt keine echten Nutzerkonten und keinen echten Nachrichtenaustausch. Alle Personen, Nachrichten, Bilder, Fälle und Zahlen sind fiktiv und werden ausschließlich lokal im Browser simuliert. Sie hat kein Backend, keine Altersverifikation und keine echte Moderation. Name und Marke „ONYVIQ“ sind vorbehaltlich rechtlicher Prüfung.

| OBSIDIAN | SAPHIR | PLATIN |
|---|---|---|
| ![Global Chat im Theme Obsidian](docs/screenshots/mobile-global.png) | ![Global Chat im Theme Saphir](docs/screenshots/mobile-saphir-global.png) | ![Global Chat im Theme Platin](docs/screenshots/mobile-platin-global.png) |

| Privat mit Bildzustimmung | Profil | Council |
|---|---|---|
| ![Private Nachrichten mobil](docs/screenshots/mobile-private.png) | ![Profil mobil](docs/screenshots/mobile-profile.png) | ![Council mobil](docs/screenshots/mobile-council.png) |

![Global Chat Desktop](docs/screenshots/desktop-global.png)

## Was die Vorschau zeigt

- **Nur für Erwachsene (18+).** Simulierte Registrierung mit Vorname, Nachname, Nickname, Geburtsdatum, E-Mail, Passwort, Bestätigung der Volljährigkeit und Zustimmung zu den Nutzungsbedingungen. Registrierungen mit einem angegebenen Alter unter 18 Jahren werden abgelehnt. Das Alter wird nicht technisch geprüft, und die App stellt die Selbstauskunft nie als geprüft dar. Es wird nichts versendet; lokal bleiben nur Nickname, Interessen und der Zeitpunkt der Bestätigung.
- **Global Chat** (Startansicht): nur Text und Emojis, Antworten mit Zitat, Erwähnungen, eigene Nachrichten bearbeiten und löschen, fünf Reaktionen, Suche mit Sprung, privat gespeicherte Nachrichten, Profilkarte (Kontaktanfrage, Stumm, Blockieren, Melden), Filter, Ansichten Classic/Compact/Comfort, begrenzte Liste mit Nachladen, Folgen mit „neue Nachrichten“-Hinweis, Slow Mode, Spam-Prüfungen.
- **Privat:** Gespräche erst nach angenommener Kontaktanfrage. Text, Emojis, Bilder, Antworten, Reaktionen, Archiv, Favoriten, Blockieren, Melden. Bilder nur nach Zustimmung der empfangenden Person und zuerst verdeckt (nur fiktive, lokale Demo-Bilder). Bilder und Kontaktanfragen lassen sich im Profil vollständig abschalten.
- **Räume:** Themenwelten mit Unterthemen, Lounges, Suche, Themen folgen, Favoriten, Rauminfo und Regeln, Community-Abende.
- **Profil:** Identitätskarte mit „Öffentlich“ und „Nie öffentlich“, Status, Interessen, Darstellung, Privatsphäre, Hinweise, Ranks (Member, Regular, Insider, Ambassador, Elite, Legacy, mit deutschen Erklärungen; Ranks verleihen keine Rechte).
- **Council** (nur für berechtigte Demo-Rollen): Meldungen mit Fallstatus (u. a. „Mutmaßlich minderjährig“), Audit (simuliert, nicht unveränderlich), Rechte-Matrix, Betrieb mit gekennzeichneten Beispielwerten. Besondere Rollen wirken nur nach gesonderter Rollenprüfung.
- **ONYVIQ Signal:** vorbereitet und per Feature-Flag ausgeblendet. Fiktive Einträge können nie als echte Meldung erscheinen; die Seite ist für Suchmaschinen gesperrt (`noindex`).
- **Design:** drei Themes **OBSIDIAN** (Haupttheme, Champagner-Titan), **SAPHIR** (Saphirglas, Platin) und **PLATIN** (Satinweiß, Aluminium); Effektstufen **Ruhig** (ohne Animation) und **Lebendig** (Mikroanimationen); reduzierte Bewegung, Schriftgröße, lokale Schriften. Wortmarke ONYVIQ mit offenem, facettiertem Diamanten. 16 synthetische Porträts nur für gekennzeichnete fiktive Personas, sonst Monogramme.
- **Demo Studio:** Personas wechseln, Szenarien (ruhig, 20, 500, 5.000 Personen), Lasttests bis 50/s und Burst 100/s, konfigurierte und gemessene Werte getrennt, Offline- und Fehler-Simulation.
- **PWA:** Manifest, Service Worker mit Update-Hinweis, Offline-Neustart, Installationshilfe.

Navigation: **Global · Räume · Privat · Profil** (mit freigeschaltetem Signal: Global · Signal · Räume · Privat · Profil).

Alle Änderungen dieser Version, Messwerte und offene Punkte: [docs/v0.5.md](docs/v0.5.md) · [CHANGELOG.md](CHANGELOG.md).

## Live-App und Server

Seit v0.6.0 gibt es neben der Demo eine Live-App mit eigenem Server: echte Konten, Echtzeit-Chat, private Nachrichten und wirksame Moderation. Die Teilnahme ist nur mit Einladung vorgesehen.

- [Stand aller Aufgaben](docs/TASKS.md) und [Prüfung von 0.11.0](docs/QUALITY_0.11.0.md)
- [Gestaltung 0.10.0](docs/DESIGN_0.10.0.md) mit Vorher und Nachher
- [Geschützte Räume](docs/PROTECTED_SPACES.md)
- [Startsteuerung](docs/LAUNCH_CONTROL.md) und [Freigabematrix](docs/RELEASE_MATRIX_0.11.0.md)
- [Übergabe an Codex](docs/CODEX_HANDOVER_0.11.0.md)
- [E-Mail über Resend](docs/RESEND.md), [Insights](docs/INSIGHTS.md), [Intelligence Export](docs/INTELLIGENCE_EXPORT.md)
- **[Ersteinrichtung auf dem VPS](docs/VPS_ERSTEINRICHTUNG.md)**, Schritt für Schritt
- [Server einrichten](docs/SERVER_SETUP.md)
- [Betrieb und Auslieferung](docs/DEPLOYMENT.md)
- [Testbericht 0.8.1](docs/TEST_REPORT.md)
- [Release-Checkliste](docs/RELEASE_CHECKLIST.md)
- [Entwürfe für Rechtstexte und Moderation (ungeprüft)](docs/rechtsentwuerfe/README.md)

## Entwicklung

Voraussetzung: Node.js 26. Für Server und Live-App zusätzlich PostgreSQL 16 ([Anleitung](docs/DEPLOYMENT.md#lokal-entwickeln)).

```bash
npm ci               # Abhängigkeiten exakt nach Lockfile
npm run dev          # Demo entwickeln
npm run build        # Demo nach dist/
npm run build:live   # Live-App nach dist-live/
npm run build:server # Server nach dist-server/
npm run dev:live     # Server mit Live-App auf http://localhost:3000
npm run lint && npm run typecheck
npm test             # Unit-Tests
npm run test:server  # Server an echter PostgreSQL
npm run e2e          # Demo im Browser
npm run e2e:live     # Live-App im Browser, mehrere Personen
npm run load         # Lastmessung
npm run load:system  # Gesamtsystem unter den Grenzen eines kleinen Servers
npm run release      # Paket für den Server
npm run tasks        # docs/TASKS.md aus docs/tasks.json erzeugen
```

## Demo auf GitHub Pages

**https://dennodhn.github.io/ONYVIQ/**

Nur `main` veröffentlicht die Demo, und nur wenn alle Prüfungen grün sind. Server und Live-App werden nie automatisch ausgeliefert. Die Demo nutzt Hash-Routing und relative Pfade (`base: './'`).

## Dokumentation

- [v0.5.0: Entscheidungen, Umsetzung, Prüfung](docs/v0.5.md)
- [Architektur](docs/architecture.md)
- [Rechte-Matrix](docs/permission-matrix.md)
- [Demo-Modus](docs/demo-mode.md)
- [Testprotokoll bis v0.5.0](docs/test-protocol.md)
- [Funktionsstatus](docs/feature-status.md)
- [Bekannte Grenzen der Demo](docs/known-limitations.md)
- [Roadmap](docs/roadmap.md)
- [Asset-Lizenzen](assets/LICENSES.md)
- Designgeschichte (intern): [Design-DNA](docs/design-dna.md), [ECLIPSE](docs/eclipse.md), [ECLIPSE ULTRA](docs/eclipse-ultra.md)
