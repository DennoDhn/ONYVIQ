#!/usr/bin/env bash
# Puts the nginx configuration in place and gets the certificate. Run again once the domain points here.
here=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
# shellcheck source=lib.sh
. "$here/bin/lib.sh"
need_root
DOMAIN='' EMAIL='' WWW=no TLS=letsencrypt
# shellcheck disable=SC1091
. "$ETC/setup.env"
names=$DOMAIN
[ "$WWW" = yes ] && names="$DOMAIN www.$DOMAIN"

# 400 open chats need about 800 connections; the default is 768.
sed -i -E 's/^([[:space:]]*)worker_connections[[:space:]]+[0-9]+;/\1worker_connections 2048;/' /etc/nginx/nginx.conf
echo 'worker_rlimit_nofile 8192;' >/etc/nginx/modules-enabled/99-onyviq.conf
install -m 644 "$here/nginx/headers.conf" /etc/nginx/snippets/onyviq-headers.conf
install -m 644 "$here/nginx/proxy.conf" /etc/nginx/snippets/onyviq-proxy.conf

# Some server images come with another web server that already holds the ports.
other=$(ss -ltnpH '( sport = :80 or sport = :443 )' | grep -v '"nginx"' | grep -o '(("[^"]*"' | tr -d '("' | sort -u | tr '\n' ' ' || true)
[ -z "$other" ] || die "Port 80 oder 443 ist belegt durch: $other– bitte zuerst beenden (z. B. sudo systemctl disable --now apache2)."

render() {
  local site=/etc/nginx/sites-available/onyviq
  [ ! -f "$site" ] || cp "$site" "$site.before"
  sed -e "s|@DOMAIN@|$DOMAIN|g" -e "s|@NAMES@|$names|g" -e "s|@CERT@|${cert:-}|g" "$here/nginx/$1" >"$site.new"
  # Servers without IPv6 cannot open these addresses.
  [ -s /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$site.new"
  mv "$site.new" "$site"
  ln -sfn ../sites-available/onyviq /etc/nginx/sites-enabled/onyviq
  rm -f /etc/nginx/sites-enabled/default
  if ! nginx -t -q; then
    [ ! -f "$site.before" ] || mv "$site.before" "$site"
    die "Die nginx-Konfiguration ist ungültig; die vorherige bleibt aktiv."
  fi
  systemctl enable nginx >/dev/null 2>&1
  systemctl reload-or-restart nginx
}

if [ "$TLS" = selfsigned ]; then
  cert=/etc/ssl/onyviq
  if [ ! -f "$cert/fullchain.pem" ]; then
    install -d -m 700 "$cert"
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 90 -subj "/CN=$DOMAIN" -addext "subjectAltName=DNS:$DOMAIN" -keyout "$cert/privkey.pem" -out "$cert/fullchain.pem" 2>/dev/null
  fi
  render site.conf
  warn "Testzertifikat aktiv. Browser zeigen eine Warnung."
  exit 0
fi

cert=/etc/letsencrypt/live/$DOMAIN
if [ ! -f "$cert/fullchain.pem" ]; then
  render setup.conf
  args=()
  for n in $names; do args+=(-d "$n"); done
  if ! certbot certonly --webroot -w /var/www/onyviq-acme --non-interactive --agree-tos -m "$EMAIL" "${args[@]}"; then
    warn "Noch kein Zertifikat. Zeigt die Domain schon auf diesen Server?"
    warn "Prüfen: getent ahosts $DOMAIN · Dieser Server: $(hostname -I | awk '{print $1}')"
    warn "Danach erneut: sudo onyviq https"
    exit 0
  fi
fi
install -d /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nsystemctl reload nginx\n' >/etc/letsencrypt/renewal-hooks/deploy/onyviq
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/onyviq
systemctl enable --now certbot.timer >/dev/null 2>&1
render site.conf
ok "https://$DOMAIN ist eingerichtet, das Zertifikat erneuert sich selbst"
