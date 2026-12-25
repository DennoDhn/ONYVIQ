#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 server for ONYVIQ and installs the release this file came with.
# Safe to run again: existing settings, secrets and data are kept.
#
#   sudo ./setup.sh --domain example.org --email admin@example.org [--www] [--swap] [--self-signed]
#
# --email        for expiry notices of Let's Encrypt
# --www          also serve www.<domain> (redirects to <domain>)
# --swap         add 2 GB swap (recommended with 1 GB RAM)
# --self-signed  test certificate instead of Let's Encrypt (trial runs without a domain)
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=bin/lib.sh
. "$here/bin/lib.sh"
need_root

DOMAIN='' EMAIL='' WWW=no TLS=letsencrypt swap=no
# shellcheck disable=SC1091
[ -f "$ETC/setup.env" ] && . "$ETC/setup.env"
while [ $# -gt 0 ]; do
  case $1 in
    --domain) DOMAIN=${2:?}; shift 2 ;;
    --email) EMAIL=${2:?}; shift 2 ;;
    --www) WWW=yes; shift ;;
    --swap) swap=yes; shift ;;
    --self-signed) TLS=selfsigned; shift ;;
    *) die "Unbekannte Option: $1" ;;
  esac
done
[[ $DOMAIN =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die "Bitte --domain angeben (Kleinbuchstaben, ohne https://)."
if [ "$TLS" = letsencrypt ]; then [[ $EMAIL =~ ^[^[:space:]\'\"]+@[^[:space:]\'\"]+$ ]] || die "Bitte --email für Let's Encrypt angeben."; fi

# shellcheck disable=SC1091
. /etc/os-release
[ "$ID $VERSION_ID" = "ubuntu 24.04" ] || die "Gedacht für Ubuntu 24.04, gefunden: $PRETTY_NAME"
case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "Nicht unterstützte Architektur" ;; esac
# shellcheck source=versions.env
. "$here/versions.env"

info "Systempakete"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update -qq
apt-get install -y -qq postgresql-16 nginx certbot ufw unattended-upgrades age rsync curl xz-utils openssl logrotate jq >/dev/null
ok "PostgreSQL, nginx, certbot, ufw, automatische Sicherheitsupdates"

info "Benutzer und Verzeichnisse"
for u in "$APP_USER" "$OWNER_USER"; do
  id "$u" >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin "$u"
done
install -d -m 755 "$APP_HOME" "$APP_HOME/releases" "$ETC" "$ETC/legal" /var/www/onyviq-acme
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$DATA" "$DATA/media"
install -d -m 700 "$BACKUPS"
ok "Server läuft als '$APP_USER', Migrationen als '$OWNER_USER'"

info "Node.js"
[ "$("$NODE" --version 2>/dev/null || true)" = "v$NODE_VERSION" ] || "$here/bin/install-node.sh" "$NODE_VERSION" "$arch"
ok "$("$NODE" --version)"

if [ "$swap" = yes ]; then
  info "Swap"
  "$here/bin/swap.sh"
fi

info "PostgreSQL"
conf=/etc/postgresql/16/main/conf.d/onyviq.conf
if ! cmp -s "$here/config/postgresql.conf" "$conf"; then
  install -m 644 "$here/config/postgresql.conf" "$conf"
  systemctl restart postgresql
fi
systemctl enable --now postgresql >/dev/null 2>&1
for ((i = 0; i < 60; i++)); do as_postgres pg_isready -q && break; sleep 0.5; done
for r in "$APP_USER" "$OWNER_USER"; do
  [ "$(as_postgres psql -Atqc "select 1 from pg_roles where rolname = '$r'")" = 1 ] || as_postgres psql -qc "create role $r login"
done
as_postgres psql -q -c "alter role $APP_USER connection limit 12" -c "alter role $APP_USER set statement_timeout = '15s'"
if [ "$(as_postgres psql -Atqc "select 1 from pg_database where datname = '$DB'")" != 1 ]; then
  as_postgres createdb --owner "$OWNER_USER" --encoding UTF8 --template template0 --locale C.UTF-8 "$DB"
  ok "Datenbank '$DB' angelegt"
else
  ok "Datenbank '$DB' besteht bereits und bleibt unverändert"
fi
as_postgres psql -qd "$DB" -c "revoke all on database $DB from public" -c "grant connect on database $DB to $APP_USER" -c "revoke create on schema public from public"
ok "Nur lokal über Unix-Socket erreichbar, Anmeldung über den Systembenutzer (kein Passwort)"

info "Einstellungen"
if [ ! -f "$ETC/onyviq.env" ]; then
  tmp=$(mktemp "$ETC/.env.XXXXXX")
  secret=$(openssl rand -hex 48)
  while IFS= read -r line; do
    case $line in
      APP_ORIGIN=*) line="APP_ORIGIN=https://$DOMAIN" ;;
      APP_SECRET=*) line="APP_SECRET=$secret" ;;
    esac
    printf '%s\n' "$line"
  done <"$here/config/.env.example" >"$tmp"
  chown root:"$APP_USER" "$tmp" && chmod 640 "$tmp" && mv "$tmp" "$ETC/onyviq.env"
  ok "$ETC/onyviq.env mit neuem Geheimschlüssel angelegt"
else
  ok "$ETC/onyviq.env besteht bereits und bleibt unverändert"
fi
[ -f "$ETC/backup.env" ] || install -m 600 "$here/config/backup.env.example" "$ETC/backup.env"
printf 'DOMAIN=%s\nEMAIL=%s\nWWW=%s\nTLS=%s\n' "$DOMAIN" "$EMAIL" "$WWW" "$TLS" >"$ETC/setup.env"

info "Protokolle"
install -m 644 "$here/config/logrotate" /etc/logrotate.d/onyviq
install -d /etc/systemd/journald.conf.d
install -m 644 "$here/config/journald.conf" /etc/systemd/journald.conf.d/onyviq.conf
systemctl restart systemd-journald
ok "Protokolle werden nach 14 Tagen gelöscht"

info "Firewall"
# The port of the running SSH server is opened first, so nobody locks themselves out.
ssh_ports=$(sshd -T 2>/dev/null | awk '$1 == "port" {print $2}' || true)
[ -n "${SSH_CONNECTION:-}" ] && ssh_ports="$ssh_ports ${SSH_CONNECTION##* }"
for p in ${ssh_ports:-22}; do ufw allow "$p/tcp" >/dev/null; done
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
ok "Offen: SSH, 80, 443"

info "Release installieren"
"$here/bin/deploy.sh" "$(dirname "$here")"

info "Webserver und Zertifikat"
"$here/bin/https.sh"

systemctl enable --now onyviq-backup.timer onyviq-health.timer >/dev/null 2>&1
ok "Tägliches Backup und Überwachung aktiv"

cat <<TXT

Fertig. Nächste Schritte:
  1. Owner-Konto:   sudo onyviq create-owner --email <adresse> --nick <name>
  2. Anmelden unter https://$DOMAIN und den zweiten Faktor einrichten
  3. Einladung:     sudo onyviq invite --uses 1 --label "Testrunde"
  4. Verschlüsselte Backups einrichten: docs/SERVER_SETUP.md, Abschnitt Backups
Zustand jederzeit: sudo onyviq status
TXT
