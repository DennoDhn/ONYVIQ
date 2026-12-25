# Testbericht v0.6.0

Stand: 25.12.2026. Alle Servertests laufen gegen eine echte PostgreSQL 16, keine simulierte Datenbank.

## Ergebnisse

| Prüfung | Ergebnis | Wo |
|---|---|---|
| Lint, TypeScript strict | ohne Befund | lokal, CI |
| Unit-Tests | 82 von 82 | lokal, CI |
| Server, API und Datenbank | 74 von 74 | lokal, CI |
| Demo im Browser (mobil und Desktop) | 73 bestanden, 3 übersprungen | lokal, CI |
| Live-App im Browser, Chrome-Engine | 8 von 8 | lokal, CI |
| Live-App, Engines von Safari und Firefox | je 3 von 3 | CI |
| Installation auf Ubuntu 24.04 mit systemd | alle Prüfungen bestanden | CI |

Die übersprungenen Tests gelten nur für eine Bildschirmgröße (mobil oder Desktop).

## Was geprüft ist

**Zwei unabhängige Personen** in getrennten Browsern: schreiben, antworten, reagieren, bearbeiten, löschen, suchen, Kontaktanfrage, privates Gespräch, Blockieren.

**Verbindung und Haltbarkeit:** offline geschriebene Nachrichten werden genau einmal zugestellt, Verpasstes kommt nach, Neustart des Servers und der Datenbank ohne Verlust, viele gleichzeitige Schreiber ohne Lücke in der Reihenfolge.

**Rechte und Moderation:** fremde Inhalte, fremde Räume, private Gespräche, Eigenzuweisung von Rollen, Befangenheit, doppelte Entscheidungen. Von der Meldung über Sperre und Abmeldung bis zum Widerspruch auch im Browser.

**Datenschutz:** kein Geburtsdatum und kein Klarname gespeichert, Schalter aus Sicht eines zweiten Kontos, Auskunft nur mit eigenen Daten, Löschung überlebt das Einspielen eines alten Backups, Push ohne Namen und Texte.

**Installation in der CI:** Einrichtung auf leerem System, zweiter Lauf ohne Datenverlust, Update, fehlerhaftes Update mit selbsttätiger Rückkehr, beschädigtes Release, Rollback, verschlüsseltes Backup, Wiederherstellung, Absturz, Ausfall der Datenbank, Überwachung.

**Barrierefreiheit:** axe ohne schwere oder kritische Befunde in den Live-Ansichten, den Council-Reitern und den drei Themes der Demo; Nachrichtenliste mit Tastatur bedienbar.

**Einmal von Hand geprüft:** Live-App hinter der ausgelieferten Nginx-Konfiguration mit HTTPS. Keine Verstöße gegen die Content-Security-Policy, Cookie mit `Secure` und `HttpOnly`, Service Worker aktiv, weder Nachrichtentext noch E-Mail-Adresse oder Sitzung im Protokoll.

## Ressourcen

**Diese Werte stammen nicht vom VPS.** Gemessen im Entwicklungscontainer: Server auf einen Kern begrenzt, PostgreSQL und die simulierten Browser auf den übrigen Kernen, ohne Nginx, TLS und Internet. Auf dem VPS teilen sich alle einen Kern. Sie zeigen den Aufwand der Software, keine zugesagte Kapazität.

| Verbindungen | Nachrichten/s | Dauer | Zugestellt | p50 | p95 | p99 | CPU eines Kerns | Speicher Server |
|---:|---:|---:|---|---:|---:|---:|---:|---:|
| 300 | 5 | 15 s | 22.500 von 22.500 | 41 ms | 45 ms | 71 ms | 4 % | 119 MB |
| 1.000 | 5 | 15 s | 75.000 von 75.000 | 45 ms | 51 ms | 63 ms | 7 % | 139 MB |
| 300 | 30 | 15 s | 135.000 von 135.000 | 40 ms | 45 ms | 51 ms | 15 % | 135 MB |
| 400 | 20 | 45 s | 360.000 von 360.000 | 42 ms | 48 ms | 57 ms | 15 % | 140 MB |

Rund 40 ms davon sind Absicht: Der Server bündelt Nachrichten, bevor er sie verteilt. Wiederholen: `npm run load -- 400 20 45`.

| Weitere Messung | Wert |
|---|---|
| Anmeldung (Argon2id) | 40–46 ms, sechs gleichzeitig höchstens 227 ms |
| Höchster Speicherbedarf dabei | 231 MB |
| Suche, 1 Mio. Nachrichten, häufiges Wort | p95 36 ms |
| Suche, 1 Mio. Nachrichten, seltenes Wort | p95 65 ms (vorher 3.378 ms, ohne HTTP gemessen) |
| Datenbank mit 1 Mio. Nachrichten | 383 MB |
| Server nach der Installation (CI, systemd) | 71 MB |
| Start-JavaScript der Live-App | 118,7 kB gzip |

**Grenzen auf dem VPS:** Server höchstens 450 MB, PostgreSQL 128 MB gemeinsamer Speicher und 20 Verbindungen, 400 offene Chats, 2 GB Swap als Reserve. Die 400 sind ein vorsichtiger Startwert.

## Noch nicht geprüft

| Prüfung | Braucht |
|---|---|
| Last, Speicher und Antwortzeit auf 1 vCPU und 1 GB RAM | VPS |
| Let's-Encrypt-Zertifikat und Erneuerung | Domain |
| Start nach Neustart des ganzen Servers | VPS |
| Backup am zweiten Ort, Alarm von außen | VPS und Zielorte |
| iPhone: Tastatur, Installation, Push, flüssige Effekte | echtes Gerät |
| Android: Installation, Push | echtes Gerät |
| VoiceOver, TalkBack, NVDA | Geräte und Personen |
| Dauerlauf über Tage | VPS |
| Unabhängiger Sicherheitstest | Fachleute |

Die Safari-Engine in der CI ist WebKit für Linux, kein iPhone. Sie zeichnet dort ohne Grafikkarte langsam. Wie flüssig die Effekte auf dem iPhone sind, zeigt erst das Gerät.
