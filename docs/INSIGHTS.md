# ONYVIQ Insights

Zahlen für Betrieb und Entwicklung, ohne Personen zu verfolgen. Zu sehen unter Council → Insights, nur mit dem Recht `insights.read`. Abschaltbar mit `FEATURE_INSIGHTS=false`.

**Nicht enthalten:** Google Analytics, fremde Dienste, Werbekennungen, Geräte-Fingerabdrücke, gespeicherte IP-Adressen, Inhalte oder Beteiligte privater Gespräche, Aktivität in geschützten Räumen, Öffnungen von E-Mails.

## Gemessen, geschätzt, nicht messbar

| Kennzahl | Bedeutung | Art |
|---|---|---|
| App-Starts | Die Seite wurde geladen. Eine Person kann mehrmals starten | gemessen |
| Starts nach Mitglied und Gast | mit oder ohne Anmeldung beim Start | gemessen |
| **Besucher ohne Konto als Personen** | ohne Kennung nicht zählbar. ONYVIQ nennt deshalb nur Starts | nicht messbar |
| Aktive Mitglieder (Tag, 7 Tage, 30 Tage) | verschiedene Konten, die die App benutzt haben | gemessen, außer Widersprechende |
| Neue und wiederkehrende | Konto vom selben Tag oder älter | gemessen |
| Rückkehr nach 1, 7, 30 Tagen | Anteil der Konten, die genau an diesem Tag nach der Registrierung da waren; letzte 34 Tage | gemessen, bei kleinen Zahlen wenig aussagekräftig |
| Registrierung | Formular geöffnet, abgeschlossen, abgelehnt. Wer zweimal öffnet, zählt zweimal | gemessen, Quote geschätzt |
| Vorregistrierung | Aufrufe der Startseite, Formulare, Vorregistrierungen, bestätigte Adressen, Gründungsmitglieder ([LAUNCH_CONTROL.md](LAUNCH_CONTROL.md#zahlen)) | gemessen |
| Einstieg | erreichte Schritte, beendet, übersprungen | gemessen |
| Gerät, System, Browser, Bildschirm | aus der Browserkennung und fünf Größenklassen, nie miteinander verknüpft | geschätzt: Browser können sich anders ausgeben |
| Installationen | der Browser hat die Installation gemeldet. iPhone und iPad melden das nicht | Untergrenze |
| Als App benutzt | Start im App-Fenster | gemessen |
| Räume | Nachrichten im Zeitraum und davor, schreibende Personen je Tag im Mittel, Mitglieder | gemessen, nur offene und moderierte Räume |
| ModBOT | Öffnungen, Befehle, gelesene Antworten, abgebrochene Meldungen. Fragen werden nicht gespeichert, nur gezählt | gemessen |
| Rang, Level, Aussehen, Mein ONYVIQ | Verteilung zum heutigen Tag | gemessen, ab 5 Personen |
| Verkehr, Termine, Marktplatz | Anzahl nach Art und Region | gemessen |
| Themen, Interessen, Regionen | freiwillige Angaben | gemessen, nicht repräsentativ |
| Antwortzeiten | Zeit im Server, in acht Stufen. „p95 250 ms“ heißt: 95 Prozent bis höchstens 250 ms | gemessen, ohne Weg durchs Internet |
| Vorhersage von Datenbank und Datenträger | gerade Linie durch die Tageswerte, erst ab 10 Tagen und nur bei klarem Verlauf | geschätzt |

## Schutz

- **Kleine Gruppen:** Unter 5 Personen erscheint keine Zahl (`INSIGHTS_MIN_GROUP`, mindestens 5), bei Orten unter 10. Zu kleine Gruppen gehen in einem gemeinsamen Rest auf.
- **Aktive Tage:** Tag und ein Prüfwert des Kontos, der ohne den Geheimschlüssel des Servers nicht umkehrbar ist. Nach 35 Tagen gelöscht. Das ist eine Pseudonymisierung, keine Anonymisierung.
- **Widerspruch:** Profil → E-Mails und Statistik, wirkt sofort.
- **Regionen:** freiwillig, nie im Profil, jederzeit löschbar, ohne Straße und Ortung.
- **Aufbewahrung:** Tagessummen 730 Tage (`METRICS_RETENTION_DAYS`), Fehlerberichte 30 Tage, Messwerte des Betriebs 14 Tage.

Ob die Zählung ohne Einwilligung zulässig ist, muss eine Fachperson prüfen (DSGVO, § 25 TDDDG). Bis dahin entscheidet der Betreiber, ob sie eingeschaltet bleibt.

## Aufwand

Zähler sammeln sich im Arbeitsspeicher und werden einmal je Minute in Tagessummen geschrieben. Stürzt der Server ab, fehlt höchstens die letzte Minute. Summen aus Tabellen entstehen stündlich. Es gibt keinen zusätzlichen Dienst.

## Empfehlungen

Council → Empfehlungen zeigt Hinweise aus festen Regeln, jeweils mit Zahlen und Regel (`server/src/advice.ts`). Zum Beispiel: Mindestens 10 Mitglieder folgen einem Thema ohne Raum; ein Raum ist älter als 60 Tage und 28 Tage still; weniger als 40 Prozent schließen die Registrierung ab. Unter den Mindestzahlen entsteht kein Hinweis.

Jede Empfehlung lässt sich annehmen, ablehnen oder als erledigt vermerken. **Es folgt nie eine Handlung daraus.** Eine KI ist nicht beteiligt.
