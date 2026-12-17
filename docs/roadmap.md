# Roadmap

## Phase 1 – Entwicklungsvorschau (dieser Stand)
Design-System, Global Chat, Räume, Privat, Profil, Council, Demo Studio, PWA, Tests, Pages-Deployment.

## Phase 2 – Qualität der Vorschau
- Code-Splitting für Council und Demo Studio
- Cross-Browser-E2E (WebKit, Firefox) und visuelle Regressionstests
- Erweiterte Barrierefreiheit (Screenreader-Durchgänge, Tastatur-Shortcuts im Chat)
- Usability-Tests, Feinschliff der Leerzustände und Onboarding

## Phase 3 – Backend-Grundlage (nicht öffentlich)
- API-Verträge aus `services/contracts.ts` umsetzen, serverseitige Rechteprüfung gegen die Rechte-Matrix
- Echtzeit-Transport (WebSocket) mit Wiederverbindung, Idempotenz über `clientId`, Sequenznummern
- Persistenz, Audit-Log (append-only), Moderations-Queue

## Phase 4 – Geschlossene Beta
Erst nach Erfüllung der [Live-Gates](live-gates.md): Authentifizierung, Altersverifikation, Moderationsteam, Rechtstexte.
