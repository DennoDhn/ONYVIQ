# shellcheck shell=bash
# Shared by all ONYVIQ scripts. Sourced, not executed.
set -Eeuo pipefail
umask 027

# shellcheck disable=SC2034  # used by the scripts that source this file
{
  APP_HOME=/opt/onyviq
  ETC=/etc/onyviq
  DATA=/var/lib/onyviq
  BACKUPS=/var/backups/onyviq
  APP_USER=onyviq            # runs the server; database role with the same name
  OWNER_USER=onyviq_owner    # owns the tables; only migrations run as this user
  DB=onyviq
  NODE=$APP_HOME/node/bin/node
  PORT=3000
}

info() { printf '\033[1m→ %s\033[0m\n' "$*"; }
ok() { printf '  ✓ %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }
die() { printf '✗ %s\n' "$*" >&2; exit 1; }

need_root() { [ "$(id -u)" -eq 0 ] || die "Bitte mit sudo ausführen."; }

# Only one maintenance task at a time (deploy, restore, backup).
lock() {
  exec 9>/run/lock/onyviq.lock
  flock -w "${1:-10}" 9 || die "Eine andere Wartung läuft gerade."
}

as_postgres() { (cd / && runuser -u postgres -- "$@"); }

# Runs the command line tool of a release with the server's settings.
app_cli() {
  local release=$1 user=$2
  shift 2
  (
    set -a
    # shellcheck disable=SC1091
    . "$ETC/onyviq.env"
    set +a
    cd / && runuser -u "$user" --preserve-environment -- "$NODE" "$release/server/cli.mjs" "$@"
  )
}

run_migrations() {
  MIGRATE_DATABASE_URL="postgres://$OWNER_USER@/${2:-$DB}?host=/var/run/postgresql" APP_DB_ROLE=$APP_USER app_cli "$1" "$OWNER_USER" migrate
}

running_version() { curl -fsS -m 3 "http://127.0.0.1:$PORT/readyz" 2>/dev/null | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'; }

# The service files always belong to the running release, also after going back.
install_units() {
  local f reload=no
  for f in "$1"/deploy/systemd/*; do
    cmp -s "$f" "/etc/systemd/system/$(basename "$f")" || { install -m 644 "$f" /etc/systemd/system/; reload=yes; }
  done
  [ "$reload" = no ] || systemctl daemon-reload
}

# Waits until the server answers, reaches the database and has the expected version.
wait_ready() {
  local want=$1 i
  for ((i = 0; i < 40; i++)); do
    [ "$(running_version || true)" = "$want" ] && return 0
    sleep 0.5
  done
  return 1
}

release_version() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$1/server/package.json"; }
