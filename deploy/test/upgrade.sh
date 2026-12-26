#!/usr/bin/env bash
# The way from the release before to this one on a throw-away Ubuntu 24.04 machine, with the two real packages:
# update, rollback, update again, then the loss of the whole server and a new start from the backup.
# NEVER run it on a server with real data.   sudo deploy/test/upgrade.sh <old.tar.gz> <new.tar.gz>
# shellcheck source=helpers.sh
. "$(cd "$(dirname "$0")" && pwd)/helpers.sh"
before=$(readlink -f "$1") after=$(readlink -f "$2")

step "Einrichtung mit dem vorherigen Release"
systemctl disable --now apache2 >/dev/null 2>&1 || true
V0=$(unpack old "$before")
V1=$(unpack new "$after")
[ "$V0" != "$V1" ] || { echo "  FAIL zweimal dieselbe Version" >&2; exit 1; }
"$W/old/deploy/setup.sh" --domain "$D" --self-signed >"$W/setup.log"
equal "Vorherige Version läuft" "$(version)" "$V0"
A=$(register anna Anna)
B=$(register bela Bela)
post anna "vor dem Update" >/dev/null

step "Update auf $V1"
onyviq deploy "$after"
equal "Neue Version" "$(version)" "$V1"
equal "Sitzung und Daten bleiben" "$(texts anna)" "vor dem Update"
cmp /etc/systemd/system/onyviq.service "$W/new/deploy/systemd/onyviq.service" && pass "Dienst nach Vorlage des neuen Releases"
post bela "nach dem Update" >/dev/null
# The settings of the server were written by the version before: everything new has to work with them.
equal "Neue Bereiche ohne Handgriff" "$(req anna GET /config | jq -c '[.support, .wishes, .statistics, .newsletter, .mail]')" "[true,true,true,false,false]"
tickets() { req anna GET /tickets | jq -r '[.[].subject] | join("|")'; }
req anna POST /tickets '{"category":"account","subject":"Frage nach dem Update","body":"Bleibt diese Anfrage auch erhalten?"}' >/dev/null
equal "Anfrage an das Team" "$(tickets)" "Frage nach dem Update"
systemctl start onyviq-health.service
equal "Bericht für die Betriebsseite" "$(jq -r '.failedUnits | type' /run/onyviq-status/host.json)" array

step "Zurück auf $V0"
onyviq rollback
equal "Vorherige Version" "$(version)" "$V0"
equal "Auch neue Nachrichten bleiben" "$(texts anna)" "vor dem Update|nach dem Update"
post anna "nach dem Rollback" >/dev/null

step "Erneut auf $V1"
onyviq deploy "$after"
equal "Neue Version" "$(version)" "$V1"
equal "Alle Daten" "$(texts bela)" "vor dem Update|nach dem Update|nach dem Rollback"
systemctl is-active --quiet onyviq-backup.timer onyviq-health.timer && pass "Backup und Überwachung aktiv"

equal "Anfragen überstehen den Rückweg" "$(tickets)" "Frage nach dem Update"

step "Backup und Verlust des ganzen Servers"
age-keygen -o "$W/key.txt" 2>/dev/null
sed -i "s/^BACKUP_RECIPIENT=.*/BACKUP_RECIPIENT=$(age-keygen -y "$W/key.txt")/" /etc/onyviq/backup.env
onyviq backup
cp "$(find /var/backups/onyviq -name '*-daily.tar.age' | sort | tail -1)" "$W/rescue.tar.age"
secret=$(grep '^APP_SECRET=' /etc/onyviq/onyviq.env | sha256sum)
systemctl disable --now onyviq onyviq-backup.timer onyviq-health.timer >/dev/null 2>&1
(cd / && runuser -u postgres -- dropdb --force onyviq && runuser -u postgres -- dropuser onyviq && runuser -u postgres -- dropuser onyviq_owner)
rm -rf /etc/onyviq /opt/onyviq /var/lib/onyviq /var/backups/onyviq /etc/systemd/system/onyviq* /usr/local/sbin/onyviq
systemctl daemon-reload

step "Neuer Server aus Release und Backup"
"$W/new/deploy/setup.sh" --domain "$D" --self-signed >"$W/again.log"
equal "Leer eingerichtet" "$(version)" "$V1"
[ "$(grep '^APP_SECRET=' /etc/onyviq/onyviq.env | sha256sum)" != "$secret" ] && pass "Zunächst eigener Geheimschlüssel"
ONYVIQ_YES=1 onyviq restore --apply "$W/rescue.tar.age" --key "$W/key.txt" --new-server
equal "Geheimschlüssel aus dem Backup" "$(grep '^APP_SECRET=' /etc/onyviq/onyviq.env | sha256sum)" "$secret"
equal "Rechte der Einstellungen" "$(stat -c '%U:%G %a' /etc/onyviq/onyviq.env)" "root:onyviq 640"
equal "Alle Daten" "$(texts bela)" "vor dem Update|nach dem Update|nach dem Rollback"
equal "Dieselben Konten" "$(req anna GET /bootstrap | jq -r .profile.id) $(req bela GET /bootstrap | jq -r .profile.id)" "$A $B"
equal "Anfragen aus dem Backup" "$(tickets)" "Frage nach dem Update"
post anna "auf dem neuen Server" >/dev/null
equal "Schreiben geht weiter" "$(texts bela)" "vor dem Update|nach dem Update|nach dem Rollback|auf dem neuen Server"
printf '\n\033[1;32mUpdate, Rollback und Neuanfang bestanden: %s → %s\033[0m\n' "$V0" "$V1"
