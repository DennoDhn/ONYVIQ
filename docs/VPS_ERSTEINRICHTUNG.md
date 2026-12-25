# Ersteinrichtung auf dem VPS

Für den vorgesehenen Server: Ubuntu 24.04 LTS, 1 vCPU, 1 GB RAM, 30 GB NVMe, Domain `onyviq.de`. Dauer: etwa eine Stunde, dazu die Wartezeit auf DNS. Hintergründe und Varianten stehen in [SERVER_SETUP.md](SERVER_SETUP.md).

`SERVER_IP`, `MAIL` und `NAME` durch eigene Werte ersetzen. Passwörter, Schlüssel und die Serveradresse gehören weder in dieses Repository noch in einen Chat.

**Vorab bereitlegen:** Zugang zum Server und zum Domainanbieter, das Release `onyviq-<version>.tar.gz` mit seiner `.sha256`-Datei, auf dem eigenen Rechner das Programm [`age`](https://github.com/FiloSottile/age).

## 1. Zugang sichern

Auf dem Server, falls das Root-Passwort je weitergegeben wurde:

```bash
passwd
```

Auf dem eigenen Rechner:

```bash
ssh-keygen -t ed25519            # nur, wenn noch kein Schlüssel da ist
ssh-copy-id root@SERVER_IP
ssh root@SERVER_IP               # muss jetzt ohne Server-Passwort gehen
```

## 2. Domain

Beim Domainanbieter eintragen und vorhandene A- oder AAAA-Einträge für beide Namen entfernen:

| Typ | Name | Wert |
|---|---|---|
| A | `@` | `SERVER_IP` |
| A | `www` | `SERVER_IP` |

**Weiter, wenn** `getent ahosts onyviq.de` und `getent ahosts www.onyviq.de` nur noch `SERVER_IP` zeigen. Das kann einige Stunden dauern.

## 3. Release übertragen

```bash
scp onyviq-*.tar.gz onyviq-*.tar.gz.sha256 root@SERVER_IP:/root/
ssh root@SERVER_IP
apt-get update && apt-get -y upgrade
sha256sum -c onyviq-*.tar.gz.sha256        # muss OK melden
tar xzf onyviq-*.tar.gz
```

## 4. Einrichten

```bash
cd /root/onyviq-*/
./deploy/setup.sh --domain onyviq.de --www --email MAIL --swap
onyviq status
```

**Weiter, wenn** das Setup mit „Fertig.“ endet, `onyviq status` nichts bemängelt und `https://onyviq.de` ohne Warnung öffnet.

Bricht das Setup ab, Ursache beheben und denselben Befehl wiederholen. Einstellungen und Daten bleiben erhalten. Fehlte nur die Domain, genügt später `onyviq https`.

## 5. Eigenes Konto

```bash
onyviq create-owner --email MAIL --nick NAME
```

In der App anmelden, unter **Profil → Konto und Sicherheit** den zweiten Faktor einrichten und die Wiederherstellungscodes getrennt aufbewahren.

## 6. Backups

Auf dem **eigenen Rechner**. Diese Datei nie auf dem Server lassen und nie verlieren, ohne sie ist kein Backup lesbar:

```bash
age-keygen -o onyviq-backup-key.txt        # zeigt den öffentlichen Teil: age1…
```

Auf dem Server in `/etc/onyviq/backup.env` eintragen: `BACKUP_RECIPIENT=age1…`, dazu `BACKUP_REMOTE` (zweiter Ort) und `ALERT_URL` (Benachrichtigung bei Störungen). Dann einmal vollständig proben:

```bash
onyviq backup && ls -lh /var/backups/onyviq/
# Schlüssel kurz nach /root/key.txt kopieren
onyviq restore --check /var/backups/onyviq/<Datei> --key /root/key.txt
shred -u /root/key.txt
```

## 7. Abschlussprobe

```bash
certbot renew --dry-run
reboot
```

Nach zwei Minuten wieder anmelden: `onyviq status` ohne Auffälligkeit, `https://onyviq.de` erreichbar.

Danach Teil A der [Release-Checkliste](RELEASE_CHECKLIST.md) abhaken. **Vor der ersten Einladung** kommt Teil B: Rechtstexte, Moderationsteam, Prüfung auf echten Telefonen. Öffentliche Registrierung, Signal, Spiele, private Bilder, Nachweise und Safe Zone bleiben ausgeschaltet.

## Merkzettel

| Aufgabe | Befehl |
|---|---|
| Zustand, Protokoll | `onyviq status` · `onyviq logs -n 200` |
| Neue Version | `onyviq deploy onyviq-<version>.tar.gz` |
| Zurück zur vorherigen | `onyviq rollback` |
| Backup jetzt | `onyviq backup` |
| Einladung | `onyviq invite --uses 1 --days 7` |
| Server verloren | Schritte 1 bis 4 auf dem neuen Server, dann `onyviq restore --apply <Datei> --key <Schlüssel> --new-server` |

Ohne Root-Anmeldung `sudo` voranstellen.
