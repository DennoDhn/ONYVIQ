#!/usr/bin/env bash
# Back to the release before the current one. The database stays as it is: migrations only add,
# and every release has to work with the schema of its successor (docs/DEPLOYMENT.md).
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
lock 60
prev=$(readlink -e "$APP_HOME/previous" || true)
cur=$(readlink -e "$APP_HOME/current" || true)
if [ -z "$prev" ] || [ "$prev" = "$cur" ]; then die "Es gibt kein vorheriges Release."; fi
info "$(basename "$cur") → $(basename "$prev")"
app_cli "$prev" "$APP_USER" check-config
# Versions before 0.11 would let everybody in who is still waiting for the start. The next start of 0.11 lifts this again.
app_cli "$cur" "$APP_USER" hold-waiting
ln -sfn "$prev" "$APP_HOME/current.new" && mv -T "$APP_HOME/current.new" "$APP_HOME/current"
ln -sfn "$cur" "$APP_HOME/previous"
install_units "$prev"
systemctl restart onyviq
wait_ready "$(release_version "$prev")" || die "Auch das vorherige Release antwortet nicht. Siehe: journalctl -u onyviq"
ok "Version $(release_version "$prev") läuft"
