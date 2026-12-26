# Release-Checkliste

Jede Stufe setzt die vorherige voraus. Rechtliche Punkte sind offene Freigabebedingungen. Diese Liste ersetzt keine Rechtsberatung.

## 0 – Release 0.8.1

- [x] Alle automatischen Prüfungen in der CI bestanden ([Testbericht](TEST_REPORT.md))
- [x] Oberflächen aus Sicht von Neuen, Mitgliedern, Moderation und Betrieb an Bildschirmfotos geprüft, Mängel behoben
- [x] Update von 0.8.0, Rollback, Backup und Neuanfang nach Totalverlust mit den echten Paketen geprüft
- [x] Derselbe Commit ergibt auf verschiedenen Rechnern dieselbe Datei
- [x] Dauerlauf mit wechselnden Personen, Moderation und Neustarts ausgewertet
- [ ] Vom Betreiber auf dem eigenen Server abgenommen

## Pre-Release – öffentliche Vorregistrierung

- [ ] Update auf 0.11.0 nach der [Übergabe an Codex](CODEX_HANDOVER_0.11.0.md) eingespielt, `sudo onyviq https` ausgeführt
- [ ] Öffentliche Seite eingeschaltet (Council → Start → Pre-Release)
- [ ] Impressum, Datenschutzerklärung und Nutzungsbedingungen ausgefüllt, fachlich geprüft und veröffentlicht (`sudo onyviq legal`)
- [ ] Freigabe dokumentiert, danach `PREREGISTRATION_APPROVED=true`
- [ ] Resend: Versand eingerichtet, Testbetrieb bestanden, `MAIL_MODE=live`
- [ ] Bestätigungsmail auf dem echten Server geprüft und im Council bestätigt
- [ ] Mailtarif passt zur erwarteten Zahl (100 E-Mails am Tag = 45 Vorregistrierungen)
- [ ] Frist für unbestätigte Vorregistrierungen entschieden
- [ ] Vollständiger Ablauf mit einem Testkonto auf einem Handy im Mobilfunknetz
- [ ] Danach Vorregistrierung öffnen, erst dann die Anzeige schalten

Zustand je Modul: [RELEASE_MATRIX_0.11.0.md](RELEASE_MATRIX_0.11.0.md). Für die Öffnung der Community gelten zusätzlich die Stufen A bis C.

## 0.9 und 0.10 – Neue Bereiche

- [ ] Resend im Testbetrieb geprüft ([RESEND.md](RESEND.md), Schritt 5)
- [ ] Rollen für Post, Datenschutz, Sicherheit und Auswertung vergeben
- [ ] Eigene Nutzungsstatistik rechtlich bewertet, sonst `FEATURE_INSIGHTS=false`
- [ ] Vertrag zur Auftragsverarbeitung mit Resend
- [ ] Hinweise von ModBOT nach zwei Wochen angesehen, Regeln angepasst
- [ ] Vor `FEATURE_TRAFFIC`: Personen benannt, die Meldungen ansehen
- [ ] Vor `FEATURE_MARKET`: Nutzungsbedingungen und verbotene Waren geprüft, Personen für die Prüfung benannt
- [ ] Vor `FEATURE_ADS`: Kennzeichnung, Anbieterangaben und Verträge rechtlich geprüft

## A – Server bereit

Schritt für Schritt: [VPS_ERSTEINRICHTUNG.md](VPS_ERSTEINRICHTUNG.md)


- [ ] Root-Passwort geändert, eigener SSH-Schlüssel eingerichtet
- [ ] DNS zeigt auf den Server
- [ ] `setup.sh` durchgelaufen, `sudo onyviq status` ohne Auffälligkeiten
- [ ] HTTPS mit gültigem Zertifikat, `certbot renew --dry-run` erfolgreich
- [ ] Neustart des ganzen Servers: ONYVIQ startet von selbst
- [ ] Verschlüsseltes Backup am zweiten Ort, `restore --check` erfolgreich
- [ ] `ALERT_URL` und externe Erreichbarkeitsprüfung melden einen Testausfall
- [ ] Lastmessung auf dem VPS, `MAX_CONNECTIONS` danach festgelegt

## B – Geschlossene Alpha (nur mit Einladung)

**Recht**
- [ ] [Entwürfe](rechtsentwuerfe/README.md) ausgefüllt und fachlich geprüft. Ungeprüft nicht veröffentlichen
- [ ] Impressum und Datenschutzerklärung online, auch für den Test
- [ ] Nutzungsbedingungen und Regeln online, `TERMS_VERSION` gesetzt
- [ ] Geprüft, ob die Selbstauskunft 18+ für den Test genügt (JMStV, JuSchG)
- [ ] Verarbeitungsverzeichnis und Auftragsverarbeitung mit dem Hoster
- [ ] Löschfristen bestätigt (Räume 90 Tage, Fälle 180, Mitteilungen 60, Konten 7, Backups 14); Frist für Protokoll und Maßnahmen entschieden

**Moderation**
- [ ] Mindestens zwei Personen mit geprüfter Rolle und zweitem Faktor
- [ ] [Anleitung für Moderatoren](rechtsentwuerfe/08-anleitung-moderation.md) gelesen
- [ ] Probelauf: Beleidigung, Belästigung, Verdacht auf Minderjährige, strafbarer Inhalt, Notlage
- [ ] Erreichbarkeit und Notfallkontakte geklärt

**App**
- [ ] Konto anlegen, schreiben, Verbindungsabbruch und Installation auf je einem echten iPhone und Android-Gerät
- [ ] Tastatur auf dem iPhone: Eingabefeld bleibt sichtbar
- [ ] Push auf beiden Geräten, falls eingeschaltet
- [ ] Letzter CI-Lauf grün, genau dieses Release installiert

- [ ] Passkey auf je einem echten iPhone und Android-Gerät eingerichtet und benutzt
- [ ] [Checkliste für Testnutzer](rechtsentwuerfe/09-checkliste-testnutzer.md) an alle verteilt

**Räume**
- [ ] Je Themenwelt nur Räume geöffnet, für die es Interesse gibt
- [ ] Moderation für politische Räume und für Gesundheit zugewiesen

**Bleibt aus:** öffentliche Registrierung, Newsletter, private Bilder, ONYVIQ Signal, Spiele, Nachweise, Safe Zone.

## C – Öffentlich (1.0)

- [ ] Marke „ONYVIQ“ geprüft und angemeldet, ebenso „ONYVIQ Signal“ (Nähe zum Messenger Signal)
- [ ] Jugendschutz und Altersprüfung juristisch freigegeben
- [ ] Pflichten nach DSA umgesetzt: Meldeweg, Begründungen, Beschwerden, Ansprechstelle
- [ ] Datenschutz-Folgenabschätzung
- [ ] Unabhängiger Sicherheitstest, hohe und kritische Befunde behoben
- [ ] Bedienung mit VoiceOver, NVDA und TalkBack geprüft
- [ ] Zweite Person hat Wiederherstellung und Rollback allein nach Anleitung geschafft
- [ ] Moderationsplan für die erwartete Größe
- [ ] E-Mail: echter Betrieb (`MAIL_MODE=live`), SPF, DKIM und DMARC bestanden, Vertrag mit Resend geprüft
- [ ] Erst danach `PUBLIC_RELEASE_APPROVED=true` und Council → Start → „Community öffnen“

## I – Newsletter

- [x] Funktion entwickelt und getestet (v0.9)
- [ ] Wortlaut der Einwilligung und Pflichtangaben juristisch geprüft
- [ ] E-Mail-Betrieb seit einigen Wochen ohne auffällige Rückläufer
- [ ] Zwei Personen: eine schreibt, eine gibt frei
- [ ] Danach `FEATURE_NEWSLETTER=true`

## D – Private Bilder

- [ ] Verfahren für strafbare und nicht einvernehmliche Bilder festgelegt, rechtlich geprüft
- [ ] Prüfung hochgeladener Bilder entschieden
- [ ] Danach `FEATURE_PRIVATE_IMAGES=true`

## E – ONYVIQ Signal

- [ ] Redaktionelle Verantwortung, Quellenregeln und Haftung geklärt
- [x] Funktion entwickelt und getestet (v0.7)
- [ ] Zwei Personen mit Redaktionsrollen, da niemand den eigenen Beitrag freigibt
- [ ] Danach `FEATURE_SIGNAL=true`

## F – Spiele

- [ ] Vom Betreiber ausprobiert und abgenommen
- [ ] Danach `FEATURE_GAMES=true`

## G – Nachweise für Alter und Identität

- [ ] Anbieter ausgewählt, Vertrag und Datenschutz geprüft
- [ ] Anbindung entwickelt und unabhängig geprüft
- [ ] Danach `FEATURE_TRUST=true`, `PROOF_PROVIDER` und `PROTECTED_AREAS_APPROVED=true`

## H – Safe Zone für Frauen

- [x] Technik entwickelt und getestet (v0.8)
- [ ] Alle Punkte unter [Freigabe](PROTECTED_SPACES.md#freigabe) erledigt
- [ ] Danach `FEATURE_SAFE_ZONE=true`, dann im Council öffnen
