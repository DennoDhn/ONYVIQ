# Freigabematrix 0.11.0

Stand 26.12.2026. Jede Spalte gilt für sich. „Getestet“ heißt: automatisiert, mit künstlichen Daten, außerhalb des VPS. **Nichts ist abgenommen.** Abnahme heißt: vom Betreiber auf dem echten Server oder Gerät bestätigt.

| Modul | Implementiert | Automatisiert getestet | Pre-Release (nur zeigen) | Für den Community-Start vorbereitet | Extern blockiert durch | Noch nicht freigegeben |
|---|---|---|---|---|---|---|
| Öffentliche Seite | ja | ja | **ja**, sofort möglich | ja | – | – |
| Vorregistrierung, Warteseite, Bestätigung | ja | ja, gegen nachgebautes Resend | nach Freigabe | ja | Rechtstexte, Resend | bis `PREREGISTRATION_APPROVED` |
| Gründungsauszeichnungen | ja | ja | gezeigt als Vorschau | ja, Vergabe nach der Öffnung | – | – |
| Global Chat | ja | ja | gezeigt, Zugang gesperrt | ja | – | Öffnung |
| Räume, Themenwelten | ja | ja | gezeigt, Zugang gesperrt | ja | – | Öffnung |
| Private Nachrichten | ja | ja | gezeigt, Zugang gesperrt | ja, ohne Bilder | private Bilder: Verfahren und Recht | private Bilder |
| ModBOT | ja | ja | gezeigt, Zugang gesperrt | ja | Regeln an echten Gesprächen | Öffnung |
| Dashboard „Mein ONYVIQ“ | ja | ja | gezeigt, Zugang gesperrt | ja | – | Öffnung |
| Identity: Rang, Level, Titel, Rahmen | ja | ja | gezeigt, Zugang gesperrt | ja | – | Öffnung |
| Veranstaltungen | ja | ja | gezeigt, Zugang gesperrt | ja | – | Öffnung |
| Verkehr | ja, Meldungen von Mitgliedern | ja | nur als „kommt später“ | nein | amtliche Quelle mit Nutzungsrecht; zuständige Personen | ja, `FEATURE_TRAFFIC=false` |
| Marktplatz | ja, ohne Bezahlung | ja | nur als „kommt später“ | nein | Nutzungsbedingungen, Personen für die Prüfung | ja, `FEATURE_MARKET=false` |
| Werbung | ja | ja | nicht gezeigt | nein | rechtliche Prüfung, Verträge | ja, `FEATURE_ADS=false` |
| Minispiele | ja | ja | nur als „kommt später“ | nein | Abnahme durch den Betreiber | ja, `FEATURE_GAMES=false` |
| Support | ja | ja | ja, auch für Wartende per E-Mail | ja | Empfang über Resend | – |
| Newsletter | ja, Double-Opt-in | ja | nein | nein | rechtliche Prüfung des Textes | ja, `FEATURE_NEWSLETTER=false` |
| Kommunikationscenter (Postfächer) | ja | ja, gegen nachgebautes Resend | für das Team | ja | Resend, MX nach Prüfung vorhandener Postfächer | – |
| Insights und Intelligence Export | ja | ja | für das Team | ja | rechtliche Bewertung der Statistik | – |
| Nachweise, Safe Zone | ja | ja | nicht gezeigt | nein | Anbieter, Aufnahmeverfahren, Recht | ja |

## Freigabehindernisse

**Für die Vorregistrierung** (die Seite selbst kann ohne diese Punkte online gehen):

1. Impressum, Datenschutzerklärung und Nutzungsbedingungen mit den echten Angaben des Betreibers, fachlich geprüft. Entwürfe liegen bei, `sudo onyviq legal` hilft beim Veröffentlichen.
2. Resend im echten Betrieb, Domain bestätigt.
3. Bestätigungsmail auf dem echten Server geprüft.
4. Mailtarif: Mit 100 E-Mails am Tag sind 45 Vorregistrierungen am Tag möglich.

**Zusätzlich für die Öffnung am 28.12.2026:**

5. Moderation besetzt, mindestens zwei Personen mit zweitem Faktor.
6. Sicherung vom echten Server an anderer Stelle zurückgespielt.
7. Probelauf auf dem echten Server.
8. Rechtliche Freigabe des öffentlichen Betriebs: Jugendschutz und Altersprüfung, Pflichten nach DSA, Datenschutz-Folgenabschätzung.

**Empfohlen, aber offen:** externe Sicherheitsprüfung, Alarm von außen, echte Geräte einschließlich iPhone (BUG-001).
