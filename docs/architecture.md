# Architektur

## Überblick

Statische Single-Page-App (React 19, TypeScript strict, Vite). Kein Server. Alle Daten entstehen in einer deterministischen Demo-Engine im Browser.

```
src/
  domain/      Reine Logik ohne UI: Typen, Rechte, Textregeln, Rate-Limits, Zustandsautomaten, Reputation
  services/    Verträge (Interfaces) für spätere echte Dienste
  adapters/
    demo/      Demo-Engine, Seed-Daten, lokale Persistenz
    api/       Platzhalter für ein echtes Backend – fail-closed (API_AVAILABLE = false)
  state/       zustand-Stores: App-Zustand (store.ts) und UI-Overlays (ui.ts)
  app/         Shell, Hash-Router, History-Koordination, PWA, Feature-Flags, Feedback
  design/      Tokens, Basis-CSS, Komponenten, Layout, Chat- und Screen-Stile, Logo,
               Themes OBSIDIAN/SAPHIR/PLATIN, Effektstufen, Porträts und Licht-Assets (design/eclipse)
  modules/     Fachmodule: global, lounges, private, identity, council, onboarding, demo
```

## Datenfluss

1. `engine.init()` startet die Demo-Engine. Sie abonniert nur, was sichtbar ist: den Global Chat und den aktuell geöffneten Raum.
2. Simulierte Nachrichten werden gepuffert und alle 100 ms **gebündelt** in einem einzigen Store-Update übernommen (`appendMessages`). Bei verborgenem Tab pausiert die Simulation.
3. Pro Kanal hält der Store höchstens 5.000 Nachrichten; die Liste rendert ein begrenztes Fenster (Standard 90, maximal 300 Zeilen) und lädt ältere Abschnitte bei Bedarf mit Ankererhalt nach.
4. Eigene Aktionen laufen über Store-Funktionen, die zuerst die Rechteprüfung (`decide`) ausführen und anschließend Zustandsautomaten respektieren (Zustellung, Anfrage, Fall).

## Rechte

`src/domain/permissions.ts`: Aktion × Ressource, **Default Deny**. Reihenfolge: Sperre → Einschränkung → Eigentum → Rollen (gesonderte Rollenprüfung `roleChecked`, Probezeit, Scope). Rang, Titel und Kosmetik verleihen keine Rechte. Siehe [Rechte-Matrix](permission-matrix.md).

Weitere reine Fachlogik: `domain/registration.ts` (18+, Selbstauskunft, Altersberechnung) und `domain/signal.ts` (Regeln für ONYVIQ Signal: fiktive Einträge nie als Meldung, Vier-Augen-Prinzip, Quellenpflicht).

## Routing und Overlays

Hash-Routing (`#/global`, `#/signal` bei aktivem Flag, `#/rooms/:id`, `#/private/:id`, `#/profile`, `#/council/:tab`). Sheets legen einen History-Eintrag an, damit die Zurück-Geste das oberste Sheet schließt; `app/history.ts` verhindert, dass programmatisches Schließen Eltern-Sheets oder Navigationen rückgängig macht.

## Persistenz

Nur harmlose Demo-Einstellungen (Persona, Präferenzen, Favoriten, Blockliste, gespeicherte Nachrichten, bei eigener Demo-Identität nur Nickname, Interessen und Zeitpunkt der 18+-Bestätigung) in `localStorage` unter `onyviq.demo`, versioniert (Version 3, Migration älterer Stände in `adapters/demo/migrate.ts`), größenbegrenzt (200 KB), robust gegen fehlenden oder vollen Speicher. Entwürfe pro Kanal in `sessionStorage`. Keine echten personenbezogenen Daten.

## Austauschbarkeit

`services/contracts.ts` beschreibt die Dienste (Chat, Identität, Moderation, Signal). Ein echter Adapter ersetzt später die Demo-Engine; bis dahin verweigert `adapters/api` jede Nutzung.
