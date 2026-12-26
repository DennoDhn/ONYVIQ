#!/usr/bin/env bash
# Runs every two minutes. Restarts a hanging server and reports problems once, not every time.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
state=/run/onyviq-health
mkdir -p "$state"
ALERT_URL='' DISK_LIMIT=85
# shellcheck disable=SC1091
[ -f "$ETC/backup.env" ] && . "$ETC/backup.env"
problems=()

if curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$PORT/readyz" 2>/dev/null; then
  echo 0 >"$state/failures"
else
  n=$(($(cat "$state/failures" 2>/dev/null || echo 0) + 1))
  echo "$n" >"$state/failures"
  problems+=("Server antwortet nicht")
  [ "$n" -ne 3 ] || systemctl restart onyviq || true
fi
systemctl is-active -q postgresql || problems+=("PostgreSQL läuft nicht")
systemctl is-active -q nginx || problems+=("nginx läuft nicht")

disk=$(df --output=pcent / | tail -1 | tr -dc 0-9)
[ "$disk" -lt "$DISK_LIMIT" ] || problems+=("Datenträger fast voll")
mem=$(awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo)
[ "$mem" -ge 60 ] || problems+=("Arbeitsspeicher fast voll")

last=$(cat "$BACKUPS/.last-success" 2>/dev/null || stat -c %Y "$ETC/onyviq.env")
[ $(($(date +%s) - last)) -lt 129600 ] || problems+=("Letztes Backup ist älter als 36 Stunden")

domain=$(sed -n 's/^DOMAIN=//p' "$ETC/setup.env" 2>/dev/null || true)
pem=/etc/letsencrypt/live/$domain/fullchain.pem
if [ -f "$pem" ] && ! openssl x509 -checkend 1209600 -noout -in "$pem" >/dev/null; then problems+=("Zertifikat läuft in weniger als 14 Tagen ab"); fi

# The same facts for the operation page. The app has no rights of its own to see them.
status=/run/onyviq-status
install -d -m 755 "$status"
cert=null
[ ! -f "$pem" ] || cert=$((($(date -d "$(openssl x509 -enddate -noout -in "$pem" | cut -d= -f2)" +%s) - $(date +%s)) / 86400))
restarts=$(systemctl show -p NRestarts --value onyviq 2>/dev/null || true)
failed=$(systemctl list-units --state=failed --plain --no-legend 2>/dev/null | awk '$1 != "onyviq-health.service" {print $1}' | head -20 || true)
if jq -n --arg units "$failed" --arg problems "$(printf '%s\n' "${problems[@]}")" --argjson at "$(date +%s)" --argjson restarts "${restarts:-0}" \
  --argjson cert "$cert" --argjson backup "$(cat "$BACKUPS/.last-success" 2>/dev/null || echo null)" \
  '{at: $at, failedUnits: ($units | split("\n") | map(select(test("^[\\w@.:-]{1,80}$")))), lastBackup: $backup, restarts: $restarts, certDays: $cert, problems: ($problems | split("\n") | map(select(. != "")))}' \
  >"$status/host.json.new"; then
  chmod 644 "$status/host.json.new" && mv "$status/host.json.new" "$status/host.json"
fi

text='Alles in Ordnung'
[ ${#problems[@]} -eq 0 ] || text=$(printf '%s · ' "${problems[@]}")
text=${text% · }
before=$(cat "$state/reported" 2>/dev/null || echo 'Alles in Ordnung')
if [ "$text" != "$before" ]; then
  printf '%s' "$text" >"$state/reported"
  if [ ${#problems[@]} -gt 0 ]; then logger -p daemon.err -t onyviq-health -- "$text"; else logger -t onyviq-health -- "$text"; fi
  # Any service that accepts plain text by POST. The text contains no personal data.
  [ -z "$ALERT_URL" ] || curl -fsS -m 10 -o /dev/null --data-raw "ONYVIQ: $text" "$ALERT_URL" || logger -p daemon.warning -t onyviq-health "Benachrichtigung nicht zugestellt"
fi
[ ${#problems[@]} -eq 0 ] || { printf '%s\n' "${problems[@]}" >&2; exit 1; }
