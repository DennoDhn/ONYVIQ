# Lösch- und Aufbewahrungskonzept

> **ENTWURF – NICHT GEPRÜFT, NICHT VERÖFFENTLICHEN.** Dieser Text ist eine Arbeitsgrundlage und keine Rechtsberatung. Eine Fachperson muss ihn prüfen, bevor er gilt. Angaben in 【Klammern】 fehlen und stammen vom Betreiber. Technischer Stand: v0.10.0.

Die Fristen setzt der Server stündlich selbst um. Bei mehreren Werten steht der Name der Einstellung in `/etc/onyviq/onyviq.env`.

| Daten | Frist | Einstellung | Auslöser |
|---|---|---|---|
| Nachrichten in Räumen | 90 Tage | `ROOM_RETENTION_DAYS` | automatisch; gemeldete bleiben bis zum Abschluss des Falls |
| Private Nachrichten | ohne Frist | – | Person löscht Nachricht oder Konto |
| Konto nach Löschwunsch | 7 Tage Bedenkzeit | `DELETION_GRACE_DAYS` | automatisch |
| Abgeschlossene Fälle mit zitierter Nachricht | 180 Tage | `CASE_RETENTION_DAYS` | automatisch; länger, solange eine Maßnahme daraus wirkt |
| Maßnahmen und Widersprüche | ohne Frist | – | **offen** |
| Protokoll der Teamaktionen (Audit) | ohne Frist | – | **offen**; Datenbank verbietet Änderungen |
| Mitteilungen | 60 Tage | `NOTICE_RETENTION_DAYS` | automatisch |
| Erledigte Anträge auf Zutritt | 30 Tage nach Entscheidung | – | automatisch |
| Offene, nicht beendete Nachweisprüfungen | 2 Tage | – | automatisch |
| Abgelaufene oder entzogene Nachweise | 30 Tage | – | automatisch |
| Beendete Raumfreigaben | 180 Tage | `CASE_RETENTION_DAYS` | automatisch |
| Zugangsentscheidungen und Beschwerden | 180 Tage | `CASE_RETENTION_DAYS` | automatisch; länger bei offener Beschwerde, laufender Gültigkeit oder Ausschluss |
| Ausschluss aus einem geschützten Bereich | bis zur Aufhebung oder Löschung des Kontos | – | **offen** |
| Räume ohne Nachrichten | 90 Tage, dann Archiv | `ROOM_ARCHIVE_DAYS` | automatisch; das Archiv löscht nichts |
| Sitzungen | 30 Tage ohne Nutzung | – | automatisch, sofort bei Abmeldung |
| Links für Passwort und Bestätigung | mit Ablauf der Gültigkeit | – | automatisch |
| Zähler gegen Missbrauch | mit Ablauf des Fensters | – | automatisch |
| Prüfwert der E-Mail gesperrter, gelöschter Konten | 1 Jahr | – | automatisch |
| Termine und Erinnerungen | 30 Tage nach Ende | – | automatisch |
| Spiele | 7 Tage nach Ende oder letztem Zug | – | automatisch |
| Zurückgezogene Beiträge in Signal | 180 Tage | – | automatisch |
| Hinweise von ModBOT | 30 Tage, unbearbeitete 90 Tage | – | automatisch; ein daraus angelegter Fall folgt der Frist für Fälle |
| Verkehrsmeldungen | 30 Tage nach Ablauf | – | automatisch |
| Beendete oder abgelehnte Einträge im Marktplatz | 90 Tage | – | automatisch |
| Startansicht, Level, Auszeichnungen, Aussehen | bis zur Löschung des Kontos | – | automatisch |
| Fehlerberichte ohne Personenbezug | 30 Tage | – | automatisch |
| Messwerte des Betriebs | 14 Tage | – | automatisch |
| Support-Anfragen | 365 Tage nach Abschluss | `TICKET_RETENTION_DAYS` | automatisch |
| E-Mails im Council | 365 Tage nach der letzten Nachricht, Spam 30 Tage | `MAIL_RETENTION_DAYS` | automatisch; Anhänge liegen bei Resend 【Frist dort prüfen】 |
| Übersicht verschickter E-Mails | 90 Tage, Newsletter 400 Tage | – | automatisch; der Inhalt entfällt mit der Übergabe |
| Gesperrte E-Mail-Adressen (Prüfwert) | ohne Frist | – | **offen**; Freigabe im Council |
| Newsletter: unbestätigte Bestellung | 7 Tage | – | automatisch |
| Newsletter: Nachweis der Einwilligung (Prüfwert) | ohne Frist | – | **offen** |
| Aktive Tage (Prüfwert des Kontos) | 35 Tage | – | automatisch, sofort bei Widerspruch oder Löschung |
| Tagessummen der Statistik | 730 Tage | `METRICS_RETENTION_DAYS` | automatisch |
| Exportpakete | 14 Tage | `EXPORT_RETENTION_DAYS` | automatisch |
| Protokolle von Webserver und System | 14 Tage | logrotate, journald | automatisch |
| Sicherungskopien | 14 Tage | `KEEP_DAYS` | automatisch, am zweiten Ort 【dort einrichten】 |
| Entfernte Bilder (Modul aus) | bis zur nächsten vollen Stunde | – | automatisch |

## Was beim Löschen eines Kontos geschieht

**Weg:** E-Mail, Passwort, zweiter Faktor, Passkeys, Sitzungen, Profil, Texte aller Nachrichten, Bilder, Reaktionen, gespeicherte Nachrichten, Blockierungen, Mitteilungen, Dank, Erinnerungen, Spiele, Raumvorschläge, Push-Adressen, Nachweise, Freigaben, Anträge, Zugehörigkeit zu geschützten Bereichen, gefolgte Themen, Region, Newsletter, Stimmen, Support-Anfragen, aktive Tage. Vom Pseudonym bleibt eine leere Hülle ohne Verbindung.
**Bleibt:** ein Platzhalter „Gelöscht-…“, damit Gespräche anderer lesbar bleiben; Fälle, Maßnahmen und Protokoll nach ihren Fristen.
**Sicherungskopien:** Die Kennung gelöschter Konten steht in einer Datei neben der Datenbank. Nach dem Zurückspielen wird die Löschung wiederholt.

## Kontrolle

Einmal im Vierteljahr ein Testkonto anlegen, löschen und nach Ablauf der Frist prüfen, dass es verschwunden ist. Ergebnis mit Datum notieren.

## Offene Fragen für die Prüfung

- Fristen für Maßnahmen, Widersprüche und Protokoll. Vorschlag zur Diskussion: drei Jahre nach Ende des Jahres.
- Private Nachrichten ohne Frist: zulässig, oder nach längerer Inaktivität des Kontos löschen?
- Umgang mit lange ungenutzten Konten. Bisher werden sie nicht gelöscht.
- Aufbewahrung bei laufenden Ermittlungen.
