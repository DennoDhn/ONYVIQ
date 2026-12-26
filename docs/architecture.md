# Architektur

## Überblick

Eine Codebasis, zwei Builds:

- **Demo** (`dist/`): läuft vollständig im Browser, fiktive Daten, GitHub Pages.
- **Live-App** (`dist-live/`) mit **Server** (`dist-server/`): echte Konten, PostgreSQL, Echtzeit.

```
src/
  domain/          Regeln ohne Oberfläche: Typen, Rechte, Textprüfung, Limits. Nutzt auch der Server.
  adapters/demo/   Simulation und Oberfläche, die es nur in der Demo gibt
  adapters/api/    Verbindung zum Server und Oberfläche, die es nur live gibt
  state/           gemeinsamer Zustand (zustand)
  modules/         Global, Räume, Privat, Profil, Council
  design/, app/    Gestaltung, Themes, Navigation, PWA
server/
  src/             API, Echtzeit, Moderation, Fristen
  migrations/      Datenbankschema
  test/            Tests an echter PostgreSQL, Lastmessung
deploy/            Einrichtung und Betrieb des Servers
```

Welcher Adapter in den Build kommt, entscheidet `VITE_APP_MODE` über die Aliase `#adapter`, `#adapter/ui`, `#adapter/council`, `#adapter/communities` und `#portraits`. Der jeweils andere ist nicht enthalten.

## Server

Ein Node.js-Prozess (Fastify, ws, pg) neben PostgreSQL 16, davor Nginx. Gebündelt mit esbuild, auf dem Server gibt es kein `npm install`.

- **Schreiben über HTTP, Lesen in Echtzeit über WebSocket** (`/api/live`).
- **Keine verlorenen oder doppelten Nachrichten:** Jeder Kanal zählt `seq` (Reihenfolge) und `rev` (Änderungen) lückenlos in derselben Transaktion. Nach einer Unterbrechung holt die App alles seit ihrer letzten `rev`. Jede Nachricht trägt eine `clientId`; ein wiederholter Versand wird einmal gespeichert.
- **Konten:** Argon2id, Sitzungen als zufälliges Cookie (`__Host-`, `HttpOnly`, `Secure`), in der Datenbank nur als Hash. Schreibende Anfragen und WebSockets brauchen den passenden `Origin`.
- **Rechte:** `src/domain/permissions.ts`, Default Deny ([Rechte-Matrix](permission-matrix.md)). Team-Rechte brauchen Rollenprüfung und zweiten Faktor. Ein Passkey zählt als solcher.
- **Zugang zu Räumen:** Eine Regel in `server/src/access.ts` für alle Wege ([Vertrauen und geschützte Räume](PROTECTED_SPACES.md)). Kategorien, Themen, Vorlagen und Räume stehen in der Datenbank und werden im Council gepflegt.
- **Protokoll:** Der Datenbankbenutzer der Anwendung kann Audit-Einträge nur anfügen. Migrationen führt ein eigener Benutzer aus.
- **Module:** Die Konfiguration legt fest, was laufen darf. Freigegebene Module schaltet die Inhaberrolle im Betrieb aus und ein.
- **Beobachtung:** Fehler aus Server und App werden ohne Personenbezug gezählt, Messwerte alle fünf Minuten festgehalten. Anzeige im Council unter „Betrieb“.
- **Neustart:** Laufende Anfragen werden bis zu sechs Sekunden lang beendet, neue abgewiesen. Die App verbindet sich selbst wieder.
- **Fristen:** Stündlich werden alte Raumnachrichten, erledigte Fälle, abgelaufene Sitzungen und vorgemerkte Konten gelöscht.

## Entscheidungen

| Entscheidung | Grund |
|---|---|
| Ein Prozess, kein Redis, keine Microservices | Die Messung nutzt bei 1.000 Verbindungen 7 % eines Kerns. Mehrere Server brauchen später einen Verteiler zwischen den Prozessen |
| Suche in zwei Schritten | Neueste 5.000 Nachrichten auch nach Wortteilen, ältere über den Volltextindex nach ganzen Wörtern |
| Höchstens zwei Passwortprüfungen gleichzeitig | begrenzt den Speicher bei 1 GB RAM |
| Migrationen ergänzen nur | macht ein Rollback ohne Datenverlust möglich |
| Nachweise nur als Ergebnis speichern | Was nicht gespeichert ist, kann nicht verloren gehen; der Anbieter bleibt austauschbar |
| Geschützte Räume vor älteren Versionen verbergen (Row-Level Security) | Ein Rollback würde sie sonst öffnen |
| Offene Räume ohne Nachschlagen von Freigaben | Die volle Zugangsabfrage kostet die Datenbank 1,7 ms, die meisten Räume brauchen sie nicht |
| Teamrollen sehen keine geschützten Räume | Zugriff nur nach eigener Zuweisung, nachvollziehbar im Protokoll |
| Keine Ende-zu-Ende-Verschlüsselung | Private Nachrichten sind für Betreiber mit Datenbankzugriff technisch lesbar. Der Council sieht nur gemeldete Nachrichten. Das muss in der Datenschutzerklärung stehen |

## App

- Pro Kanal höchstens 5.000 Nachrichten im Speicher; die Liste zeigt ein begrenztes Fenster und lädt nach.
- Beim Start lädt nur der Global Chat. Die übrigen Ansichten folgen direkt danach, der Council nur für das Team.
- Hash-Routing (`#/global`, `#/rooms/:id`, `#/private/:id`, `#/profile`, `#/council/:tab`). Sheets legen einen Verlaufseintrag an, damit „Zurück“ sie schließt.
- Der Service Worker speichert nur App-Dateien, nie Nachrichten. Die Seite selbst kommt mit Verbindung immer vom Server. Eine neue Version übernimmt sofort, lädt aber keine offene Seite neu, sondern wird dort angeboten ([Update-Weg](QUALITY_0.8.3.md#update-weg)).
