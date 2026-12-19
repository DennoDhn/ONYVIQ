# Roadmap

Ausführliche Planung: Product Masterplan (Kapitel 0 und 19). Hier der Stand im Repository.

## Erledigt
- **v0.1.0–v0.4.0:** Entwicklungsvorschau, Designsprache, Global Chat, Räume, Privat, Profil, Council, Demo Studio, PWA, Pages-Deployment.
- **v0.5.0:** 18+ mit Selbstauskunft, Jugendbereich entfernt, private Bildzustimmung, drei Themes mit zwei Effektstufen, Asset-Paket, Marke nur ONYVIQ, mobile Dichte, Signal vorbereitet ([v0.5.md](v0.5.md)).

## Nächster Schritt: v0.6.0 (empfohlen, noch nicht begonnen)
Erst nach der gemeinsamen Abnahme von v0.5.0.
- **Qualität und Leistung:** Code-Splitting (Council, Demo Studio, Profil), Porträts nur im sichtbaren Bereich laden, Mobil-Leistung unter Last auf v0.4.0-Niveau zurückführen.
- **Cross-Browser:** WebKit- und Firefox-Projekte in Playwright, Safari-Prüfung auf echtem iPhone.
- **Signal als Demo-Prototyp:** Liste „Jetzt · Heute · Wochenende“ mit ausschließlich fiktiven, gekennzeichneten Einträgen, Einreichen eines Hinweises, Prüfung im Council (Vier-Augen-Prinzip), weiterhin `noindex`.
- **Regionsmodell im Datenmodell** (eine aktive Region).
- **Rangaufstieg** mit einmaligem Glitzer-Moment in Lebendig.
- **Registrierung:** Entscheidung zur Datenminimierung umsetzen (Klarname optional, Geburtsdatum nur prüfen, nicht speichern).
- **Gesprächsvorrat** der Simulation erweitern oder kombinatorisch erzeugen.

## Später
- **Backend-Grundlage (nicht öffentlich):** API-Verträge aus `services/contracts.ts`, serverseitige Rechteprüfung gegen die Rechte-Matrix, Echtzeit-Transport, Persistenz, Audit-Log (append-only), Moderations-Queue.
- **Geschlossene Beta:** erst nach Erfüllung der [Live-Gates](live-gates.md).
