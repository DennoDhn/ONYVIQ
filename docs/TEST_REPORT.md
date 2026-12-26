# Testbericht v0.8.1 (Release Candidate)

> Ergebnisse zu 0.10.0: [QUALITY_0.10.0.md](QUALITY_0.10.0.md), zu 0.9.0: [QUALITY_0.9.0.md](QUALITY_0.9.0.md).

Stand: 26.12.2026. Alle Servertests laufen gegen eine echte PostgreSQL 16, keine simulierte Datenbank.

## Ergebnisse

| Prüfung | Ergebnis | Wo |
|---|---|---|
| Lint, TypeScript strict | ohne Befund | lokal, CI |
| Unit-Tests | 96 von 96 | lokal, CI |
| Server, API und Datenbank | 146 von 146 | lokal, CI |
| Demo im Browser (mobil und Desktop) | 95 bestanden, 3 übersprungen | lokal, CI |
| Live-App im Browser, Chrome-Engine | 21 von 21 | lokal, CI |
| Live-App, Engines von Safari und Firefox | je 5 von 5 | CI |
| Installation auf Ubuntu 24.04 mit systemd | alle Prüfungen bestanden | CI |
| Update vom echten Release 0.8.0, Rollback, neuer Server aus einem Backup | alle 16 Prüfungen bestanden | CI |
| Zweiter Build desselben Commits auf einer anderen Maschine | dieselbe Prüfsumme | CI, lokal |
| Dauerlauf über drei Stunden und eine Stunde mit elf Störungen | keine verpasste Zustellung, kein Leck ([Einzelheiten](#dauerlauf)) | lokal |

Die übersprungenen Tests gelten nur für eine Bildschirmgröße (mobil oder Desktop).

**Ausfall aus v0.8.0 geklärt:** In der Kontenverwaltung schloss sich gelegentlich das Fenster eines Kontos. Zwei Ursachen: Eine ältere Antwort der Liste traf nach einer neueren ein, oder das Konto fiel durch die eigene Änderung aus dem Filter. Beides ist behoben und durch einen Test abgesichert.

**Wiederholungen in der CI:** Auf manchen Maschinen von GitHub belegt ein dortiger Dienst (`outbound-proxy`) Port 443. Die Einrichtung erkennt das und bricht mit einem Hinweis ab; der Job muss dann auf einer anderen Maschine wiederholt werden. Das kam bei der Installation einmal und beim Update-Test zweimal vor.

## Was geprüft ist

**Zwei unabhängige Personen** in getrennten Browsern: schreiben, antworten, reagieren, bearbeiten, löschen, suchen, Kontaktanfrage, privates Gespräch, Blockieren.

**Verbindung und Haltbarkeit:** abgelehntes oder langsames Nachholen ohne Lücke (neu), offline geschriebene Nachrichten werden genau einmal zugestellt, Verpasstes kommt nach, Neustart des Servers und der Datenbank ohne Verlust, viele gleichzeitige Schreiber ohne Lücke in der Reihenfolge.

**Rechte und Moderation:** fremde Inhalte, fremde Räume, private Gespräche, Eigenzuweisung von Rollen, Befangenheit, doppelte Entscheidungen. Im Browser: Meldung, Maßnahme durch eine Moderatorin ohne Sperrrecht, Mitteilung, Widerspruch und Aufhebung durch eine zweite Person.

**Verwaltung im Browser:** Räume, Termine, Konten, Einladungen, Passwort-Links, Betrieb und Protokoll ohne Konsole.

**Stabilität:** 20 Personen handeln gleichzeitig über drei Neustarts hinweg. Nichts geht verloren, nichts erscheint doppelt, alle sehen denselben Verlauf.

**Räume und Zugänge (neu):** jede Raumart aus Sicht von Fremden, Mitgliedern und Team; fehlende, abgelaufene und entzogene Nachweise; Entzug und Ablauf bei offener Verbindung; Beschwerde bei einer anderen Person; keine Selbstfreigabe. Kein Hinweis auf geschützte Inhalte in Suche, Mitteilungen, Push, Terminen, gespeicherten Nachrichten und Echtzeit.

**Safe Zone (neu):** unsichtbar bis zur Freigabe, öffnet nur bei erfüllten Bedingungen, Aufnahme, Pseudonym ohne Spur zum Konto für andere, Meldung an die eigene Moderation, Ausschluss, Schließen für alle.

**Keine simulierten Nachweise im Betrieb (neu):** Der Server startet in `alpha` und `production` nicht mit dem Testverfahren, vorhandene Testergebnisse zählen nicht.

**Übernahme:** Datenbanken im Stand von v0.6 und v0.7 mit Konten und Nachrichten werden ohne Verlust aktualisiert. Der echte Server v0.7.0 lief danach gegen die Datenbank von v0.8 und bekam geschützte Räume in keiner Rolle zu sehen.

**Passkeys, Mitteilungen, Signal, Spiele, geänderte Bedingungen:** je ein vollständiger Ablauf im Browser. Passkeys mit dem simulierten Gerät von Chrome, nicht mit echten Geräten.

**Datenschutz:** kein Geburtsdatum und kein Klarname gespeichert, Schalter aus Sicht eines zweiten Kontos, Auskunft nur mit eigenen Daten, Löschung überlebt das Einspielen eines alten Backups, Push ohne Namen und Texte.

**Installation in der CI:** Einrichtung auf leerem System, zweiter Lauf ohne Datenverlust, Update, fehlerhaftes Update mit selbsttätiger Rückkehr, beschädigtes Release, Rollback, verschlüsseltes Backup, Wiederherstellung samt geschütztem Raum, Absturz, Ausfall der Datenbank, Überwachung.

**Barrierefreiheit:** axe ohne schwere oder kritische Befunde in den Live-Ansichten, den Council-Reitern und den drei Themes der Demo; Nachrichtenliste mit Tastatur bedienbar.

**Neuer Server nach Totalverlust (neu):** Release 0.8.0 installiert, auf 0.8.1 aktualisiert, zurück und wieder vor, dann alles gelöscht und mit `restore --new-server` aus dem verschlüsselten Backup aufgebaut. Konten, Nachrichten und Anmeldungen stimmen danach.

**Sichtprüfung (neu):** Alle Bereiche an Bildschirmfotos aus Sicht von Neuen, Mitgliedern, Moderation und Betrieb, auf dem Telefon und am Desktop, in OBSIDIAN, SAPHIR und PLATIN, dazu 200 % Zoom und niedrige Höhen. Die gefundenen Mängel stehen im [Entwicklungsstand](DEVELOPMENT_STATUS.md#behobene-fehler) und sind behoben. Echte Geräte ersetzt das nicht.

**Einmal von Hand geprüft:** Live-App hinter der ausgelieferten Nginx-Konfiguration mit HTTPS. Keine Verstöße gegen die Content-Security-Policy, Cookie mit `Secure` und `HttpOnly`, Service Worker aktiv, weder Nachrichtentext noch E-Mail-Adresse oder Sitzung im Protokoll.

## Ressourcen

**Diese Werte stammen nicht vom VPS.** Gemessen im Entwicklungscontainer: Server auf einen Kern begrenzt, PostgreSQL und die simulierten Browser auf den übrigen Kernen, ohne Nginx, TLS und Internet. Auf dem VPS teilen sich alle einen Kern. Sie zeigen den Aufwand der Software, keine zugesagte Kapazität.

| Verbindungen | Nachrichten/s | Dauer | Zugestellt | p50 | p95 | p99 | CPU eines Kerns | Speicher Server |
|---:|---:|---:|---|---:|---:|---:|---:|---:|
| 300 | 5 | 15 s | 22.500 von 22.500 | 41 ms | 45 ms | 71 ms | 4 % | 119 MB |
| 1.000 | 5 | 15 s | 75.000 von 75.000 | 45 ms | 51 ms | 63 ms | 7 % | 139 MB |
| 300 | 30 | 15 s | 135.000 von 135.000 | 40 ms | 45 ms | 51 ms | 15 % | 135 MB |
| 400 | 20 | 45 s | 360.000 von 360.000 | 42 ms | 48 ms | 57 ms | 15 % | 140 MB |

Diese Tabelle stammt aus v0.6.0. Rund 40 ms davon sind Absicht: Der Server bündelt Nachrichten, bevor er sie verteilt. Wiederholen: `npm run load -- 400 20 45`.

### Gesamtsystem unter nachgebildeten Grenzen

PostgreSQL, Nginx mit TLS und der Server teilen sich **eine CPU** und **800 MB** ohne Swap (Linux cgroups). Die übrigen gut 200 MB sind für das Betriebssystem angenommen. Verwendet werden die ausgelieferten Konfigurationen und 200.000 vorhandene Nachrichten. Neben dem Chat öffnet jede Sekunde jemand die App, alle zwei Sekunden meldet sich jemand an. Dauer je 40 Sekunden.

**Auch das ist nicht der VPS.** Prozessor, Datenträger und Netz sind andere, das Betriebssystem ist nicht enthalten.

| Verbindungen | Nachrichten/s | Speicher | Zugestellt | p50 | p95 | App öffnen p95 | Anmelden p95 | CPU | Speicherspitze ohne Cache | 95 % wieder verbunden nach Neustart |
|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 200 | 5 | 800 MB | 40.000 von 40.000 | 46 ms | 50 ms | 27 ms | 77 ms | 13 % | 290 MB | 2,6 s |
| 400 | 10 | 800 MB | 160.000 von 160.000 | 48 ms | 54 ms | 37 ms | 61 ms | 26 % | 307 MB | 2,3 s |
| 800 | 20 | 800 MB | 640.000 von 640.000 | 61 ms | 75 ms | 52 ms | 96 ms | 61 % | 316 MB | 3,8 s |
| 200 | 5 | 450 MB | 40.000 von 40.000 | 46 ms | 51 ms | 34 ms | 80 ms | 13 % | 282 MB | 2,4 s |

Gemessen mit v0.8.1, je ein Lauf. „App öffnen“ und „Anmelden“ beruhen auf nur 39 und 19 Vorgängen und schwanken deshalb stark. Gegenüber v0.8.0 (343 bis 389 MB) liegt die Speicherspitze 58 bis 73 MB niedriger; CPU und Zustellung sind praktisch gleich.

**v0.8.0 im Vergleich mit v0.7.0**, abwechselnd bei 800 Verbindungen, 20 Nachrichten je Sekunde, je zwei Läufe über 25 Sekunden: Die erste Fassung von v0.8.0 brauchte zum Öffnen der App p95 80 bis 99 ms statt 40 bis 41 ms, weil die Zugangsprüfung viermal lief. Nach der Korrektur sind es 48 bis 51 ms gegenüber 38 bis 48 ms, die CPU liegt bei 55 bis 60 % gegenüber 56 bis 57 %. Der Unterschied liegt damit im Rahmen der Schwankung.

Kein Prozess wurde wegen Speichermangels beendet. Wiederholen: `npm run load:system -- 400 10 40 800`.

### Dauerlauf

Gleicher Aufbau (eine CPU, 800 MB), 400 Konten, meist 130 bis 180 Personen gleichzeitig. Sie melden sich mit Passwort oder Passkey an und ab, schreiben, wechseln Räume, reagieren, suchen, melden und verlieren die Verbindung. Zwei Moderationskonten entscheiden Fälle, neue Konten kommen, einige gehen. Dazu Neustarts, Abstürze und Stillstände der Datenbank von zehn Sekunden.

| Wert | Drei Stunden | Eine Stunde, endgültiger Stand |
|---|---|---|
| Störungen | 3 Neustarts, 1 Absturz | 4 Neustarts, 4 Abstürze, 3 Stillstände |
| Zustellungen geprüft, davon verpasst | 6.674.693, keine | 2.329.467, keine |
| Bestätigte Nachrichten, davon gespeichert | 59.893, siehe unten | 20.765, alle, keine doppelt |
| Zustellung p50, p95, p99 | 41, 46, 55 ms | 38, 42, 317 ms (mit Störungen) |
| App öffnen p95, Anmelden p95 | 14, 59 ms | 13, 58 ms |
| CPU | 16 bis 31 % | 14 bis 37 % |
| Speicher des Servers | 141 bis 155 MB | 133 bis 171 MB |
| Belegter JavaScript-Speicher nach dem Aufräumen | 29 bis 31 MB | 28 bis 32 MB |
| Speicherspitze gesamt ohne Cache | 335 MB | 326 MB |
| Verbindungen zur Datenbank | 6 | 6 |
| 90 % wieder verbunden nach Neustart, nach Absturz | 1,9 bis 2,3 s, 6,1 s | 1,4 bis 1,6 s, 5,6 bis 6,2 s |
| Fehler außerhalb der Störungen | keine | keine |
| Wegen Speichermangels beendet | nichts | nichts |

**Kein Speicherleck gefunden.** Der belegte JavaScript-Speicher blieb über drei Stunden gleich. Zusätzlich liefen Anmelden, Passkeys, Verbindungsabbrüche und Raumwechsel einzeln je 6.000- bis 12.000-mal, danach jeweils erzwungenes Aufräumen: Der Speicher wuchs dabei um höchstens 0,6 MB. Der Anstieg von 225 auf 260 MB in v0.7.0 kam von der Speicherverwaltung des Systems, die den Platz der Passwortprüfung behielt. Eine Einstellung gibt ihn jetzt sofort zurück.

**Eine Nachricht im Drei-Stunden-Lauf:** Der Abgleich fand 59.892 von 59.893. Die Prüfung zählte Bestätigungen mit, die während ihrer eigenen Abfrage eintrafen. Für diesen Lauf lässt sich das nicht mehr beweisen, weil seine Datenbank gelöscht ist. Nach der Korrektur stimmten alle Läufe genau überein (20.735, 20.838 und 20.765 Nachrichten); in einem traf nachweislich eine Bestätigung während der Abfrage ein.

**Was der Dauerlauf aufgedeckt hat:** Ein Zwischenlauf meldete 504 verpasste Zustellungen, als der Rechner eine Minute lang sehr langsam war. Das Prüfprogramm verglich, bevor das Nachholen fertig war. Die Suche danach fand fünf echte Schwächen, die behoben sind: vier Lücken beim Wiederverbinden und unnötige Nachfragen aller Apps, wenn sich eine Nachricht zweimal kurz nacheinander änderte (39.474 Nachfragen in einer Stunde, jetzt 4.308).

**Wachstum:** rund 950 Byte Datenbank je Nachricht samt Reaktionen, Mitteilungen und Verlauf, dazu höchstens 512 MB Schreibprotokoll. 10 GB reichen damit für gut 10 Millionen Nachrichten, bei 90 Tagen Aufbewahrung also für etwa 115.000 am Tag. Der Dauerlauf schrieb viermal so viel; bei dauerhaft solcher Nutzung reichen 30 GB nicht. Das Zugriffsprotokoll wuchs um 6 bis 10 MB je Stunde und wird nach 14 Tagen gelöscht.

Wiederholen: `npm run soak -- 60 400 800 ergebnis.json 11`. Ein Lauf über Tage auf dem VPS steht aus.

### Einzelwerte

| Weitere Messung | Wert |
|---|---|
| Anmeldung (Argon2id) | 40–46 ms, sechs gleichzeitig höchstens 227 ms |
| Höchster Speicherbedarf dabei (v0.6.0) | 231 MB |
| Suche, 1 Mio. Nachrichten, häufiges Wort | p95 36 ms |
| Suche, 1 Mio. Nachrichten, seltenes Wort | p95 65 ms (vorher 3.378 ms, ohne HTTP gemessen) |
| Datenbank mit 1 Mio. Nachrichten | 383 MB |
| Server nach der Installation (CI, systemd) | 71 MB |
| Start-JavaScript der Live-App | 115,8 kB gzip (v0.8.0: 119,9) |

**Grenzen auf dem VPS:** Server höchstens 450 MB, PostgreSQL 128 MB gemeinsamer Speicher und 20 Verbindungen, 400 offene Chats, 2 GB Swap als Reserve. Die 400 sind ein vorsichtiger Startwert.

## Noch nicht geprüft

| Prüfung | Braucht |
|---|---|
| Last, Speicher und Antwortzeit auf 1 vCPU und 1 GB RAM | VPS |
| Let's-Encrypt-Zertifikat und Erneuerung | Domain |
| Start nach Neustart des ganzen Servers | VPS |
| Backup am zweiten Ort, Alarm von außen | VPS und Zielorte |
| Passkeys mit Fingerabdruck oder Gesicht | echte Geräte |
| iPhone: Tastatur, Installation, Push, flüssige Effekte | echtes Gerät |
| Android: Installation, Push | echtes Gerät |
| VoiceOver, TalkBack, NVDA | Geräte und Personen |
| Dauerlauf über Tage | VPS |
| Echter Anbieter für Nachweise | Auswahl und Vertrag |
| Safe Zone mit echten Personen | Freigabe durch den Betreiber |
| Unabhängiger Sicherheitstest | Fachleute |

Die Safari-Engine in der CI ist WebKit für Linux, kein iPhone. Sie zeichnet dort ohne Grafikkarte langsam. Wie flüssig die Effekte auf dem iPhone sind, zeigt erst das Gerät.
