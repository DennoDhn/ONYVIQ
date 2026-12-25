#!/usr/bin/env bash
# One look at the state of the server.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
prev=$(readlink -e "$APP_HOME/previous" || true)
info "ONYVIQ"
echo "  Release:   $(basename "$(readlink -e "$APP_HOME/current")") · davor: $(basename "${prev:-keines}")"
echo "  Dienst:    $(systemctl is-active onyviq || true)"
if m=$(curl -fsS -m 5 "http://127.0.0.1:$PORT/internal/metrics" 2>/dev/null); then
  jq -r '"  Laufzeit:  \(.uptimeSeconds / 3600 | floor) h\n  Personen:  \(.online) online über \(.connections) Verbindungen, \(.members) Konten\n  Speicher:  \(.rssMb) MB, Reaktionszeit p99 \(.loopP99Ms) ms\n  Datenbank: \(.dbMb) MB, Pool \(.pool.total) (wartend \(.pool.waiting))\n  Offene Meldungen: \(.openCases)"' <<<"$m"
else
  warn "Der Server antwortet nicht. Siehe: journalctl -u onyviq -n 50"
fi
info "Server"
free -m | awk '/^Mem/ {printf "  Arbeitsspeicher: %d von %d MB verfügbar\n", $7, $2} /^Swap/ {printf "  Swap: %d von %d MB benutzt\n", $3, $2}'
echo "  Last: $(cut -d' ' -f1-3 /proc/loadavg) bei $(nproc) Kern(en)"
df -h --output=used,size,pcent / | awk 'NR == 2 {printf "  Datenträger: %s von %s (%s)\n", $1, $2, $3}'
info "Backups"
find "$BACKUPS" -maxdepth 1 -name '2*.tar*' -printf '  %TY-%Tm-%Td %TH:%TM  %f  %k KB\n' | sort -r | sed -n 1,5p
info "Überwachung"
if "$(cd "$(dirname "$0")" && pwd)/health.sh"; then ok "Keine Auffälligkeiten"; fi
