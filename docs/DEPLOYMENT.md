# Betrieb und Auslieferung

Voraussetzung ist ein eingerichteter Server ([SERVER_SETUP.md](SERVER_SETUP.md)). Alles läuft über einen Befehl: `sudo onyviq`.

## Betriebsarten

| Art | Start | Daten |
|---|---|---|
| **Demo** | `npm run build` → `dist/`, GitHub Pages | nur im Browser, fiktiv, gekennzeichnet |
| **Entwicklung** | `npm run dev` (Demo), `npm run dev:live` (Server) | lokale PostgreSQL |
| **Automatisierte Tests** | `APP_ENV=test` | je Lauf eine neue Datenbank |
| **Geschlossene Alpha** | `APP_ENV=alpha` | echte Konten, nur mit Einladung |
| **Produktion** | `APP_ENV=production` | offene Registrierung nur mit E-Mail und `PUBLIC_RELEASE_APPROVED=true` |

Demo und Live-App sind getrennte Builds. `npm run build:live` bricht ab, wenn Namen, Texte oder Bilder der Demo in der Live-App landen oder das Start-JavaScript über 120 kB (gzip) wächst.

## Lokal entwickeln

Benötigt Node.js 26 und PostgreSQL 16 mit einer Rolle, die Datenbanken anlegen darf.

```bash
npm ci
export PG_ADMIN_URL='postgres://<rolle>:<passwort>@127.0.0.1:5432/postgres'
npm run build:live && npm run build:server
npm run dev:live
```

Tests: `npm test`, `npm run test:server`, `npm run e2e`, `npm run e2e:live`. Die Servertests lesen `TEST_DATABASE_URL`. Lastmessung: `npm run load -- 300 5 15` (Verbindungen, Nachrichten pro Sekunde, Sekunden). Gesamtsystem unter den Grenzen eines kleinen Servers, nur als root unter Linux mit cgroups v1: `npm run load:system -- 200 5 40 800` (zusätzlich MB Arbeitsspeicher). Im selben Aufbau: Dauerlauf mit wechselnden Personen, Moderation und Neustarts `npm run soak -- 180 400 800` (Minuten, Konten, MB). Suche nach Speicherlecks: `npm run leak`.

## Neue Version einspielen

```bash
npm run release                 # oder Artefakt „onyviq-release“ aus der CI
scp release/onyviq-*.tar.gz* admin@SERVER_IP:
ssh admin@SERVER_IP
sudo onyviq deploy onyviq-<version>.tar.gz
```

Ablauf: Prüfsumme → Konfiguration prüfen → Backup → Migrationen → umschalten → warten, bis die neue Version antwortet. Antwortet sie nicht, geht der Server von selbst zur vorherigen Version zurück. Offene Apps verbinden sich neu und holen Verpasstes nach.

Derselbe Commit ergibt auf jedem Rechner mit der Node.js-Version aus `deploy/versions.env` dieselbe Datei. `npm run release` nennt die Prüfsumme, sie muss mit der im CI-Protokoll übereinstimmen.

Nur Releases aus grünen CI-Läufen einspielen. Eine automatische Auslieferung auf den Server gibt es bewusst nicht.

## Module und Bedingungen

Einstellungen in `/etc/onyviq/onyviq.env`, danach `sudo onyviq check-config` und `sudo systemctl restart onyviq`.

| Einstellung | Wirkung |
|---|---|
| `FEATURE_GAMES` | Spiele im privaten Gespräch, voreingestellt aus |
| `FEATURE_SIGNAL` | ONYVIQ Signal, voreingestellt aus, braucht `PUBLIC_RELEASE_APPROVED=true` |
| `FEATURE_COMMUNITIES` | Themenwelten, Folgen, Raumanträge, voreingestellt an |
| `FEATURE_SUPPORT`, `FEATURE_WISHES`, `FEATURE_INSIGHTS` | Anfragen, Wünsche, [Statistik](INSIGHTS.md), voreingestellt an |
| `FEATURE_MODBOT` | ModBOT: Hilfe, Schutz und geführtes Melden, voreingestellt an. Aus: das Melden selbst bleibt |
| `FEATURE_TRAFFIC` | Verkehrsmeldungen von Mitgliedern, voreingestellt aus |
| `FEATURE_MARKET` | Marktplatz ohne Bezahlung, voreingestellt aus |
| `FEATURE_ADS` | gekennzeichnete Anzeigen, voreingestellt aus, braucht `FEATURE_MARKET` und `PUBLIC_RELEASE_APPROVED=true` |
| `FEATURE_NEWSLETTER` | Newsletter, voreingestellt aus |
| `RESEND_…`, `MAIL_…`, `OPS_MAIL_TO` | E-Mail, siehe [RESEND.md](RESEND.md) |
| `EXPORT_DIR`, `EXPORT_RETENTION_DAYS` | [Intelligence Export](INTELLIGENCE_EXPORT.md) |
| `HOST_STATUS_FILE` | Zustandsbericht der Systemprüfung für den Council |
| `FEATURE_TRUST` | Nachweise für Volljährigkeit und Identität, voreingestellt aus |
| `FEATURE_SAFE_ZONE` | Safe Zone, voreingestellt aus |
| `PROTECTED_AREAS_APPROVED` | Bestätigt die dokumentierte Freigabe. Ohne sie startet der Server nicht mit `FEATURE_TRUST` oder `FEATURE_SAFE_ZONE` ([Voraussetzungen](PROTECTED_SPACES.md#freigabe)) |
| `PROOF_PROVIDER`, `PROOF_MAX_DAYS` | Prüfverfahren und längste Gültigkeit. Noch ist keines angebunden; `test` lehnt der Server in alpha und production ab |
| `ROOM_ARCHIVE_DAYS` | Tage ohne Nachricht bis zum Archiv, voreingestellt 90, 0 schaltet es aus |
| `NOTICE_RETENTION_DAYS` | Tage bis zur Löschung von Mitteilungen, voreingestellt 60 |
| `TERMS_VERSION` | Ein neuer Wert fragt alle beim nächsten Öffnen erneut nach Zustimmung |

Freigegebene Module schaltet die Inhaberrolle unter Council → Betrieb im laufenden Betrieb aus und wieder ein. Was die Konfiguration nicht freigibt, lässt sich dort nicht einschalten.

Ändert ein Release die Nginx-Datei, danach einmal `sudo onyviq https` ausführen. Das Changelog oder die Übergabe weist darauf hin.

## Zurückgehen

```bash
sudo onyviq rollback
```

Die Datenbank bleibt dabei, wie sie ist, die Dienstdateien von systemd wechseln mit. Deshalb gilt für jede Migration: Sie ergänzt nur, und das vorherige Release muss mit dem neuen Schema laufen. Spalten erst entfernen, wenn kein Release sie mehr nutzt. Eingespielte Migrationen nie ändern, der Server lehnt das ab.

## Tägliche Handgriffe

| Aufgabe | Befehl |
|---|---|
| Zustand ansehen | `sudo onyviq status` |
| Protokoll | `sudo onyviq logs -f` |
| Systemupdates mit Backup | `sudo onyviq update` |
| Backup sofort | `sudo onyviq backup` |
| Einladung | `sudo onyviq invite --uses 1 --days 7` |
| Passwort neu setzen | `sudo onyviq set-password --email …` |
| Zweiten Faktor zurücksetzen | `sudo onyviq reset-2fa --email …` |

Vor den letzten beiden die Identität der Person auf einem anderen Weg klären. Sicherheitsupdates von Ubuntu kommen automatisch. Die Node.js-Version steht in `deploy/versions.env` und wechselt mit einem neuen Release und `setup.sh`.

## Wiederherstellen

```bash
sudo onyviq restore --check <Datei> --key <Schlüsseldatei>
sudo onyviq restore --apply <Datei> --key <Schlüsseldatei>
```

- `--apply` hebt den bisherigen Stand auf: als Datenbank `onyviq_before_<Zeit>` und als Medienordner `/var/lib/onyviq/media.onyviq_before_<Zeit>`.
- Konten, die seit dem Backup gelöscht wurden, werden erneut gelöscht.
- Nach der Prüfung die Kopien entfernen. Sie enthalten personenbezogene Daten:

```bash
sudo -u postgres dropdb onyviq_before_<Zeit>
sudo rm -r /var/lib/onyviq/media.onyviq_before_<Zeit>
```

**Neuer Server nach Totalverlust:** [Einrichten](VPS_ERSTEINRICHTUNG.md) bis Schritt 4, dann das Backup mit `--new-server` einspielen. Die Option übernimmt auch den Geheimschlüssel aus dem Backup. Ohne ihn sind alle zweiten Faktoren unbrauchbar.

```bash
sudo onyviq restore --apply <Datei> --key <Schlüsseldatei> --new-server
```

Übrige Einstellungen wie `RESEND_…`, `MAIL_…`, `VAPID_…`, `BACKUP_…` und die Rechtstexte liegen in `settings.tar` im Backup und werden von Hand übernommen:

```bash
sudo install -d -m 700 /root/alt
sudo sh -c 'age -d -i <Schlüsseldatei> <Datei> | tar -xf - -C /root/alt'
sudo tar -xf /root/alt/settings.tar -C /root/alt      # in /root/alt/etc/onyviq/
sudo rm -r /root/alt                                  # danach löschen, enthält Geheimnisse und Daten
```

## Störungen

| Anzeichen | Zuerst |
|---|---|
| App meldet „keine Verbindung“ | `sudo onyviq status`, dann `sudo onyviq logs -n 200` |
| Server startet nicht | `sudo onyviq check-config` |
| Fehler nach einem Update | `sudo onyviq rollback` |
| Datenträger voll | `du -xsh /var/* \| sort -h`, alte `onyviq_before_`-Kopien entfernen |
| Arbeitsspeicher knapp | `free -m`, `--swap` nachholen: `sudo onyviq swap`, `MAX_CONNECTIONS` senken |
| Zertifikat läuft ab | `sudo certbot renew --dry-run` |
| Verdacht auf Fremdzugriff | `sudo systemctl stop onyviq`, Backup sichern, Ursache klären, Betroffene und Meldepflichten prüfen |

## GitHub Actions

`.github/workflows/deploy.yml` läuft bei `main`, `develop/**` und Pull Requests:

1. **Demo:** Lint, Typen, Unit-Tests, Build, Browsertests.
2. **Server und Live-App:** Tests an echter PostgreSQL 16, Browsertests in den Engines von Chrome, Safari und Firefox, Release-Paket.
3. **Installation:** richtet Ubuntu 24.04 mit dem Release vollständig ein und prüft Update, Rollback, Backup, Wiederherstellung und Störungen.
4. **Update:** baut denselben Commit ein zweites Mal und vergleicht die Datei, spielt das vorherige echte Release ein und geht von dort vor, zurück und wieder vor. Danach wird der Server gelöscht und aus dem Backup neu aufgebaut.
5. **GitHub Pages:** nur auf `main`, nur die Demo.

**Rückkehr von 0.8 auf 0.7:** Version 0.7 kennt keine geschützten Räume und würde sie als offen behandeln. Deshalb verbirgt die Datenbank diese Räume, ihre Nachrichten, Fälle und Termine vor jeder Version, die sich nicht als kundig ausweist. Nach der Rückkehr fehlen sie einfach; mit 0.8 sind sie wieder da. Das ist ein Schutz bei Versionswechseln, keine Zugriffskontrolle gegen Personen mit Datenbankzugang.
