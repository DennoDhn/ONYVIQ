# Changelog

Bis v0.5.0 gab es nur die Demo ohne echte Konten und ohne echten Nachrichtenaustausch.

## 0.11.0 – 26.12.2026

Öffentliche Vorstellung, Vorregistrierung und Startsteuerung. Enthält 0.8.3, 0.9.0 und 0.10.0 vollständig. Installation: [docs/CODEX_HANDOVER_0.11.0.md](docs/CODEX_HANDOVER_0.11.0.md), Bedienung: [docs/LAUNCH_CONTROL.md](docs/LAUNCH_CONTROL.md), Prüfung: [docs/QUALITY_0.11.0.md](docs/QUALITY_0.11.0.md).

### Neu
- **Öffentliche Seite** mit echten Ansichten, geplantem Start und Countdown.
- **Vorregistrierung** mit Bestätigung per E-Mail und persönlicher Warteseite. Die Community bleibt geschlossen.
- **Council → Start**: drei Stufen, Voraussetzungen, Grenzen, erste Gruppe, Wartungsseite, Zahlen. Der Termin schaltet nichts von selbst.
- **Gründungsauszeichnungen**: Titel, Siegel, Profilrahmen, Namensfarbe. Einmalig, ohne Rechte.
- **`sudo onyviq legal`** prüft und veröffentlicht die Rechtstexte des Betreibers.
- Trailer, Werbebilder und Vorschaubild für geteilte Links.

### Geändert
- Suchmaschinen dürfen die Startseite lesen. Nach dem Update `sudo onyviq https` ausführen.
- Der frühere Alpha-Titel „Gründungsmitglied“ heißt „Alpha-Mitglied“.
- `sudo onyviq rollback` sperrt wartende Konten, bevor eine ältere Version startet.

Nach dem Update ist alles davon ausgeschaltet.

## 0.10.0 – 26.12.2026

ModBOT, Anerkennung, eigene Startansicht und überarbeitete Gestaltung. Enthält 0.9.0 vollständig. Prüfung: [docs/QUALITY_0.10.0.md](docs/QUALITY_0.10.0.md), Gestaltung: [docs/DESIGN_0.10.0.md](docs/DESIGN_0.10.0.md), Installation: [docs/CODEX_HANDOVER_0.10.0.md](docs/CODEX_HANDOVER_0.10.0.md).

### Neu
- **ModBOT**: privates Fenster im Chat für Hilfe, Schutz und Feedback, mit Befehlen über `/`. Nichts davon wird gesendet. Geführtes Melden, Ruhemodus, Hinweise nach festen Regeln. Über Maßnahmen entscheiden Menschen.
- **Mein ONYVIQ**: eigene Startansicht, auf allen Geräten gleich.
- **Fortschritt**: Level, Rang, Titel, Abzeichen und Aussehen, klar getrennt von Rollen und Rechten.
- **Termine** auch außerhalb von Räumen, mit Zusagen und Prüfung durch das Team.
- **Verkehr**, **Marktplatz** und **Anzeigen** entwickelt, abgeschaltet.
- Council: Bereiche dafür, auf dem Desktop mit fester Gliederung. Insights, Empfehlungen und Export (Schema 1.1) um sechs Bereiche erweitert.

### Geändert
- Eigenes Symbolsystem, ruhigere Ansichten, eine hervorgehobene Handlung je Ansicht.
- Navigation auf dem Handy: Global, Räume, Mein, Privat, Profil.

### Behoben
- Auf Handys verschwand der Umschalter „Entdecken / Meine / Favoriten“, sobald die Raumliste länger war als der Bildschirm. Der Fehler bestand schon in früheren Versionen.
- Der Chat blieb gelegentlich stehen, obwohl niemand gescrollt hatte. Jetzt läuft er mit, bis jemand selbst nach oben scrollt.

## 0.9.0 – 26.12.2026

Ausbau zur vollständigen Plattform. Stand aller Aufgaben: [docs/TASKS.md](docs/TASKS.md), Prüfung: [docs/QUALITY_0.9.0.md](docs/QUALITY_0.9.0.md), Installation: [docs/CODEX_HANDOVER_0.9.0.md](docs/CODEX_HANDOVER_0.9.0.md).

### Neu
- **E-Mail über Resend** mit dauerhafter Warteschlange, Zustellstatus, Testbetrieb und einheitlichen Vorlagen. Ohne Schlüssel bleibt der Versand aus.
- **Postfächer im Council** mit eigenen Rechten; Datenschutz und Sicherheit vertraulich und mit Protokoll.
- **Hilfe und Support**: Anfragen in der App und per E-Mail in einem Verlauf.
- **Erste Schritte** nach der Registrierung, überspringbar und wieder aufrufbar.
- **Räume**: Aktivität, zuletzt besucht, stumm, Filter und Suche, die einen Tippfehler verzeiht, auch bei mehreren hundert Räumen.
- **Freiwillige Region** für Vorschläge, nie öffentlich.
- **Wünsche** vorschlagen, abstimmen, verfolgen.
- **Ankündigungen** in der App. **Newsletter** mit doppelter Bestätigung, abgeschaltet bis zur rechtlichen Prüfung.
- **Installationshilfe** passend zu Gerät und Browser.
- **Insights, Empfehlungen und Betriebsübersicht** ohne fremde Dienste. Kleine Gruppen bleiben verborgen, Widerspruch im Profil.
- **Intelligence Export** mit Datenschutzprüfung und befristetem Lesezugang.
- Neue Rollen: `mailagent`, `privacyofficer`, `securityofficer`, `newseditor`, `analyst`.
- E-Mail-Adresse ändern, Sicherheitsmails, Einladung per E-Mail.

### Geändert
- Der Council ist in Gruppen gegliedert und lädt seine Bereiche einzeln.
- Eine einzige Aufgabenliste ersetzt die Matrizen aus 0.8.

## 0.8.3 – 26.12.2026

Mobile Fehlerbehebung und Update-Weg. Einzelheiten: [docs/QUALITY_0.8.3.md](docs/QUALITY_0.8.3.md).

### Behoben
- Browser mit einer älteren gespeicherten Version blieben auf der Startseite dauerhaft bei ihr und zeigten dort keinen Hinweis (Ursache von BUG-001 nach 0.8.2).
- Der Lichtbogen der Startseite zählt nicht mehr zur Größe der Seite.
- Eingaben mit mindestens 16 px auch auf großen Handys im Querformat und auf Tablets, damit iOS nicht hineinzoomt.
- Audit auf dem Handy ohne seitliches Schieben, Auswahlfelder in jedem Browser gleich, „Sympathisch“ in einer Zeile, nur noch ein Rahmen im Suchfeld.
- Fast gleichzeitige Reaktionen auf dieselbe Nachricht lösen keine unnötigen Nachfragen mehr aus.

### Verbessert
- Beim Öffnen kommt die Seite vom Server. Ohne oder mit langsamem Netz startet die gespeicherte.
- Offene Seiten bieten eine neue Version an, auch vor der Anmeldung. Nichts lädt von selbst neu.
- Die geladene Version steht unter Profil → App und auf der Startseite.
- Tests vom echten Bestand 0.8.1 und 0.8.2 aus, in Chromium, WebKit und Firefox.

## 0.8.2 – 26.12.2026

Korrekturen aus der Qualitätsprüfung: [docs/QUALITY_0.8.2.md](docs/QUALITY_0.8.2.md).

## 0.8.1 – 26.12.2026 (Release Candidate)

Stabilisierung vor der Installation. Keine neuen Module. Noch nicht in Betrieb.

### Verbessert
- Start der App 115,8 statt 119,9 kB, seltene Funktionen laden bei Bedarf.
- Vier ganze Nachrichten bei 200 % Zoom, einheitliche Council-Ansichten in allen drei Themes.
- Der Server gibt den Speicher von Passwortprüfungen sofort zurück.
- Das Release-Paket ist auf jedem Rechner Byte für Byte gleich.
- Nach Abbrüchen und Störungen der Datenbank holt die App alles nach, auch in ruhigen Räumen.
- `onyviq restore --new-server` baut nach Totalverlust einen neuen Server aus dem Backup auf. Rollback stellt auch die Dienstdateien zurück.
- Kompakte [Anleitung für die Ersteinrichtung](docs/VPS_ERSTEINRICHTUNG.md).

### Behoben
- Liste in [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md#behobene-fehler).

## 0.8.0 – 25.12.2026

Community, Vertrauen und geschützte Räume. Noch nicht in Betrieb. Stand: [Erweiterungsmatrix](docs/EXTENSION_MATRIX.md).

### Neu
- **Themenwelten** mit Unterthemen, Folgen, Suche und Vorschlägen aus freiwilligen Angaben.
- **Raumarten** von offen bis geschützt, mit Regeln, Vorlagen, Einladungen, eigener Moderation, Archiv und Raumanträgen.
- **Zugänge:** befristete Freigaben, Entzug mit sofortiger Wirkung, Begründung und Beschwerde.
- **Nachweise** für Volljährigkeit und Identität, unabhängig vom Anbieter. Abgeschaltet.
- **Safe Zone für Frauen** mit Aufnahmeverfahren, Pseudonymen und eigener Moderation. Abgeschaltet.
- **Council:** Struktur, Zugänge, Bereiche und Module im laufenden Betrieb.
- **Startbildschirm** mit Räumen und direktem Einstieg in die Themenwelten.

### Behoben
- Liste in [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md#behobene-fehler).

## 0.7.0 – 25.12.2026

Vervollständigung vor der Installation auf dem Server. Noch nicht in Betrieb.

### Neu
- **Mitteilungen** in der App: Erwähnungen, Antworten, Entscheidungen des Teams.
- **Passkeys** zum Anmelden und als zweiter Faktor.
- **Einladungslinks** und erste Schritte für neue Mitglieder, Termine mit Erinnerung.
- **Ränge** steigen durch geprüfte Beiträge, nie durch die Menge der Nachrichten.
- **Verwaltung** vollständig: Konten, Räume, Termine, Einladungen, Widersprüche, Betrieb.
- **ONYVIQ Signal** und **Spiele** als eigene Module, beide abgeschaltet.
- **Entwürfe** für Rechtstexte, Regeln und Moderation, ausdrücklich ungeprüft.

### Verbessert
- 7 % weniger CSS bei unverändertem Aussehen, mehr sichtbare Nachrichten bei starkem Zoom.

### Behoben
- Liste in [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md#behobene-fehler).

## 0.6.0 – 25.12.2026

Erste Version mit eigenem Server. Noch nicht in Betrieb. Stand: [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md).

### Neu
- **Server** (Node.js, PostgreSQL): Konten mit Einladung, Sitzungen, zweiter Faktor, Echtzeit-Chat, Räume, private Nachrichten nach Zustimmung, Suche, Auskunft und Löschung.
- **Moderation wirkt:** Verwarnung, Schreibpause, Raumverbot, Einschränkung, Sperre, Widerspruch, Protokoll.
- **Live-App** als eigener Build ohne Demo-Inhalte. Fehlende Verbindung wird klar angezeigt.
- **Betrieb:** Einrichtung für Ubuntu 24.04, Update mit selbsttätiger Rückkehr, Rollback, verschlüsselte Backups, Überwachung.
- **CI:** Servertests, Browsertests in drei Engines, vollständige Probeinstallation.

### Verbessert
- Kleinerer Start, Telefone im Querformat, Tastaturbedienung der Nachrichtenliste, Verhalten der Bildschirmtastatur.

### Behoben
- Die gefundenen Fehler der Demo, Liste in [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md#behobene-fehler).

## 0.5.0 – 19.12.2026

Umsetzung der verbindlichen Produktentscheidungen vom 19.12.2026. Details, Messwerte und offene Punkte: [docs/v0.5.md](docs/v0.5.md).

### Produkt
- **Nur 18+.** Neue simulierte Registrierung mit Vorname, Nachname, Nickname, Geburtsdatum, E-Mail, Passwort, Bestätigung der Volljährigkeit und Zustimmung zu den Nutzungsbedingungen. Ein angegebenes Alter unter 18 wird abgelehnt. Die Selbstauskunft wird nirgends als geprüft dargestellt. Gespeichert werden lokal nur Nickname, Interessen und der Zeitpunkt der Bestätigung.
- **Jugendbereich entfernt** (Chat, Räume, Persona, Altersbereichs-Logik). Keine Altersabzeichen, keine Prüfstufen.
- **Private Kommunikation:** Bilder erst nach Zustimmung der empfangenden Person, verdeckt bis zum Antippen, Zustimmung je Gespräch zurücknehmbar. Bilder und Kontaktanfragen lassen sich im Profil vollständig abschalten.
- **Rechte:** besondere Rollen wirken nur nach gesonderter Rollenprüfung. Eingeschränkte Konten dürfen nur noch melden. Rang, Titel und Kosmetik verleihen weiterhin keine Rechte.
- **ONYVIQ Signal vorbereitet** (Typen, Regeln, Dienstvertrag), per Feature-Flag ausgeblendet. Fiktive Einträge können nie als echte Meldung erscheinen. Seite mit `noindex`.

### Design
- **Drei Themes:** OBSIDIAN (Haupttheme), SAPHIR, PLATIN, jeweils mit eigener Senden-Klinge, Metall, Lichtkante, Monogrammen und Logo-Facetten.
- **Zwei Effektstufen:** Ruhig (ohne Animation) und Lebendig (Mikroanimationen). Reduzierte Bewegung bleibt.
- **Marke:** Die Wortmarke lautet nur ONYVIQ, die Unterzeile „ECLIPSE“ ist entfernt.
- **Asset-Paket:** 16 synthetische Porträts für gekennzeichnete fiktive Personas, Licht- und Glitzer-Grafiken je Metall.
- **Ränge** bleiben englisch (Member bis Legacy) mit deutschen Erklärungen.
- Neues Profil mit Identitätskarte, „Öffentlich“ und „Nie öffentlich“ sowie Sprungleiste.
- Mehr Platz für Nachrichten auf kleinen Telefonen (+22 % bei 320 × 640, +20 % bei 375 × 667).
- Raumtitel bis zu zwei Zeilen; lesbare Titel und Abzeichen; schlankere Antwortzitate; Raumaktionen im Menü.

### Behoben
- Unter Last (50 Nachrichten/s) ließ sich per Touch oder in kleinen Mausrad-Schritten nicht nach oben scrollen: Die Liste sprang zurück. Fehler bestand seit v0.4.0.
- In kurzen Gesprächen erschienen neue Nachrichten nicht, weil die Liste fälschlich einfror. Fehler bestand seit v0.4.0.
- Im Theme PLATIN war der aktive Navigationspunkt blasser als die inaktiven.
- Gesprächsfäden der Demo wiederholten sich nach wenigen Nachrichten. Jetzt 83 Fäden, frühestens nach etwa 120 Nachrichten eine Wiederholung.
- Die Taste „Anhalten“ verdeckte bei normaler Rate Text. Sie erscheint nur noch ab 1 Nachricht/s.

### Tests
- 54 Unit-Tests (vorher 34), 66 E2E-Tests auf Mobil und Desktop, darunter Registrierung, Ablehnung unter 18, Bildzustimmung, drei Themes, Effektstufen, Kontrast in allen Themes, Migration aus v0.4.0 und Scrollen unter Last.

## 0.4.0 – 19.12.2026 „ECLIPSE ULTRA“
Rekonstruierte Marke, Materialsystem, Lichtkanten, Signature-Effekte in drei Stufen, Senden-Klinge 2.0, Rang-Sigille. Details: [docs/eclipse-ultra.md](docs/eclipse-ultra.md).

## 0.3.0 – 19.12.2026 „ECLIPSE“
High-Fidelity-Umsetzung des ECLIPSE-Mockups: kurviger Kopf, Navigation mit Lichtkante, Schnellfilter, Senden-Klinge. Details: [docs/eclipse.md](docs/eclipse.md).

## 0.2.0 – 19.12.2026 „Facet“
Signature-Redesign: eigenes Token-System, Marke, Themes, Identität in Chat, Shell und Screens.

## 0.1.0 – 17.12.2026
Erste funktionsfähige Entwicklungsvorschau: Global Chat, Räume, Privat, Profil, Council, Demo Studio, PWA, Tests, Deployment über GitHub Pages.
