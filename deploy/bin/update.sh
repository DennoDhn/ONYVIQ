#!/usr/bin/env bash
# System updates (PostgreSQL, nginx, Ubuntu). ONYVIQ itself is updated with deploy.sh.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
lock 60
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
ONYVIQ_LOCKED=1 "$(cd "$(dirname "$0")" && pwd)/backup.sh" --tag before-update
info "Systemupdates"
apt-get update -qq
apt-get upgrade -y -qq -o Dpkg::Options::=--force-confold
nginx -t -q && systemctl reload nginx
version=$(release_version "$(readlink -e "$APP_HOME/current")")
wait_ready "$version" || systemctl restart onyviq
wait_ready "$version" || die "ONYVIQ antwortet nach dem Update nicht. Siehe: journalctl -u onyviq"
ok "System aktuell, ONYVIQ $version läuft"
[ ! -f /var/run/reboot-required ] || warn "Ein Neustart des Servers steht aus: sudo reboot (Unterbrechung etwa eine Minute)"
