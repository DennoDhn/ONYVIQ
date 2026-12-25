# Release-Checkliste

Jede Stufe setzt die vorherige voraus. Rechtliche Punkte sind offene Freigabebedingungen. Diese Liste ersetzt keine Rechtsberatung.

## A – Server bereit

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
- [ ] Impressum und Datenschutzerklärung online, auch für den Test
- [ ] Nutzungsbedingungen und Regeln online, `TERMS_VERSION` gesetzt
- [ ] Geprüft, ob die Selbstauskunft 18+ für den Test genügt (JMStV, JuSchG)
- [ ] Verarbeitungsverzeichnis und Auftragsverarbeitung mit dem Hoster
- [ ] Löschfristen bestätigt (Räume 90 Tage, Fälle 180, Konten 7, Backups 14)

**Moderation**
- [ ] Mindestens zwei Personen mit geprüfter Rolle und zweitem Faktor
- [ ] Probelauf: Beleidigung, Belästigung, Verdacht auf Minderjährige, strafbarer Inhalt, Notlage
- [ ] Erreichbarkeit und Notfallkontakte geklärt

**App**
- [ ] Konto anlegen, schreiben, Verbindungsabbruch und Installation auf je einem echten iPhone und Android-Gerät
- [ ] Tastatur auf dem iPhone: Eingabefeld bleibt sichtbar
- [ ] Push auf beiden Geräten, falls eingeschaltet
- [ ] Letzter CI-Lauf grün, genau dieses Release installiert

**Bleibt aus:** öffentliche Registrierung, private Bilder, ONYVIQ Signal.

## C – Öffentlich (1.0)

- [ ] Marke „ONYVIQ“ geprüft und angemeldet, ebenso „ONYVIQ Signal“ (Nähe zum Messenger Signal)
- [ ] Jugendschutz und Altersprüfung juristisch freigegeben
- [ ] Pflichten nach DSA umgesetzt: Meldeweg, Begründungen, Beschwerden, Ansprechstelle
- [ ] Datenschutz-Folgenabschätzung
- [ ] Unabhängiger Sicherheitstest, hohe und kritische Befunde behoben
- [ ] Bedienung mit VoiceOver, NVDA und TalkBack geprüft
- [ ] Zweite Person hat Wiederherstellung und Rollback allein nach Anleitung geschafft
- [ ] Moderationsplan für die erwartete Größe
- [ ] E-Mail-Versand mit SPF, DKIM und DMARC
- [ ] Erst danach `APP_ENV=production`, `REGISTRATION=open`, `PUBLIC_RELEASE_APPROVED=true`

## D – Private Bilder

- [ ] Verfahren für strafbare und nicht einvernehmliche Bilder festgelegt, rechtlich geprüft
- [ ] Prüfung hochgeladener Bilder entschieden
- [ ] Danach `FEATURE_PRIVATE_IMAGES=true`

## E – ONYVIQ Signal

- [ ] Redaktionelle Verantwortung, Quellenregeln und Haftung geklärt
- [ ] Funktion entwickelt und getestet. Bisher bestehen nur Regeln und Datentypen
