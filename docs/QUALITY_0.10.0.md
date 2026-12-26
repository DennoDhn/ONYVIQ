# ONYVIQ 0.10.0 · Prüfung und Messwerte

Stand 26.12.2026. Alle Ergebnisse stammen aus Entwicklungsumgebung und CI, mit künstlichen Konten und Daten. Handys, Querformat und Safari sind **emuliert**: Chromium, Firefox und WebKit auf Linux. **Nichts davon ist auf dem VPS, mit dem echten Resend-Konto oder auf echten Geräten geprüft.** BUG-001 bleibt offen, bis der Betreiber ihn auf seinem iPhone abnimmt.

## Tests

| Prüfung | Ergebnis |
|---|---|
| Lint, TypeScript strict, Aufgabenmatrix | ohne Befund |
| Unit-Tests | 141 von 141 |
| Server, API und Datenbank an PostgreSQL 16 | 207 von 207 |
| Demo im Browser, Telefon und Desktop | 95 bestanden, 3 übersprungen (nur für die andere Bildschirmgröße) |
| Live-App, Chromium | 57 von 57 |
| Live-App, WebKit (Engine von Safari) | 37 von 37 |
| Live-App, Firefox | 37 von 37 |
| CI | [Lauf 51981500773](https://github.com/DennoDhn/ONYVIQ/actions/runs/51981500773) vollständig grün: dieselben Tests, Installation auf Ubuntu 24.04, Update von 0.8.2, 0.8.3 und 0.9.0 mit je 31 Prüfungen, zweimal gebaut und identisch |

### Was die neuen Prüfungen abdecken

- **Vertraulichkeit von ModBOT:** Alles, was der Browser sendet, wird mitgelesen. Befehle und Fragen kommen darin nicht vor, eine zweite Person sieht nichts. Der Server weist Befehlstexte zusätzlich ab. Der Chat läuft hinter dem Fenster weiter, Entwürfe bleiben.
- **Hinweise:** nur für die betroffene Person, nie in privaten Gesprächen, keine Maßnahme ohne Menschen.
- **Anerkennung:** Menge der Nachrichten bringt nichts, zwei Konten können sich nicht gegenseitig hochdanken, kein Level und kein Rang öffnet eine Tür.
- **Mein ONYVIQ:** Änderung auf einem Gerät steht auf dem nächsten.
- **Verkehr, Termine, Markt:** vom Eintrag bis zur Prüfung mit je drei Personen. Anzeigen gibt niemand selbst frei. Abgeschaltete Module antworten nicht.
- **Darstellung:** 320, 390, 844 (quer) und 1024 Pixel ohne seitliches Schieben, ModBOT vollständig im Bild. Kontrast und Beschriftung mit axe.
- **Export:** neue Bereiche nur als Summen, kleine Gruppen verborgen.
- **Update:** Server mit den echten Paketen 0.8.2, 0.8.3 und 0.9.0 vor, zurück und wieder vor, danach Neuaufbau aus dem Backup; Nachrichten, Einstellungen, Rechte und Startansicht bleiben. Browser mit 0.8.1 bis 0.9.0 wechseln, auch mit offenem Chat und Entwurf. Ein fehlerhaftes Update geht von selbst zurück.

### Dabei gefunden und behoben

- Der Umschalter in der Raumliste fiel auf Handys zusammen, sobald die Liste länger war als der Bildschirm (schon in früheren Versionen).
- Verkehrsmeldungen für verschiedene Ausfahrten derselben Straße wurden zusammengelegt.
- „Aussehen“ zeigte gespeicherte Änderungen weiter als ungespeichert.
- Verweise innerhalb einer schon offenen Seite blieben ohne Wirkung.
- Der Chat konnte aufhören mitzulaufen, ohne dass jemand gescrollt hatte: wenn sich seine Höhe im selben Moment änderte, in dem eine Nachricht kam. Neue Nachrichten warteten dann hinter „Zur neuesten Nachricht“ (schon in früheren Versionen).
- Signal wäre auf Handys nicht mehr erreichbar gewesen.

### Einmal aufgetreten, nicht geklärt

In einem von mehreren Durchläufen verschwand im Test der Verwaltung das geöffnete Fenster eines Kontos kurz nach dem Speichern. Gespeichert war richtig. In 14 Wiederholungen des Tests und rund 60 gezielten Wiederholungen des Ablaufs trat es nicht wieder auf, auch nicht in den späteren vollständigen Läufen. Die Ursache ist nicht gefunden. Folge im Betrieb wäre, das Konto noch einmal zu öffnen.

## Belastung

Alles teilt sich **eine CPU und 800 MB** ohne Swap: PostgreSQL, Nginx mit TLS, Server. Datenbestand wie bei 0.9.0, dazu 2.000 Einträge im Markt, 400 Termine, 300 Verkehrsmeldungen und eine eigene Startansicht je Konto. **Verkehr und Markt sind für die Messung eingeschaltet.** Neben der Last aus 0.9.0 ruft jede Sekunde jemand Startansicht, Verkehr, Termine und Markt ab.

| Verbindungen | Nachrichten/s | Zugestellt | p50 | p95 | App öffnen p95 | CPU | Speicherspitze ohne Cache | Wieder verbunden nach Neustart |
|---:|---:|---|---:|---:|---:|---:|---:|---:|
| 200 | 5 | 40.000 von 40.000 | 48 ms | 58 ms | 154 ms | 25 % | 355 MB | 2,7 s |
| 400 | 10 | 160.000 von 160.000 | 49 ms | 88 ms | 177 ms | 38 % | 360 MB | 2,8 s |

Zum Vergleich 0.9.0 ohne die zusätzlichen Abrufe: p95 je 56 ms, CPU 18 und 29 %, Spitze 355 und 351 MB. Die neuen Ansichten antworten in 17 bis 26 ms (p50), höchstens 89 ms (p95). Je ein Lauf über 40 Sekunden; kleine Unterschiede sind Schwankung.

## Dauerlauf

35 Minuten, 400 Konten, rund 150 gleichzeitig da, auf einer CPU und 800 MB, wie bei 0.9.0, dazu Startansicht, Termine, Verkehr, Markt und Hinweise von ModBOT. Sechs Störungen: je zwei Neustarts, Abstürze und Stillstände der Datenbank.

| Beobachtung | Ergebnis |
|---|---|
| Zustellungen geprüft | 1.422.769, keine fehlt |
| Bestätigte Nachrichten | 12.389, alle gespeichert, keine doppelt |
| Zustellzeit | p50 43 ms, p95 52 ms, p99 0,8 s (Störungen eingerechnet) |
| Wieder da nach Neustart, Absturz, Datenbankstillstand | rund 3 s, unter 8 s, rund 10 s |
| Belegter JavaScript-Speicher | 31 MB zu Beginn, 36 MB nach fünf Minuten, danach gleichbleibend |
| Speicher des Servers | 167 bis 276 MB, Grenze 450 MB |
| Wegen Speichermangel beendet | nie |
| Wachstum der Datenbank | 900 Byte je Nachricht |

Gezielte Lecksuche: acht Abläufe, je vier Runden mit 200 bis 1.200 Wiederholungen, kein wachsender Speicher.

**Keine Zusage zur Kapazität.** Prozessor, Datenträger und Netz des VPS sind andere, das Betriebssystem ist nicht enthalten.

## Module

| An | Aus |
|---|---|
| ModBOT, Mein ONYVIQ, Fortschritt und Aussehen, Termine, Hilfe und Support, Wünsche, Statistik, Themenwelten | Verkehr, Marktplatz, Anzeigen, Newsletter, private Bilder, Signal, Spiele, Nachweise, Safe Zone, öffentliche Registrierung |

Bedingungen: [Release-Checkliste](RELEASE_CHECKLIST.md).

## Bekannte Grenzen

- ModBOT versteht keine freien Gespräche. Er sucht in gepflegten Artikeln und führt durch feste Schritte.
- Hinweise beruhen auf Wörtern und Mustern. Sie übersehen Umschreibungen und irren sich gelegentlich; deshalb entscheidet immer ein Mensch.
- Verkehrsmeldungen sind Beobachtungen von Mitgliedern oder Einträge des Teams mit genannter Quelle. Eine automatische amtliche Quelle ist nicht angebunden.
- Der Marktplatz vermittelt nur den Kontakt: keine Bezahlung, keine Bilder.
- Die Demo zeigt ModBOT und die neue Gestaltung, nicht aber Mein ONYVIQ, Verkehr und Markt.
- Grenzen aus 0.9.0 gelten weiter: [QUALITY_0.9.0.md](QUALITY_0.9.0.md#bekannte-grenzen).
