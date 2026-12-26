# ONYVIQ 0.8.2 · Abnahme der geschlossenen Alpha

Grundlage ist 0.8.1 (d6ee1e0b). Der Befundstatus bezeichnet den Code vor der Live-Abnahme. Tests mit künstlichen Konten verwenden eine eigene Datenbank. Keine Screenshots, Traces oder Aufzeichnungen der MFA-Einrichtung erstellen.

| BUG | Status | Änderung oder Grenze |
|---|---|---|
| 001 | Wieder geöffnet | Auf dem iPhone 11 weiterhin sichtbar. Ursache und Korrektur: [0.8.3](QUALITY_0.8.3.md). |
| 002 | Offen | Die drei Verlinkungen verwenden vorrangig konfigurierte URLs. Sonst sind gekennzeichnete Voransichten verfügbar. Betreiberangaben und fachliche Prüfung fehlen. |
| 003 | Extern blockiert | Inhaber muss selbst den zweiten Faktor bestätigen und Codes sicher verwahren. |
| 004 | Behoben | Council erklärt die Sperre und öffnet die Einrichtung direkt. |
| 005 | Behoben | Seitliche Sicherheitsabstände im Querformat für Einstieg, Inhalte und Dialoge. Physisches iPhone noch prüfen. |
| 006 | Behoben | Dialogspalten dürfen schrumpfen. Codes wechseln bei Bedarf in eine Spalte. |
| 007 | Behoben | QR-Code entsteht lokal. Kopieren nur durch Klick. |
| 008 | Behoben | Lange Fallauszüge brechen um. |
| 009 | Behoben | Eingaben auf kleinen Bildschirmen mit mindestens 16 px. Gerätezoom noch prüfen. |
| 010 | Behoben | Einstiegsschritte mit eigenen Hash-Adressen unterstützen die Zurück-Geste. |
| 011 | Behoben | Bei abgeschaltetem Mailversand erscheint kein Verweis auf eine nicht verfügbare Bestätigung. |
| 012 | Behoben | Direkter Council-Zugang vom Profil für berechtigte Rollen. |
| 013 | Behoben | Zusätzliche Bereichsauswahl auf schmalen Geräten. |
| 014 | Behoben | SAPHIR verwendet Themenfarben für eigene private Nachrichten. |
| 015 | Behoben | Einstieg in drei Engines an fünf Breiten prüfen, Dialoggeometrie ohne Klartext-Ausgabe testen. |
| 016 | Behoben | Direkter Sprung zur Sicherheit. Eine vollständige Aufteilung der Profilseite ist zurückgestellt. |
| 017 | Behoben | Von Mitteilungen direkt zurück zum Global Chat. |
| 018 | Behoben | Eigene Hinweise bei unbekannten oder deaktivierten Bereichen. |
| 019 | Behoben | Raum-Umschalter, Themenkarten und Nicknamen bei wenig Platz. |
| 020 | Offen | Höhere Reaktions- und Umschaltflächen. Durchgängig 44 px erfordern weitere Layouttests. |
| 021 | Offen | Rollenhinweise verständlicher formuliert. Weitere Fachbegriffe bleiben bis zur konsistenten Übersetzung bestehen. |
| 022 | Behoben | Audit mit deutschem Datum, Jahr und lokaler Uhrzeit. |
| 023 | Behoben | Nginx liefert Manifesttyp und robots.txt für die Alpha. Nach Update auch onyviq https ausführen. |
| 024 | Behoben | Desktop nutzt mehr Platz für Themenwelten, überzählige Logomarke und Zurück-Pfeil entfallen. |
| 025 | Offen | Systemhinweis, Onlinezahl und seitliche Abstände korrigiert. Formularabstände weiter prüfen. |

## Betrieb

Vor dem Update die Verschlüsselung des Backups und den Dienstzustand prüfen. Nur das Paket aus einem grünen CI-Lauf einschließlich Prüfsummendatei verwenden. Danach Version, Konten, Nachrichten, HTTPS, WebSocket, Manifest und Weiterleitungen prüfen. Bei Problemen mit dem Dienst das vorherige Release über onyviq rollback aktivieren und die Nginx-Konfiguration mit onyviq https erneuern.

Für die endgültigen Texte IMPRINT_URL, PRIVACY_URL und TERMS_URL sowie eine passende TERMS_VERSION hinterlegen. Entwürfe sind keine Freigabe. Die öffentliche Registrierung und nicht freigegebene Module bleiben deaktiviert.
