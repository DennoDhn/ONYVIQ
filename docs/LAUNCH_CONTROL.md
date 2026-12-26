# Startsteuerung und Gründungskampagne

Council → **Start**. Ansehen darf die Administration, schalten nur, wer das Recht dazu hat ([Rechte-Matrix](permission-matrix.md)). Jede Änderung verlangt eine Begründung und steht im Protokoll.

## Drei Stufen

| Stufe | Startseite | Community |
|---|---|---|
| **Geschlossene Alpha** (nach dem Update) | wie bisher | nur mit Einladung |
| **Pre-Release** | öffentliche Vorstellung mit geplantem Start | geschlossen; Team und Konten aus der Alpha kommen weiter hinein |
| **Community geöffnet** | Vorstellung mit Registrierung | wer sich vorregistriert und die E-Mail-Adresse bestätigt hat, kommt hinein |

Die **Vorregistrierung** ist ein eigener Schalter innerhalb der Stufe Pre-Release. Die Seite kann also schon online sein, bevor sich jemand eintragen kann. **Wartung** schließt alles außer für das Team.

**Der geplante Start schaltet nichts.** Datum und Countdown sind Text auf der Seite. Geöffnet wird von Hand, und nur, wenn keine Voraussetzung fehlt. Fällt eine später weg, etwa weil jemand den E-Mail-Versand abschaltet, nimmt der Server sofort keine Vorregistrierungen mehr an.

## Voraussetzungen

| Voraussetzung | Nötig für | Geprüft durch |
|---|---|---|
| Impressum, Datenschutz, Nutzungsbedingungen eingetragen | Vorregistrierung | Server |
| Rechtliche Freigabe: `PREREGISTRATION_APPROVED=true` | Vorregistrierung | Betreiber, Eintrag in der Einstellungsdatei |
| E-Mails gehen an echte Empfänger: `MAIL_MODE=live` | Vorregistrierung | Server |
| Bestätigungsmail kommt an | Vorregistrierung | Person bestätigt im Council, mit Notiz |
| Moderation besetzt, Sicherung zurückgespielt, Probelauf | Öffnung | Person bestätigt im Council, mit Notiz |
| Freigabe des öffentlichen Betriebs: `PUBLIC_RELEASE_APPROVED=true` | Öffnung | Betreiber, Eintrag in der Einstellungsdatei |
| Warnung von außen, externe Sicherheitsprüfung, echte Geräte, Zustellberichte, Mailtarif | Empfehlung | gemischt |

Ein Klick im Council ersetzt nie die beiden Freigaben in der Einstellungsdatei.

## Grenzen

- **Höchstzahl gesamt:** voreingestellt 500, 0 heißt keine.
- **Höchstzahl am Tag:** voreingestellt 0, dann richtet sie sich nach dem Mailtarif. Jede Vorregistrierung verschickt zwei E-Mails, mit eingeschaltetem Newsletter bis zu drei. Zehn Prozent bleiben für Passwort-Links und das Team frei. **Bei 100 E-Mails am Tag sind das 45 Vorregistrierungen, mit Newsletter 30.** Danach zeigt die Seite „Morgen geht es weiter“.
- Dazu gelten die bisherigen Grenzen gegen Missbrauch je Adresse und Verbindung.

Wer erwartet, dass eine Anzeige mehr als 45 Personen am Tag bringt, braucht vorher einen größeren Tarif bei Resend und passt `MAIL_DAILY_LIMIT` an.

## Was eine vorregistrierte Person kann

Anmelden, E-Mail bestätigen, Profil, Region und Interessen pflegen, Sicherheit einstellen, Newsletter wählen, Daten herunterladen, Konto löschen. Die Warteseite zeigt Bestätigung, geplanten Start, vorgesehene Auszeichnungen, eine Vorschau, Teilen und die Installationshilfe für das Gerät.

Räume, Nachrichten, Mitglieder und Profile bleiben gesperrt. Das prüft der Server bei jedem Aufruf. Andere Mitglieder sehen wartende Konten nicht.

## Öffnen

1. Alle Voraussetzungen erfüllt? Der Council zeigt, was fehlt.
2. Freiwillig zuerst eine **erste Gruppe einlassen**, in der Reihenfolge der Vorregistrierung. Auch dafür müssen alle Voraussetzungen erfüllt sein.
3. „Community geöffnet“. Innerhalb einer Minute sind alle bestätigten Konten frei, danach gehen die E-Mails zum Start hinaus. Reicht die Tagesgrenze nicht, verteilen sie sich auf mehrere Tage; Bestätigungen und Passwort-Links haben Vorrang.

Wer noch nicht bestätigt hat, kommt mit der Bestätigung sofort hinein.

## Gründungskampagne

**Vier Auszeichnungen:** Titel „Gründungsmitglied“, Gründungssiegel, Profilrahmen „Gründung“, Namensfarbe „Morgenlicht“. Keine davon verleiht Rechte, einen Nachweis oder Zutritt zu Räumen.

**Wer sie bekommt:** Vorregistrierung im Kampagnenzeitraum und bestätigte E-Mail-Adresse. Vergeben wird einmal, frühestens zum eingestellten Zeitpunkt und nie vor der Öffnung. Ein Neustart ändert daran nichts. Eine zurückgenommene Auszeichnung kommt nicht von selbst wieder.

**Einstellen:** Beginn und Ende der Kampagne, Zeitpunkt der Vergabe. Ohne Ende läuft die Kampagne bis zur Öffnung.

**Bestehende Konten** gehören nicht automatisch dazu. Unter Council → Start → Gründungsmitglieder lassen sie sich einzeln aufnehmen, ebenso lassen sich Konten ausschließen, etwa bei mehreren Konten einer Person.

Wer den früheren Titel „Gründungsmitglied“ aus der Alpha hatte, trägt ihn jetzt als „Alpha-Mitglied“.

## Zahlen

Aufrufe der Startseite, geöffnete Formulare, Vorregistrierungen, bestätigte und offene Adressen, Verlauf, Regionen, Interessen, Gründungsmitglieder, wartende E-Mails. Dieselben Zahlen stehen in [Insights](INSIGHTS.md) und im [Export](INTELLIGENCE_EXPORT.md), dort nur als Summen. Regionen und Interessen erscheinen erst ab 5 Personen. Aufrufe sind keine Personen: Wer zweimal kommt, zählt zweimal.

## Zurück auf eine ältere Version

Ältere Versionen kennen die Wartestellung nicht. `sudo onyviq rollback` sperrt wartende Konten deshalb vorher; nach dem nächsten Start von 0.11 warten sie wieder wie zuvor. **Nicht von Hand auf eine ältere Version umschalten.**
