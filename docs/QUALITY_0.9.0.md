# ONYVIQ 0.9.0 · Prüfung und Messwerte

Stand 26.12.2026. Alle Ergebnisse stammen aus Entwicklungsumgebung und CI, mit künstlichen Konten und Daten. **Nichts davon ist auf dem VPS, mit dem echten Resend-Konto oder auf echten Geräten geprüft.** BUG-001 bleibt offen, bis der Betreiber ihn auf seinem iPhone abnimmt.

## Tests

| Prüfung | Ergebnis |
|---|---|
| Lint, TypeScript strict, Aufgabenmatrix | ohne Befund |
| Unit-Tests | 115 von 115 |
| Server, API und Datenbank an PostgreSQL 16 | 176 von 176 |
| Demo im Browser, Telefon und Desktop | 95 bestanden, 3 gelten nur für eine Größe |
| Live-App, Chromium | 48 von 48 |
| Live-App, WebKit (Engine von Safari) | 28 von 28 |
| Live-App, Firefox | 28 von 28 |
| CI: Installation auf Ubuntu 24.04, Update von 0.8.3, neuer Server aus dem Backup, gleiche Paketdatei aus zweitem Bau | bestanden |

WebKit und Firefox laufen die Abläufe für Mitglieder, Update und Mobilansicht, Chromium zusätzlich alle Council-Bereiche.

### Was die neuen Prüfungen abdecken

- **E-Mail:** Ein nachgebauter Resend-Dienst nimmt an, lehnt ab, bricht ab und meldet zurück. Geprüft sind Wiederholung ohne Doppelversand, Tagesgrenze, falscher Schlüssel, Testbetrieb, Sperre und Freigabe von Adressen, gefälschte und alte Webhooks.
- **Empfang:** Zuordnung zum Gespräch, Ticket, Eingangsbestätigung nur an echte Absender, Fälschungen im Spam, Schadcode in HTML, verbotene Anhänge.
- **Rechte:** Jede Rolle sieht nur ihre Postfächer. Administration sieht Datenschutz und Sicherheit nicht. Newsletter braucht zwei Personen.
- **Insights:** Zahlen gegen bekannte Eingaben nachgerechnet, kleine Gruppen verborgen, Widerspruch löscht gezählte Tage.
- **Export:** Paket ausgepackt und jede Datei durchsucht; absichtlich eingeschleuste Geheimnisse und Adressen sperren es. Zugang läuft ab, lässt sich widerrufen, steht im Protokoll.
- **Update:** Browser mit 0.8.1, 0.8.2 und 0.8.3 wechseln auf 0.9.0, auch mit offenem Chat und Entwurf. Server: vom echten Release 0.8.3 vor, zurück und wieder vor, danach Neuaufbau aus dem Backup. Konten, Nachrichten und Anfragen bleiben.
- **Barrierefreiheit:** axe ohne Befund in allen neuen Ansichten. Screenreader auf echten Geräten sind nicht geprüft.

Zwei CI-Läufe brachen ab, weil auf einzelnen GitHub-Runnern ein Dienst von GitHub selbst Port 443 auf 127.0.0.2 belegt. Die Portprüfung der Installation hat das richtig gemeldet, sie blieb unverändert. Die Wiederholung auf anderen Runnern lief durch.

## Belastung

Alles teilt sich **eine CPU und 800 MB** ohne Swap (Linux cgroups): PostgreSQL, Nginx mit TLS, Server. Datenbestand: 200.000 Nachrichten, 300 Räume, zwei Jahre Statistik. Neben dem Chat melden sich Personen an, jede Sekunde öffnet jemand die App, fünf Starts je Sekunde werden gezählt, und alle zehn Sekunden entstehen sämtliche Auswertungen und ein vollständiger Export.

| Verbindungen | Nachrichten/s | Zugestellt | p50 | p95 | App öffnen p95 | CPU | Speicherspitze ohne Cache | Wieder verbunden nach Neustart |
|---:|---:|---|---:|---:|---:|---:|---:|---:|
| 200 | 5 | 40.000 von 40.000 | 45 ms | 56 ms | 90 ms | 18 % | 355 MB | 2,3 s |
| 400 | 10 | 160.000 von 160.000 | 46 ms | 56 ms | 85 ms | 29 % | 351 MB | 2,5 s |

Zum Vergleich 0.8.1 ohne diese Zusatzarbeit: p95 50 und 54 ms, CPU 13 und 26 %, Spitze 290 und 307 MB. Je ein Lauf über 40 Sekunden; kleine Unterschiede sind Schwankung.

| Vorgang unter dieser Last | längste Dauer |
|---|---:|
| Insights, 90 Tage | 189 ms |
| Empfehlungen | 98 ms |
| Betriebsübersicht | 8 ms |
| Vollständiger Export, 20 Bereiche | 224 ms |

Der Server belegte danach 205 bis 209 MB, ohne Auswertung rund 150 MB. Die Grenze der Dienstdatei liegt bei 450 MB.

## Dauerlauf

35 Minuten, 400 Konten, davon rund 150 gleichzeitig da, auf einer CPU und 800 MB. Die Personen melden sich an und ab, verlieren die Verbindung, wechseln Räume, schreiben, melden und stellen Anfragen. Auswertungen und Exporte laufen mit. Sechsmal wurde gestört: je zwei Neustarts, Abstürze und Stillstände der Datenbank.

| Beobachtung | Ergebnis |
|---|---|
| Zustellungen geprüft | 1.395.609, keine fehlt |
| Bestätigte Nachrichten | 12.214, alle gespeichert, keine doppelt |
| Zustellzeit | p50 43 ms, p95 52 ms, p99 1,3 s (Störungen eingerechnet) |
| Wieder da nach Neustart, Absturz, Datenbankstillstand | unter 3 s, unter 7 s, rund 10 s |
| Belegter JavaScript-Speicher | 30 MB zu Beginn, 33 MB am Ende |
| Speicher des Servers | 168 bis 281 MB, Grenze 450 MB |
| Wegen Speichermangel beendet | nie |
| Wachstum der Datenbank | 871 Byte je Nachricht |

Während eines Stillstands der Datenbank antwortet der Server mit 503, die App holt das Versäumte danach nach. Die gezielte Lecksuche (acht Abläufe, je vier Runden mit 200 bis 1.200 Wiederholungen) zeigt keinen wachsenden Speicher.

**Keine Zusage zur Kapazität.** Prozessor, Datenträger und Netz des VPS sind andere, das Betriebssystem ist nicht enthalten.

## Bekannte Grenzen

- E-Mail ist erst mit API-Schlüssel, DNS und Webhook benutzbar.
- Anhänge werden nach Art und Größe begrenzt, aber nicht auf Viren geprüft.
- E-Mails im Council zeigen nur Text. Gestaltete E-Mails verlieren ihr Layout.
- Namen in Titeln von Wünschen oder Räumen erkennt der Datenschutzfilter des Exports nicht sicher.
- Besucher ohne Konto lassen sich nur als Starts zählen, Installationen auf dem iPhone gar nicht.
- Vorhersagen zu Speicherplatz brauchen mindestens zehn Tage Betrieb.
- Die Zahlen des Betriebs beruhen auf dem, was ein Dienst ohne root sieht, dazu dem Bericht der Systemprüfung.
- Private Nachrichten sind nicht Ende-zu-Ende-verschlüsselt. Ältere Grenzen stehen im [Entwicklungsstand 0.8](DEVELOPMENT_STATUS.md#bekannte-grenzen).

## Bewusst abgeschaltet

Öffentliche Registrierung, Newsletter, private Bilder, Signal, Spiele, Nachweise und Safe Zone. Bedingungen: [Release-Checkliste](RELEASE_CHECKLIST.md).
