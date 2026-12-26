#!/usr/bin/env bash
# Installs a release on a throw-away Ubuntu 24.04 machine with systemd and plays through a year of trouble:
# second setup run, update, broken update, rollback, encrypted backup, restore, crashes.
# NEVER run it on a server with real data.   sudo deploy/test/acceptance.sh release/onyviq-*.tar.gz
# shellcheck source=helpers.sh
. "$(cd "$(dirname "$0")" && pwd)/helpers.sh"
archive=$(readlink -f "$1")
# A variant of the release with another version, as a later update would be.
variant() {
  local dir=$W/$1
  mkdir -p "$dir" && tar -xzf "$archive" -C "$dir" --strip-components=1
  # As a quoted text only: a bare 0.8.3 is a pattern that also fits the number 67108863.
  sed -i "s/\"${V1//./\\.}\"/\"$1\"/" "$dir/server/package.json" "$dir/server/main.mjs"
  echo "$1-test" >"$dir/RELEASE"
  [ -z "${2:-}" ] || echo "$2" >"$dir/server/main.mjs"
  (cd "$dir" && find . -type f ! -name SHA256SUMS -printf '%P\n' | sort | xargs sha256sum >../sums && mv ../sums SHA256SUMS)
}

step "Einrichtung auf leerem System"
# CI images bring their own web server and database cluster settings.
systemctl disable --now apache2 >/dev/null 2>&1 || true
V1=$(unpack release "$archive")
time "$W/release/deploy/setup.sh" --domain "$D" --self-signed
equal "Version läuft" "$(version)" "$V1"
equal "Dienst aktiv" "$(systemctl is-active onyviq)" active
equal "Dienst startet beim Hochfahren" "$(systemctl is-enabled onyviq)" enabled
equal "Umgebung" "$(req x GET /config | jq -r '.env + " " + .registration + " " + (.privateImages|tostring) + " " + (.signal|tostring) + " " + (.safeZone|tostring)')" "alpha invite false false false"

step "Webserver"
H=$(curl -ksSI "$O/")
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy; do grep -qi "^$h:" <<<"$H" || { echo "  FAIL Header $h fehlt" >&2; exit 1; }; done
pass "Sicherheits-Header"
grep -qi 'cache-control: no-cache' <<<"$H" && pass "Startseite wird nicht dauerhaft gespeichert"
for f in sw.js push.js manifest.webmanifest index.html; do curl -ksSI "$O/$f" | tr -d '\r' | grep -qix 'cache-control: no-cache' || { echo "  FAIL $f könnte veraltet bleiben" >&2; exit 1; }; done
etag=$(curl -ksSI "$O/sw.js" | tr -d '\r' | sed -n 's/^etag: //Ip')
equal "Service Worker wird jedes Mal nachgefragt" "$(curl -ksS -o /dev/null -w '%{http_code}' -H "If-None-Match: $etag" "$O/sw.js")" 304
equal "Fehlende Dateien antworten nicht mit der Startseite" "$(curl -ksS -o /dev/null -w '%{http_code}' "$O/assets/fehlt-12345678.js")" 404
js=$(curl -ksS "$O/" | grep -o 'assets/index-[^"]*\.js' | head -1)
curl -ksSI -H 'Accept-Encoding: gzip' "$O/$js" >"$W/js"
grep -qi 'content-encoding: gzip' "$W/js" && grep -qi immutable "$W/js" && pass "App-Dateien vorkomprimiert und lange gültig"
equal "HTTP leitet um" "$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' "http://$D/")" "301 $O/"
equal "Interne Messwerte von außen unsichtbar" "$(curl -ksS "$O/internal/metrics" | grep -c rssMb || true)" 0
equal "Fremde Herkunft wird abgewiesen" "$(curl -ksS -o /dev/null -w '%{http_code}' -H 'Origin: https://evil.example' -H 'Content-Type: application/json' --data-raw '{"email":"a@example.org","password":"x"}' "$O/api/login")" 403
if ss -ltnH | awk '{print $4}' | grep -E ':(3000|5432)$' | grep -vE '^(127\.0\.0\.1|\[::1\]):'; then echo "  FAIL Server oder Datenbank von außen erreichbar" >&2; exit 1; fi
pass "Server und Datenbank nur lokal erreichbar"

step "Konten und Nachrichten"
printf 'kupfer-regen-tasse\n' | onyviq create-owner --email owner@example.org --nick Leuchtturm >/dev/null
A=$(register anna Anna)
B=$(register bela Bela)
[ ${#A} -eq 36 ] && [ ${#B} -eq 36 ] && pass "Zwei Konten über Einladungen"
post anna "erste Nachricht" >/dev/null
equal "Andere Person sieht sie" "$(texts bela)" "erste Nachricht"
cookie=$(awk '/__Host-onyviq/ {print $6 "=" $7}' "$W/bela.jar")
NODE_TLS_REJECT_UNAUTHORIZED=0 NODE_NO_WARNINGS=1 COOKIE=$cookie O=$O /opt/onyviq/node/bin/node -e '
  const ws = new WebSocket(process.env.O.replace("https", "wss") + "/api/live", { headers: { cookie: process.env.COOKIE, origin: process.env.O } });
  const end = setTimeout(() => (console.log("timeout"), process.exit(1)), 8000);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "ready") ws.send(JSON.stringify({ t: "sub", c: "global" })); if (m.t === "msgs") { console.log(m.items[0].text); clearTimeout(end); ws.close(); } };
  ws.onerror = (e) => (console.log("error", e.message), process.exit(1));' >"$W/live" &
live=$!
sleep 2
post anna "live durch nginx" >/dev/null
wait $live
equal "Echtzeit durch den Webserver" "$(cat "$W/live")" "live durch nginx"
equal "Adressen im Protokoll gekürzt" "$(grep -c '127\.0\.0\.1' /var/log/nginx/onyviq.log || true)" 0

step "Zweiter Lauf der Einrichtung"
before=$(sha256sum /etc/onyviq/onyviq.env)
"$W/release/deploy/setup.sh" --domain "$D" --self-signed >"$W/second.log"
equal "Einstellungen und Geheimnis unverändert" "$(sha256sum /etc/onyviq/onyviq.env)" "$before"
equal "Daten unverändert" "$(texts bela)" "erste Nachricht|live durch nginx"

step "Update"
variant 9.0.1
onyviq deploy "$W/9.0.1"
equal "Neue Version" "$(version)" 9.0.1
equal "Sitzungen und Daten bleiben" "$(texts anna)" "erste Nachricht|live durch nginx"
ls /var/backups/onyviq/*before-deploy* >/dev/null && pass "Backup vor dem Update"

step "Fehlerhaftes Update"
variant 9.0.2 "throw new Error('kaputt');"
if onyviq deploy "$W/9.0.2" >"$W/broken.log" 2>&1; then echo "  FAIL Fehler nicht bemerkt" >&2; exit 1; fi
equal "Von selbst zurück" "$(version)" 9.0.1
variant 9.0.3 && echo beschädigt >>"$W/9.0.3/web/index.html"
if onyviq deploy "$W/9.0.3" >/dev/null 2>&1; then echo "  FAIL beschädigtes Release angenommen" >&2; exit 1; fi
equal "Beschädigtes Release abgelehnt" "$(version)" 9.0.1

step "Rollback"
onyviq rollback
equal "Vorherige Version" "$(version)" "$V1"
equal "Daten" "$(texts bela)" "erste Nachricht|live durch nginx"

step "Geschützter Raum"
sql() { (cd / && runuser -u "$1" -- psql -Atqd onyviq -c "$2"); }
rooms() { req "$1" GET /bootstrap | jq -r '[.rooms[].id] | index("r-midnight") != null'; }
equal "Offener Raum sichtbar" "$(rooms bela)" true
sql postgres "update rooms set kind = 'private' where id = 'r-midnight'" >/dev/null
equal "Privater Raum unsichtbar für andere" "$(rooms bela)" false
equal "Verlauf gesperrt" "$(req bela GET /channels/r-midnight/messages | jq -r '.items == null')" true
equal "Ältere Versionen sehen ihn nicht" "$(sql onyviq "select count(*) from rooms where id = 'r-midnight'")" 0

step "Verschlüsseltes Backup und Wiederherstellung"
age-keygen -o "$W/key.txt" 2>/dev/null
sed -i "s/^BACKUP_RECIPIENT=.*/BACKUP_RECIPIENT=$(age-keygen -y "$W/key.txt")/" /etc/onyviq/backup.env
systemctl start onyviq-backup.service
file=$(find /var/backups/onyviq -name '*-daily.tar.age' | sort | tail -1)
[ -s "$file" ] && pass "Backup über den Zeitdienst: $(basename "$file")"
onyviq restore --check "$file" --key "$W/key.txt"
post anna "nach dem Backup" >/dev/null
# Bela is erased after the backup and must stay erased.
echo "$B $(date -u +%FT%TZ)" >>/var/lib/onyviq/erasures.log
ONYVIQ_YES=1 onyviq restore --apply "$file" --key "$W/key.txt"
equal "Stand des Backups" "$(texts anna)" "erste Nachricht|live durch nginx"
equal "Gelöschtes Konto bleibt gelöscht" "$(runuser -u postgres -- psql -Atqd onyviq -c "select status from users where id = '$B'")" deleted
equal "Geschützter Raum bleibt geschützt" "$(rooms anna) $(sql onyviq "select count(*) from rooms where id = 'r-midnight'") $(sql postgres "select kind from rooms where id = 'r-midnight'")" "false 0 private"
equal "Vorheriger Stand aufgehoben" "$(runuser -u postgres -- psql -Atqc "select count(*) from pg_database where datname like 'onyviq_before_%'")" 1
post anna "nach der Wiederherstellung" >/dev/null
equal "Schreiben geht weiter" "$(texts anna)" "erste Nachricht|live durch nginx|nach der Wiederherstellung"

step "Störungen"
kill -9 "$(systemctl show -p MainPID --value onyviq)"
for _ in $(seq 30); do sleep 0.5; [ "$(version 2>/dev/null || true)" = "$V1" ] && break; done
equal "Absturz: startet von selbst" "$(version)" "$V1"
systemctl restart postgresql
for _ in $(seq 30); do sleep 0.5; [ "$(version 2>/dev/null || true)" = "$V1" ] && break; done
equal "Neustart der Datenbank überstanden" "$(texts anna)" "erste Nachricht|live durch nginx|nach der Wiederherstellung"
systemctl stop onyviq
equal "Ausfall wird der App gemeldet" "$(req anna GET /bootstrap | jq -r .error)" unavailable
if systemctl start onyviq-health.service 2>/dev/null; then echo "  FAIL Überwachung meldet nichts" >&2; exit 1; fi
pass "Überwachung meldet den Ausfall"
systemctl start onyviq
for _ in $(seq 30); do sleep 0.5; [ "$(version 2>/dev/null || true)" = "$V1" ] && break; done
systemctl start onyviq-health.service && pass "Überwachung meldet Erholung"
report=$(cd / && runuser -u onyviq -- cat /run/onyviq-status/host.json)
equal "Bericht für die Betriebsseite" "$(jq -r '[(.failedUnits | type), (.problems | length), (.lastBackup > 0), (.certDays | type)] | join(" ")' <<<"$report")" "array 0 true null"
equal "Kein Schreibrecht der App darauf" "$(cd / && runuser -u onyviq -- test -w /run/onyviq-status/host.json && echo ja || echo nein)" nein

step "Zustand"
onyviq status
echo "  Speicher laut systemd: $(($(systemctl show -p MemoryCurrent --value onyviq) / 1048576)) MB"
systemd-analyze security --no-pager onyviq.service | tail -1
printf '\n\033[1;32mAlle Abnahmeprüfungen bestanden.\033[0m\n'
