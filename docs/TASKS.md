# Aufgabenmatrix 0.9.0

Stand 26.12.2026. Erzeugt aus [tasks.json](tasks.json) mit `npm run tasks`; Änderungen gehören dorthin.
Diese Liste ist die einzige laufend gepflegte. Sie ersetzt die Matrizen aus 0.8 (DEVELOPMENT_STATUS, EXTENSION_MATRIX).

| Status | Bedeutung | Anzahl |
|---|---|---|
| Offen | nicht begonnen | 0 |
| In Bearbeitung | ein Teil ist fertig, der Rest benannt | 1 |
| Implementiert | fertig, aber nicht vollständig nachweisbar geprüft | 4 |
| Getestet | automatisierte Prüfung bestanden | 50 |
| Abgenommen | vom Betreiber auf dem echten Server oder Gerät bestätigt | 0 |
| Extern blockiert | braucht Zugangsdaten, Server, Geräte, Personen oder Fachleute | 10 |
| Zurückgestellt | bewusst nicht Teil dieser Version | 4 |

Priorität: 1 zuerst, 3 zuletzt.

## Grundlage

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| G-01 | 1 | Bestandsaufnahme und zentrale Aufgabenmatrix | Getestet | diese Datei; `npm run tasks -- --check` in der CI |
| G-02 | 1 | Migration 004, vorwärts, 0.8.3 bleibt darauf lauffähig | Getestet | Servertests und Update-Job der CI mit dem echten Release 0.8.3 |
| G-03 | 1 | Rollen und Rechte für Post, Datenschutz, Sicherheit, Newsletter, Auswertung | Getestet | Tabelle wird gegen den Code geprüft: permission-matrix.md |
| G-04 | 1 | Auskunft und Löschung für alle neuen personenbezogenen Tabellen | Getestet | Servertest über alle neuen Tabellen; Widerspruch löscht gezählte Tage |
| G-05 | 1 | Startgröße der App unter 120 kB, neue Bereiche nur bei Bedarf | Getestet | 117,2 kB, Grenze im Build geprüft |
| G-06 | 1 | Korrekturen aus 0.8.3 an Service Worker, Cache und Safari erhalten | Getestet | update.spec, mobile.spec in drei Engines |

## E-Mail über Resend

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| M-01 | 1 | Versand über Resend mit dauerhafter Warteschlange, Wiederholung, ohne Doppelversand | Getestet | gegen nachgebautes Resend geprüft; echter Versand offen (M-07) |
| M-02 | 1 | HTML- und Textvorlagen im Design von ONYVIQ | Getestet | Darstellung in echten Mailprogrammen offen |
| M-03 | 1 | Signierte Webhooks: Zustellung, Rückläufer, Beschwerden | Getestet | gegen nachgebautes Resend geprüft; echter Versand offen (M-07); Sperren im Council aufhebbar |
| M-04 | 1 | Änderung der E-Mail-Adresse und Sicherheitsmails | Getestet | gegen nachgebautes Resend geprüft; echter Versand offen (M-07) |
| M-05 | 1 | Testbetrieb ohne Versand an echte Personen | Getestet | MAIL_MODE=test |
| M-06 | 1 | Einladung per E-Mail, Betriebswarnungen, freiwillige Zusammenfassung | Getestet | gegen nachgebautes Resend geprüft; echter Versand offen (M-07) |
| M-07 | 1 | Resend-Konto: API-Schlüssel, DNS, Webhook, Empfang | Extern blockiert | Betreiber und Codex, siehe RESEND.md |

## Kommunikation und Support

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| C-01 | 1 | Posteingang im Council: Empfang, Antworten, Entwürfe, Suche, Archiv, Spam | Getestet | gegen nachgebautes Resend geprüft; echter Empfang offen (M-07) |
| C-02 | 1 | Postfächer mit eigenen Rechten, vertrauliche Postfächer mit Protokoll | Getestet | – |
| C-03 | 1 | Sichere Anzeige und kontrollierte Anhänge | Getestet | nur Text, feste Dateitypen; keine Virenprüfung |
| C-04 | 1 | Zuweisung, interne Notizen, Status, Eingangsbestätigung, Statistik | Getestet | – |
| C-05 | 1 | Support-Tickets für Mitglieder und aus E-Mails | Getestet | – |
| C-06 | 2 | Bearbeitungszeiten und wiederkehrende Probleme | Getestet | – |

## Newsletter und Ankündigungen

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| N-01 | 2 | Newsletter: Einwilligung mit Double-Opt-in und Nachweis, Abmeldung | Getestet | abgeschaltet bis N-04 |
| N-02 | 2 | Newsletter: Entwurf, Vorschau, Testversand, Freigabe, Planung, Statistik | Getestet | abgeschaltet bis N-04 |
| N-03 | 2 | Ankündigungen in der App, getrennt vom Newsletter | Getestet | – |
| N-04 | 2 | Rechtliche Prüfung von Einwilligungstext und Impressum | Extern blockiert | fachliche Prüfung |

## Einstieg, Räume, Region, Wünsche

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| U-01 | 1 | Assistent nach der Registrierung, überspringbar und wieder aufrufbar | Getestet | – |
| U-02 | 1 | Räume: aktiv, zuletzt besucht, stumm, Filter, auch bei mehreren hundert Räumen | Getestet | mit 300 künstlichen Räumen geprüft |
| U-03 | 2 | Themenwelten vervollständigt ohne doppelte Räume | Getestet | – |
| U-04 | 2 | Freiwillige regionale Angaben, nie öffentlich | Getestet | – |
| U-05 | 1 | Installationsassistent je Gerät und Browser | Implementiert | Erkennung für 15 Geräte und Browser geprüft; Schritte auf echten Geräten offen |
| U-06 | 2 | Wünsche: vorschlagen, abstimmen, verfolgen; Prüfung im Council | Getestet | – |
| U-07 | 3 | Weitere Sprachen | Zurückgestellt | nur sinnvoll mit übersetzten Rechtstexten und mehrsprachiger Moderation; Oberfläche liegt vollständig im Quelltext vor |

## Insights, Export, Betrieb

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| I-01 | 1 | Insights: Besuche, aktive Konten, Rückkehr, Registrierung, Einstieg | Getestet | Bedeutung und Grenzen: INSIGHTS.md |
| I-02 | 1 | Insights: Geräte, Browser, Versionen, App-Nutzung, Technik | Getestet | Bedeutung und Grenzen: INSIGHTS.md |
| I-03 | 1 | Insights: Räume, Themen und Regionen, nur zusammengefasst | Getestet | Bedeutung und Grenzen: INSIGHTS.md |
| I-04 | 2 | Begründete Empfehlungen, Entscheidung bleibt beim Team | Getestet | Bedeutung und Grenzen: INSIGHTS.md |
| I-05 | 1 | Intelligence Export: ZIP, JSON, CSV, Bericht, Zeitplan, Aufbewahrung | Getestet | INTELLIGENCE_EXPORT.md |
| I-06 | 1 | Intelligence Export: Datenschutzfilter und Prüfung vor der Freigabe | Getestet | Namen in freien Titeln sind technisch nicht sicher erkennbar |
| I-07 | 1 | Intelligence Export: widerrufbarer Lesezugang mit Frist und Protokoll | Getestet | – |
| I-08 | 1 | Betriebsübersicht: Server, Datenbank, Backup, Dienste, Schwellen, Verlauf | Getestet | Werte des echten Servers offen |
| I-09 | 2 | Rechtliche Prüfung der Nutzungsstatistik | Extern blockiert | fachliche Prüfung, Datenschutzerklärung |

## Aus früheren Aufträgen

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| B-01 | 1 | Mobile Darstellung nach 0.8.3 (BUG-001) | Getestet | in drei Browser-Engines nachgestellt; Abnahme auf dem iPhone des Betreibers offen |
| B-02 | 2 | Safe Zone: Technik | Getestet | abgeschaltet |
| B-03 | 2 | Safe Zone: Aufnahmeverfahren, Personen, Recht | Extern blockiert | [Liste zur Freigabe](PROTECTED_SPACES.md#freigabe) |
| B-04 | 2 | Nachweise von Alter und Identität: Anbieter | Extern blockiert | Auswahl, Vertrag, rechtliche Prüfung; Schnittstelle vorhanden, abgeschaltet |
| B-05 | 2 | Schutz sensibler Räume | Getestet | serverseitig, auch vor dem Team |
| B-06 | 2 | Council, Meldungen, Widersprüche, Beschwerden | Getestet | – |
| B-07 | 2 | Moderationsteam und Probelauf | Extern blockiert | Personen |
| B-08 | 2 | Rollen, Ranks, Anerkennung | Getestet | Aufstieg nur durch geprüfte Beiträge |
| B-09 | 3 | Signal mit Verkehrsmeldungen | Getestet | abgeschaltet bis zur redaktionellen Freigabe |
| B-10 | 3 | Mini-Spiele in privaten Chats | Getestet | abgeschaltet bis zur Erprobung |
| B-11 | 2 | Termine und Erinnerungen | Getestet | – |
| B-12 | 2 | Mitteilungen und Push | Implementiert | Push auf echten Geräten offen |
| B-13 | 2 | Passkeys und zweiter Faktor | Getestet | echte Geräte offen |
| B-14 | 3 | Private Bilder | Getestet | abgeschaltet bis zur Freigabe |
| B-15 | 2 | Barrierefreiheit | In Bearbeitung | axe und Tastatur ohne Befund; Screenreader auf echten Geräten offen |
| B-16 | 3 | CSS zusammenführen | Getestet | keine ungenutzten Klassen mehr; weiteres Zusammenlegen ohne erkennbaren Nutzen |
| B-17 | 2 | Suche im gesamten Verlauf | Getestet | p95 65 ms bei 1 Mio. Nachrichten; Wortteile nur in den letzten 5.000 |
| B-18 | 1 | Backup, Wiederherstellung, Rollback | Getestet | in der CI; Probe auf dem VPS offen |
| B-19 | 1 | Alarm nach außen | Implementiert | Rest auf dem VPS: ALERT_URL |
| B-20 | 1 | Rechtstexte | Extern blockiert | Entwürfe liegen vor |
| B-21 | 1 | Unabhängige Sicherheitsprüfung | Extern blockiert | – |
| B-22 | 1 | Leistung auf dem VPS | Extern blockiert | in nachgebildeten Grenzen gemessen, nicht auf dem Server |
| B-23 | 2 | Vereinzelter Zeitablauf im Browsertest der Safe Zone | Zurückgestellt | nicht mehr aufgetreten: neun gezielte Wiederholungen, eine davon unter Überlast; bei erneutem Auftreten zeigt der Test ein Bild |
| B-24 | 3 | Mehrere Server | Zurückgestellt | derzeit nicht nötig |
| B-25 | 3 | Store-Apps | Zurückgestellt | derzeit nicht nötig |
| B-26 | 2 | Test mit fünf Personen, Probe des Handbuchs durch eine zweite Person | Extern blockiert | Personen |

## Prüfung und Übergabe

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| Q-01 | 1 | Server-, Browser- und Oberflächentests für alle neuen Bereiche | Getestet | QUALITY_0.9.0.md |
| Q-02 | 1 | Update 0.8.3 auf 0.9.0, Rollback, Wiederherstellung | Getestet | CI mit dem echten Release 0.8.3; auf dem VPS offen |
| Q-03 | 1 | Last, Dauerlauf und Speicher unter Grenzen des VPS | Getestet | in nachgebildeten Grenzen, siehe B-22 |
| Q-04 | 1 | Übergabe an Codex, Betriebsunterlagen, Paket mit Prüfsumme | Implementiert | CODEX_HANDOVER_0.9.0.md; Installation durch Codex offen |
