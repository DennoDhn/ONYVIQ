# Server einrichten

Anleitung für einen frischen Server mit Ubuntu 24.04, ausgelegt auf 1 vCPU, 1 GB RAM und 30 GB Speicher. Platzhalter: `example.org` = deine Domain, `SERVER_IP` = Adresse des Servers, `admin` = Name des Verwaltungskontos.

Kurzfassung für die erste Einrichtung: [VPS_ERSTEINRICHTUNG.md](VPS_ERSTEINRICHTUNG.md).

Zugangsdaten, IP-Adressen und private Schlüssel gehören nicht in dieses Repository.

## Was am Ende läuft

| Teil | Aufgabe | Erreichbar |
|---|---|---|
| Nginx | HTTPS, App-Dateien, Weiterleitung von `/api` | Port 80 und 443 |
| ONYVIQ (Node.js, systemd) | API, Echtzeit, Moderation, Fristen | nur `127.0.0.1:3000` |
| PostgreSQL 16 | Daten | nur lokaler Unix-Socket, ohne Passwort |
| systemd-Timer | tägliches Backup, Überwachung alle zwei Minuten | – |

Kein Redis und kein Docker. Auf dem Server wird nichts gebaut.

## 1. DNS

Beim Domainanbieter eintragen:

| Typ | Name | Wert |
|---|---|---|
| A | `@` | `SERVER_IP` |
| A | `www` | `SERVER_IP` (nur mit `--www`) |
| AAAA | `@`, `www` | IPv6-Adresse, nur wenn der Server wirklich eine hat |

Vorhandene AAAA-Einträge, die woanders hinzeigen, löschen. Sonst schlägt das Zertifikat fehl.
Für E-Mail kommen Einträge nach [RESEND.md](RESEND.md) dazu.

Prüfen: `getent ahosts example.org` muss die Adresse des Servers zeigen.

## 2. Zugang absichern

1. Wurde ein Root-Passwort je weitergegeben oder in einen Chat geschrieben, zuerst ändern: `passwd`.
2. Auf dem eigenen Rechner einen Schlüssel erzeugen, falls keiner da ist: `ssh-keygen -t ed25519`.
3. Den eigenen öffentlichen Schlüssel hinterlegen: `ssh-copy-id root@SERVER_IP`.

Das Setup lässt alle vorhandenen Zugänge unverändert.

## 3. Release auf den Server bringen

Das Release entsteht außerhalb des Servers. Zwei Wege:

- **Aus der CI:** GitHub → Actions → letzter grüner Lauf → Artefakt `onyviq-release` herunterladen (14 Tage verfügbar, Anmeldung nötig) und entpacken.
- **Selbst bauen** (Node.js 26): `npm ci && npm run release`. Ergebnis in `release/`.

```bash
scp onyviq-*.tar.gz onyviq-*.tar.gz.sha256 root@SERVER_IP:/root/
ssh root@SERVER_IP
sha256sum -c onyviq-*.tar.gz.sha256
tar xzf onyviq-*.tar.gz
cd onyviq-*/
```

## 4. Einrichten

```bash
sudo ./deploy/setup.sh --domain example.org --email admin@example.org --www --swap
```

| Option | Wirkung |
|---|---|
| `--www` | zusätzlich `www.example.org`, leitet um |
| `--swap` | 2 GB Swap als Reserve, bei 1 GB RAM empfohlen |
| `--self-signed` | Testzertifikat, solange die Domain noch nicht auf den Server zeigt |

Das Setup installiert die Pakete, legt Datenbank und Geheimschlüssel an, öffnet nur SSH, 80 und 443, spielt das Release ein und holt das Zertifikat. Ein zweiter Lauf ist unschädlich: Einstellungen, Geheimnisse und Daten bleiben erhalten.

Zeigt die Domain noch nicht auf den Server, läuft alles bis auf HTTPS. Später nachholen mit `sudo onyviq https`.

## 5. Erstes Konto

```bash
sudo onyviq create-owner --email admin@example.org --nick Name
```

Das Passwort wird abgefragt. Danach in der App anmelden und unter **Profil → Konto und Sicherheit** den zweiten Faktor einrichten. Ohne ihn bleibt der Council gesperrt. Die Wiederherstellungscodes getrennt aufbewahren.

Einladungen entstehen im Council oder mit `sudo onyviq invite --uses 5 --days 14 --label Testgruppe`.

## 6. Backups

1. Auf dem **eigenen Rechner** ein Schlüsselpaar erzeugen: `age-keygen -o onyviq-backup-key.txt`. Die Datei nie auf den Server legen. Ohne sie ist kein Backup lesbar.
2. Den öffentlichen Teil (`age1…`) in `/etc/onyviq/backup.env` als `BACKUP_RECIPIENT` eintragen.
3. `BACKUP_REMOTE` auf einen zweiten Ort setzen (rsync über SSH). Ein Backup nur auf demselben Server hilft bei dessen Ausfall nicht.
4. Testen: `sudo onyviq backup`, danach die Prüfung unten.

```bash
sudo onyviq restore --check /var/backups/onyviq/<Datei> --key /pfad/onyviq-backup-key.txt
```

`--check` liest das Backup in eine Hilfsdatenbank und ändert nichts. Den Schlüssel dafür nur kurz auf den Server kopieren und danach löschen. Aufbewahrung: 14 Tage (`KEEP_DAYS`).

## 7. Überwachung

Die Überwachung prüft alle zwei Minuten Server, PostgreSQL, Nginx, Datenträger, Arbeitsspeicher, Alter des Backups und Zertifikat. Mit `ALERT_URL` in `/etc/onyviq/backup.env` geht jede Änderung einmal als kurzer Text ohne Personenbezug an diese Adresse.

Fällt der ganze Server aus, kann er sich nicht selbst melden. Dafür einen externen Dienst auf `https://example.org/healthz` ansetzen.

## 8. Rechtstexte und Freischaltungen

HTML-Dateien nach `/etc/onyviq/legal/` legen und in `/etc/onyviq/onyviq.env` eintragen, zum Beispiel `IMPRINT_URL=https://example.org/legal/impressum.html`. Danach:

```bash
sudo onyviq check-config && sudo systemctl restart onyviq
```

Alle Einstellungen stehen mit Erklärung in [`deploy/config/.env.example`](../deploy/config/.env.example). Bis zur jeweiligen Freigabe in der [Release-Checkliste](RELEASE_CHECKLIST.md) bleiben aus: öffentliche Registrierung, Newsletter, private Bilder, ONYVIQ Signal, Spiele, Nachweise und die Safe Zone.

- **E-Mail** über Resend: [RESEND.md](RESEND.md). Nötig für „Passwort vergessen“, Einladungen und die Postfächer im Council. Ohne E-Mail setzt `sudo onyviq set-password --email …` ein neues Passwort.
- **Push**: `sudo onyviq vapid` erzeugt die Schlüssel für die drei `VAPID_`-Zeilen.

## 9. Weiterer Administrationszugang

Ein eigener Zugang für eine zweite Person oder Claude. Dein Zugang bleibt dabei unverändert.

```bash
sudo /opt/onyviq/current/deploy/bin/admin-user.sh admin /root/admin.pub
```

Das Konto meldet sich nur mit dem Schlüssel an und darf `sudo` verwenden. Entziehen: `sudo deluser --remove-home admin && sudo rm /etc/sudoers.d/90-admin`.

Erst wenn **dein eigener** Schlüssel in einem zweiten Fenster funktioniert, die Anmeldung mit Passwort abschalten:

```bash
sudo /opt/onyviq/current/deploy/bin/admin-user.sh --keys-only
```

## Wo was liegt

| Pfad | Inhalt |
|---|---|
| `/opt/onyviq/current`, `previous` | aktives und vorheriges Release |
| `/etc/onyviq/` | Einstellungen, Geheimnisse, Rechtstexte |
| `/var/lib/onyviq/` | private Medien, Liste ausgeführter Löschungen |
| `/var/backups/onyviq/` | Backups |

Den Betrieb danach beschreibt [DEPLOYMENT.md](DEPLOYMENT.md).
