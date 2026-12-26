# Entwicklungsstand v0.8.1 (Release Candidate)

> **Archiv.** Den aktuellen Stand aller Aufgaben führt [TASKS.md](TASKS.md).

Stand: 25.12.2026, Branch `develop/alpha`. `main` und die öffentliche Demo sind unverändert.

**Bereit:** Server, Live-App und Betriebswerkzeuge sind entwickelt und automatisiert geprüft.
**v0.8.1:** keine neuen Module, sondern Fehlerbehebung, Sichtprüfung aller Oberflächen, Dauerlauf und Vorbereitung der Installation ([Anleitung](VPS_ERSTEINRICHTUNG.md)). Die Module aus v0.8 stehen in der [Erweiterungsmatrix](EXTENSION_MATRIX.md). Nachweise und Safe Zone sind abgeschaltet.
**Release Candidate** heißt: technisch bereit zur Installation. Eine rechtliche, organisatorische oder externe Freigabe ist damit nicht verbunden.
**Fehlt für die geschlossene Alpha:** Installation auf dem VPS, Domain, geprüfte Rechtstexte ([Entwürfe](rechtsentwuerfe/README.md) liegen vor), Moderationsteam, Prüfung auf echten Telefonen.

## Statusbegriffe

| Status | Bedeutung |
|---|---|
| Offen | nicht begonnen |
| In Bearbeitung | ein Teil ist fertig, der Rest benannt |
| Implementiert | fertig, aber nicht vollständig nachweisbar geprüft |
| Getestet | automatisierte Prüfung bestanden ([Testbericht](TEST_REPORT.md)) |
| Abgenommen | vom Betreiber auf dem echten Server bestätigt |
| Extern blockiert | braucht Server, Geräte, Personen oder Fachleute |

Noch ist nichts „Abgenommen“, weil es noch keinen Zielserver gibt.

## Matrix der 38 Aufgaben

| Nr. | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|
| P0-01 | Rechtlicher Rahmen | Extern blockiert | Neun [Entwürfe](rechtsentwuerfe/README.md) passend zur Technik; Betreiberangaben und fachliche Prüfung fehlen |
| P0-02 | Oberfläche von der Demo entkoppeln | Getestet | Zwei Adapter, zwei Builds |
| P0-03 | Servergrundlage | Getestet | Servertests, Installation in der CI |
| P0-04 | Datenbankschema und Migrationen | Getestet | wiederholt, parallel, fehlerhaft, verändert; Bestand aus v0.6 und v0.7 übernommen, Update vom echten v0.8.0 in der CI |
| P0-05 | Konten und Sitzungen | Getestet | Servertests, zwei unabhängige Browser |
| P0-06 | Rechte serverseitig | Getestet | Servertests aus Sicht fremder Konten; geschützte Räume auch vor dem Team verschlossen |
| P0-07 | Echtzeit und Global Chat | Getestet | gleichzeitige Schreiber, Abbruch, Neustart |
| P0-08 | Private Nachrichten und Kontakte | Getestet | Dritte erhalten keinen Inhalt, Block wirkt sofort |
| P0-09 | Spam- und Täuschungsschutz | Getestet | Limits je Konto und Adresse, ähnliche Namen |
| P0-10 | Wirksame Moderation | Getestet | Pause, Raumverbot, Einschränkung, Sperre, Widerspruch |
| P0-11 | Löschung, Auskunft, Fristen | Getestet | auch nach Einspielen eines alten Backups; Fristen rechtlich zu bestätigen |
| P0-12 | VPS, Domain, TLS | Extern blockiert | Skripte in der CI geprüft; echtes Zertifikat braucht die Domain |
| P0-13 | Auslieferungsprozess | Implementiert | Update vom vorherigen echten Release, Rollback und gleiche Datei auf zwei Rechnern in der CI geprüft; Rest: Branch-Schutz für `main` in GitHub einschalten |
| P0-14 | Backup und Wiederherstellung | Getestet | verschlüsselt, in der CI zurückgespielt, auch auf einem gelöschten Server; zweiter Ort beim Einrichten |
| P0-15 | Logging und Monitoring | Implementiert | Ausfälle und Fehler in der App werden erfasst, ohne Personenbezug; Rest auf dem VPS: `ALERT_URL`, externe Prüfung |
| P0-16 | Sicherheitshärtung, externe Prüfung | Extern blockiert | Härtung umgesetzt; unabhängiger Test fehlt |
| P0-17 | Demo und Produkt trennen | Getestet | Build bricht bei Demo-Inhalten ab |
| P0-18 | Kritische Frontendfehler | Getestet | Liste unten |
| P0-19 | Integrations- und Lasttests | Implementiert | Gesamtsystem unter nachgebildeten Grenzen, Dauerlauf mit Neustarts, Abstürzen und Stillstand der Datenbank geprüft; Rest: Messung auf dem VPS |
| P0-20 | Moderationsbetrieb | Extern blockiert | Personen und Probelauf nötig |
| P1-01 | Räume | Getestet | Mitgliedschaft, Slow Mode, Schließen, Host nur im eigenen Raum |
| P1-02 | Profile und Privatsphäre | Getestet | Schalter aus Sicht eines zweiten Kontos |
| P1-03 | Administration | Getestet | alle täglichen Aufgaben ohne Konsole, im Browser geprüft |
| P1-04 | Benachrichtigungen | Implementiert | Mitteilungen in der App und Regeln getestet; Push auf echten Geräten offen |
| P1-05 | PWA und Versionswechsel | Getestet | Offline-Start und Update ohne Verlust des Entwurfs |
| P1-06 | Echte Geräte und Browser | Extern blockiert | Safari- und Firefox-Engine in der CI; echte Geräte fehlen |
| P1-07 | Barrierefreiheit | In Bearbeitung | axe und Tastaturweg ohne Befund; vier ganze Nachrichten bei 200 % Zoom (640 × 400); Rest: Screenreader |
| P1-08 | Onboarding | Implementiert | Einladungslink, erste Schritte und feste Termine getestet; Test mit fünf Personen fehlt |
| P1-09 | Ladegröße | Getestet | 115,8 kB gzip (vorher 119,9), Grenze 120 kB in jedem Build |
| P1-10 | Betriebshandbuch | Implementiert | Probe durch eine zweite Person fehlt |
| P2-01 | Private Bilder | Getestet | nur technische Grundlage, abgeschaltet |
| P2-02 | CSS zusammenführen | In Bearbeitung | wirkungslose Regeln entfernt, 7 % kleiner statt der angestrebten 25 %; Bildvergleich ohne Abweichung |
| P2-03 | Suche im gesamten Verlauf | Getestet | p95 65 ms bei 1 Mio. Nachrichten |
| P2-04 | Ränge und Reputation | Getestet | Aufstieg nur durch geprüfte Beiträge, nie durch Nachrichtenmenge; keine Rechte |
| P2-05 | Passkeys und Zwei-Faktor | Getestet | Einrichten, Anmelden, Verlust, Rückweg über das Passwort; echte Geräte offen |
| P3-01 | ONYVIQ Signal | Getestet | eigenes Modul mit Vier-Augen-Freigabe, abgeschaltet bis zur Freigabe |
| P3-02 | Mehrere Server | Offen | derzeit nicht nötig |
| P3-03 | Store-Apps | Offen | – |

**Summe:** 23 Getestet · 6 Implementiert · 2 In Bearbeitung · 5 Extern blockiert · 2 Offen · 0 Abgenommen

Zusätzlich entstanden ist das Modul **Spiele** (kleine Runden im privaten Gespräch). Es ist getestet und standardmäßig abgeschaltet.

## Behobene Fehler

- Kontosperren und Schreibpausen wirken sofort, auch in offenen Sitzungen.
- Ohne Verbindung steht „wird gesendet“ statt „gesendet“. Nach dem Wiederverbinden wird genau einmal zugestellt.
- Online-Status, Lesebestätigung, Interessen und Anfragen folgen den Schaltern.
- Beschädigte Links führen zurück in die App statt auf eine leere Seite.
- Entwürfe, Filter und Emojis verschwinden beim Abmelden und Zurücksetzen.
- Regeln gelten nicht mehr nur im Eingabefeld.
- Täuschend ähnliche Nicknames werden abgelehnt, harmlose wie „Steamfan“ angenommen.
- Blockieren und Entblocken endet nicht mehr in einer Sackgasse.
- Niemand entscheidet Fälle gegen sich selbst. Eskalierte Fälle brauchen eine höhere Rolle.
- Bearbeiten ist im Slow Mode möglich. Hosts erreichen ihren Bereich.
- Zusammengesetzte Emojis bleiben erhalten.
- Die Registrierung beginnt oben. Die Demo-Kennzeichnung ist auch mobil sichtbar.
- Lange offene Apps suchen regelmäßig nach neuen Versionen.
- **Neu in v0.8.1:**
  - Nach einer Unterbrechung konnte in einem ruhigen Raum die letzte Nachricht fehlen, bis die nächste kam. Das geschah, wenn das Nachholen fehlschlug oder die neueste Seite lud, während noch etwas eintraf.
  - Antwortete die Datenbank beim Abonnieren eines Raums nicht, blieb die Verbindung offen, aber stumm. Jetzt verbindet sich die App neu.
  - Änderte sich eine Nachricht zweimal kurz nacheinander, fragten alle Apps gleichzeitig unnötig beim Server nach.
  - In einem belebten Chat rutschte der Verlauf unter dem Finger weg, und das Antippen einer Nachricht ging ins Leere.
  - In der Kontenverwaltung schloss sich das Fenster eines Kontos, wenn eine ältere Antwort der Liste verspätet eintraf oder das Konto durch die eigene Änderung aus dem Filter fiel.
  - Jede Anmeldung mit Passwort ließ Speicher beim Prozess, bis zu 115 MB. Es war kein Leck im Programm, sondern die Speicherverwaltung des Systems.
  - Bei 200 % Zoom und auf sehr kleinen Telefonen waren Teile der Navigation abgeschnitten.
  - Der Hinweis auf eine neue Version war auf dem Telefon breiter als der Bildschirm.
  - Unterlängen in Raumnamen waren abgeschnitten, etwa bei „g“.
  - In SAPHIR erschienen Fenster und Karten im Braunton von OBSIDIAN.
  - Die Farbe der Browserleiste passte nach einem Themenwechsel nicht zum Theme.
  - Listen und Formulare im Council liefen auf dem Telefon ineinander.
  - Die Zahl der Anwesenden fehlte im Raum für bis zu drei Sekunden.
  - Nach einem Rollback blieben die Dienstdateien der neueren Version aktiv.
  - Nach Totalverlust musste der Geheimschlüssel von Hand übertragen werden. Jetzt übernimmt ihn `restore --new-server`.
- **Neu in v0.8:**
  - Auf dem Startbildschirm fehlten die Räume.
  - Wer aufgenommen wurde, während die Seite offen war, sah die Räume des Bereichs erst nach dem Neuladen.
  - Wer einen Raum in dem Moment öffnete, in dem er geschützt wurde, sah eine Fehlermeldung statt der Tür mit der Anfrage.
  - Schloss ein geschützter Bereich, konnte die App von Mitgliedern auf anderen Seiten schon geladene Beiträge noch bis zu sechs Sekunden zeigen.
  - Ein Druck auf Escape konnte zwei übereinanderliegende Fenster zugleich schließen.
  - Eine einzelne Person hätte einen geschützten Bereich öffnen können, ohne dass jemand anderes über Beschwerden entscheidet. Jetzt braucht es zwei.
  - Nach einer Rückkehr zu v0.7 wären geschützte Räume offen gewesen. Die Datenbank verbirgt sie jetzt vor älteren Versionen.
- **Neu in v0.7:**
  - Beim Neustart brach der Server laufende Anfragen ab. Eine gespeicherte Nachricht konnte wie fehlgeschlagen aussehen. Jetzt wird erst fertig gearbeitet.
  - Eine abgebrochene Löschfrage galt für die nächste Nachricht weiter, ein Tippen genügte dann zum Löschen.
  - Maßnahmen gegen ein Konto fehlten in den Mitteilungen.
  - Am Desktop verdeckte die Werkzeugleiste eigener Nachrichten Name und Text.
  - Dialoge zogen schnellen Nutzern das Eingabefeld weg.
- **Während der Entwicklung von v0.6 gefunden:** Die Suche nach seltenen Wörtern brauchte bei 1 Mio. Nachrichten über 3 Sekunden (jetzt 65 ms). Ein anderer Webserver auf Port 80 oder fehlendes IPv6 hätte die Installation abgebrochen.

## Bekannte Grenzen

- Bei dauerhaft mehr als etwa 115.000 Nachrichten am Tag reichen 30 GB Speicherplatz nicht für 90 Tage ([Rechnung](TEST_REPORT.md#dauerlauf)).
- Kapazität auf dem VPS ist nicht gemessen ([Messwerte](TEST_REPORT.md#ressourcen)).
- Das Alter ist eine Selbstauskunft. Für echte Nachweise fehlt der Anbieter.
- Pseudonyme in der Safe Zone schützen vor anderen Mitgliedern, nicht vor Personen mit Zugang zur Datenbank.
- Der Start der App nutzt 115,8 von 120 kB. Größere neue Funktionen gehören in nachgeladene Teile.
- Private Nachrichten sind nicht Ende-zu-Ende-verschlüsselt.
- Ältere Nachrichten als die letzten 5.000 eines Raums findet die Suche nur nach ganzen Wörtern.
- Bei sehr niedriger Ansicht (quer gehaltenes Telefon, 640 × 360) sind drei Nachrichten ganz und eine teilweise sichtbar.
- Ein Server ohne Ausfallersatz: Bei Updates ist die Verbindung für einige Sekunden unterbrochen.
- Herkunft und Lizenz der Demo-Porträts sind nicht bestätigt. Sie sind nur in der Demo enthalten.
