# Aufgabenmatrix 0.11.0

Stand 26.12.2026. Erzeugt aus [tasks.json](tasks.json) mit `npm run tasks`; Änderungen gehören dorthin.
Diese Liste ist die einzige laufend gepflegte. Sie ersetzt die Matrizen aus 0.8 (DEVELOPMENT_STATUS, EXTENSION_MATRIX).

| Status | Bedeutung | Anzahl |
|---|---|---|
| Offen | nicht begonnen | 2 |
| In Bearbeitung | ein Teil ist fertig, der Rest benannt | 1 |
| Implementiert | fertig, aber nicht vollständig nachweisbar geprüft | 5 |
| Getestet | automatisierte Prüfung bestanden | 76 |
| Abgenommen | vom Betreiber auf dem echten Server oder Gerät bestätigt | 0 |
| Extern blockiert | braucht Zugangsdaten, Server, Geräte, Personen oder Fachleute | 16 |
| Zurückgestellt | bewusst nicht Teil dieser Version | 4 |

Priorität: 1 zuerst, 3 zuletzt.

## Pre-Release und Start

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| L-01 | 1 | Öffentliche Vorstellungsseite mit echten Ansichten, geplantem Start und Countdown | Getestet | launch.spec in drei Engines, drei Themes, elf Bildschirmgrößen |
| L-02 | 1 | Vorregistrierung mit E-Mail-Bestätigung und persönlicher Warteseite, getrennt vom Zugang zur Community | Getestet | gegen nachgebautes Resend; benutzt das vorhandene Kontosystem |
| L-03 | 1 | Startsteuerung im Council: Stufen, Voraussetzungen, Grenzen, erste Gruppe, Wartung | Getestet | der Termin schaltet nichts; LAUNCH_CONTROL.md |
| L-04 | 1 | Gründungsauszeichnungen: einmalig, dauerhaft, ohne Rechte | Getestet | Neustart, Zeitraum und doppelte Vergabe im Servertest |
| L-05 | 2 | Zahlen zur Kampagne im Council, in Insights und im Export | Getestet | nur Summen, Gruppen ab 5 |
| L-06 | 1 | Rückweg auf ältere Versionen lässt Wartende nicht in die Community | Getestet | upgrade.sh in der CI mit den echten Paketen |
| L-07 | 2 | Trailer, Werbebilder, Vorschaubild für geteilte Links | Implementiert | docs/promo; Darstellung auf der Werbeplattform nicht geprüft |
| L-08 | 1 | Impressum, Datenschutzerklärung, Nutzungsbedingungen mit echten Angaben | Extern blockiert | Betreiber und Fachperson; verhindert die Vorregistrierung |
| L-09 | 1 | Resend im echten Betrieb und Bestätigungsmail geprüft | Extern blockiert | Codex; verhindert die Vorregistrierung |
| L-10 | 1 | Freigabe des öffentlichen Betriebs zum Community-Start | Extern blockiert | Recht, Moderation, Wiederherstellung, Probelauf: RELEASE_MATRIX_0.11.0.md |
| L-11 | 2 | Unbestätigte Vorregistrierungen nach einer Frist löschen | Offen | Frist legt der Betreiber fest |
| L-12 | 3 | Fenster eines Kontos im Council schloss sich in einem Test einmal nach dem Speichern | Offen | Ursache unbekannt, seither nicht wieder aufgetreten; gespeichert war richtig |

## ModBOT

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| A-01 | 1 | ModBOT als privates Fenster im Chat: Knopf, Befehle mit `/`, Nachrichtenmenü | Getestet | companion.spec in drei Engines; Befehle verlassen das Gerät nicht |
| A-02 | 1 | Hilfe, Schutz und Feedback, je nach Ort sortiert | Getestet | gepflegte Wissensbasis, Suche auf dem Gerät, keine KI |
| A-03 | 1 | Geführtes Melden mit Bestätigung und Stand | Getestet | mündet in dieselben Fälle wie bisher; geht auch ohne ModBOT |
| A-04 | 1 | Hinweise nach festen Regeln in fünf Stufen | Getestet | nur offene Räume, nie private Gespräche; keine Maßnahme ohne Menschen |
| A-05 | 2 | Ruhemodus mit Ende und Rückkehr zu den alten Einstellungen | Getestet | – |
| A-06 | 1 | Council: Räume, Befehle, Regeln, Wissen mit Versionen, Hinweise, Nutzung | Getestet | jede Änderung mit Begründung im Protokoll |
| A-07 | 2 | Regeln an echten Gesprächen einstellen | Extern blockiert | braucht den Betrieb; Quote unbegründeter Hinweise steht im Council |

## Identität und Mein ONYVIQ

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| P-01 | 1 | Level, Rang, Titel, Abzeichen, Rolle und Nachweis getrennt | Getestet | nichts davon verleiht Rechte; durch Servertest belegt |
| P-02 | 1 | Schutz vor Punkten durch Masse oder feste Paare | Getestet | Grenzen je Person, Tag und Monat |
| P-03 | 2 | Titel, Abzeichen und Aussehen im Council verwalten und vergeben | Getestet | – |
| P-04 | 1 | Mein ONYVIQ: Bereiche wählen, ordnen, Schnellzugriffe, auf allen Geräten gleich | Getestet | – |
| P-05 | 2 | Erste Schritte prägen die Startansicht, ohne Räume oder Werbung einzuschalten | Getestet | – |

## Verkehr, Termine, Markt

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| R-01 | 2 | Verkehrsmeldungen mit Ablauf, Bestätigung und genannter Quelle | Getestet | abgeschaltet bis zur Entscheidung des Betreibers |
| R-02 | 3 | Amtliche Verkehrsdaten automatisch übernehmen | Extern blockiert | Quelle mit Nutzungsrecht und Vertrag nötig; keine erfundenen Daten |
| R-03 | 2 | Termine auch außerhalb von Räumen: vorschlagen, prüfen, zusagen, merken | Getestet | – |
| R-04 | 2 | Marktplatz ohne Bezahlung, mit Prüfung und Kontakt über ONYVIQ | Getestet | abgeschaltet bis zu ergänzten Nutzungsbedingungen |
| R-05 | 3 | Anzeigen: gekennzeichnet, ohne Profilbildung, Freigabe durch zweite Person | Getestet | abgeschaltet |
| R-06 | 2 | Rechtliche Prüfung von Marktplatz und Anzeigen | Extern blockiert | fachliche Prüfung |

## Gestaltung

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| D-01 | 1 | Bestandsaufnahme und Gestaltungskonzept | Getestet | DESIGN_0.10.0.md mit Vorher und Nachher |
| D-02 | 1 | Eigenes Symbolsystem ohne fremde Sammlung | Getestet | Regeln prüft icons.test.ts |
| D-03 | 1 | Ansichten beruhigt, Council gegliedert, drei Themes erhalten | Getestet | Bildvergleich, axe |
| D-05 | 1 | Chat läuft mit, bis jemand selbst scrollt | Getestet | Fehler aus früheren Versionen, behoben, Test in drei Engines |
| D-04 | 1 | Umschalter in der Raumliste fiel auf Handys zusammen | Getestet | Fehler aus früheren Versionen, behoben, mit Test |

## Grundlage

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| G-01 | 1 | Bestandsaufnahme und zentrale Aufgabenmatrix | Getestet | diese Datei; `npm run tasks -- --check` in der CI |
| G-02 | 1 | Migrationen 004 bis 006, vorwärts; frühere Versionen bleiben darauf lauffähig | Getestet | Servertests und Update-Jobs der CI mit den echten Paketen |
| G-03 | 1 | Rollen und Rechte für Post, Datenschutz, Sicherheit, Newsletter, Auswertung | Getestet | Tabelle wird gegen den Code geprüft: permission-matrix.md |
| G-04 | 1 | Auskunft und Löschung für alle neuen personenbezogenen Tabellen | Getestet | Servertest über alle neuen Tabellen; Widerspruch löscht gezählte Tage |
| G-05 | 1 | Startgröße der App unter 120 kB, neue Bereiche nur bei Bedarf | Getestet | 118,0 kB, Grenze im Build geprüft |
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
| I-05 | 1 | Intelligence Export: ZIP, JSON, CSV, Bericht, Zeitplan, Aufbewahrung | Getestet | INTELLIGENCE_EXPORT.md, Schema 1.1 mit sechs neuen Bereichen |
| I-06 | 1 | Intelligence Export: Datenschutzfilter und Prüfung vor der Freigabe | Getestet | Namen in freien Titeln sind technisch nicht sicher erkennbar |
| I-07 | 1 | Intelligence Export: widerrufbarer Lesezugang mit Frist und Protokoll | Getestet | – |
| I-08 | 1 | Betriebsübersicht: Server, Datenbank, Backup, Dienste, Schwellen, Verlauf | Getestet | Werte des echten Servers offen |
| I-09 | 2 | Rechtliche Prüfung der Nutzungsstatistik | Extern blockiert | fachliche Prüfung, Datenschutzerklärung |

## Aus früheren Aufträgen

| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|---|
| B-01 | 1 | Mobile Darstellung nach 0.8.3 (BUG-001) | Getestet | in drei Browser-Engines nachgestellt, auch mit 0.11.0; Abnahme auf dem iPhone des Betreibers offen |
| B-02 | 2 | Safe Zone: Technik | Getestet | abgeschaltet |
| B-03 | 2 | Safe Zone: Aufnahmeverfahren, Personen, Recht | Extern blockiert | [Liste zur Freigabe](PROTECTED_SPACES.md#freigabe) |
| B-04 | 2 | Nachweise von Alter und Identität: Anbieter | Extern blockiert | Auswahl, Vertrag, rechtliche Prüfung; Schnittstelle vorhanden, abgeschaltet |
| B-05 | 2 | Schutz sensibler Räume | Getestet | serverseitig, auch vor dem Team |
| B-06 | 2 | Council, Meldungen, Widersprüche, Beschwerden | Getestet | – |
| B-07 | 2 | Moderationsteam und Probelauf | Extern blockiert | Personen |
| B-08 | 2 | Rollen, Ranks, Anerkennung | Getestet | Aufstieg durch Dank verschiedener Personen und geprüfte Beiträge, siehe P-01 |
| B-09 | 3 | Signal mit Verkehrsmeldungen | Getestet | abgeschaltet bis zur redaktionellen Freigabe |
| B-10 | 3 | Mini-Spiele in privaten Chats | Getestet | abgeschaltet bis zur Erprobung |
| B-11 | 2 | Termine und Erinnerungen | Getestet | – |
| B-12 | 2 | Mitteilungen und Push | Implementiert | Push auf echten Geräten offen |
| B-13 | 2 | Passkeys und zweiter Faktor | Getestet | echte Geräte offen |
| B-14 | 3 | Private Bilder | Getestet | abgeschaltet bis zur Freigabe |
| B-15 | 2 | Barrierefreiheit | In Bearbeitung | axe und Tastatur ohne Befund, auch in allen neuen Ansichten; Screenreader auf echten Geräten offen |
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
| Q-01 | 1 | Server-, Browser- und Oberflächentests für alle neuen Bereiche | Getestet | QUALITY_0.10.0.md |
| Q-02 | 1 | Update von 0.8.2, 0.8.3 und 0.9.0 auf 0.10.0, Rollback, Wiederherstellung | Getestet | CI mit den echten Paketen; auf dem VPS offen |
| Q-03 | 1 | Last, Dauerlauf und Speicher unter Grenzen des VPS | Getestet | in nachgebildeten Grenzen, siehe B-22 |
| Q-04 | 1 | Übergabe an Codex, Betriebsunterlagen, Paket mit Prüfsumme | Implementiert | CODEX_HANDOVER_0.10.0.md, führt 0.9.0 und 0.10.0 zusammen; Installation durch Codex offen |
