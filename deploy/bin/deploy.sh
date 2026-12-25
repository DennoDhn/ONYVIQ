#!/usr/bin/env bash
# Installs a release and switches to it. Goes back by itself when the new version does not start.
#   sudo deploy.sh <onyviq-x.y.z.tar.gz | unpacked release directory>
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
src=${1:?Release fehlt}
lock 60

install -d -m 755 "$APP_HOME/releases"
tmp=$(mktemp -d "$APP_HOME/releases/.unpack.XXXXXX")
trap 'rm -rf "${tmp:?}"' EXIT
if [ -f "$src" ]; then
  if [ -f "$src.sha256" ]; then
    (cd "$(dirname "$src")" && sha256sum -c --quiet "$(basename "$src").sha256") || die "Prüfsumme des Releases stimmt nicht."
  else
    warn "Keine .sha256-Datei neben dem Release; die Prüfsumme wird nicht geprüft."
  fi
  tar -xzf "$src" -C "$tmp" --no-same-owner --strip-components=1
else
  cp -r "$src/." "$tmp/"
fi
for f in server/main.mjs server/cli.mjs web/index.html deploy/versions.env RELEASE SHA256SUMS; do [ -f "$tmp/$f" ] || die "Kein vollständiges Release: $f fehlt."; done
(cd "$tmp" && sha256sum -c --quiet SHA256SUMS) || die "Dateien des Releases sind beschädigt."

version=$(release_version "$tmp")
id=$(cat "$tmp/RELEASE")
[[ $id =~ ^[0-9][A-Za-z0-9._-]+$ ]] || die "Ungültige Release-Kennung."
target=$APP_HOME/releases/$id
info "Release $id"

# shellcheck source=../versions.env
. "$tmp/deploy/versions.env"
if [ "$("$NODE" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
  case $(uname -m) in aarch64) arch=arm64 ;; *) arch=x64 ;; esac
  "$tmp/deploy/bin/install-node.sh" "$NODE_VERSION" "$arch"
  ok "Node.js $NODE_VERSION"
fi

old=$(readlink -e "$APP_HOME/current" || true)
if [ ! -d "$target" ]; then
  chown -R root:root "$tmp"
  chmod -R u=rwX,go=rX "$tmp"
  cp -a "$tmp" "$target.new" && mv -T "$target.new" "$target"
fi

app_cli "$target" "$APP_USER" check-config
if [ -n "$old" ] && [ "$old" != "$target" ]; then
  # Migrations only ever add; still, a fresh copy exists before each of them.
  ONYVIQ_LOCKED=1 "$target/deploy/bin/backup.sh" --tag before-deploy
fi
run_migrations "$target"

switch_to() { ln -sfn "$1" "$APP_HOME/current.new" && mv -T "$APP_HOME/current.new" "$APP_HOME/current"; }
switch_to "$target"
reload=no
for f in "$target"/deploy/systemd/*; do
  cmp -s "$f" "/etc/systemd/system/$(basename "$f")" || { install -m 644 "$f" /etc/systemd/system/; reload=yes; }
done
[ "$reload" = no ] || systemctl daemon-reload
ln -sfn "$APP_HOME/current/deploy/bin/onyviq" /usr/local/sbin/onyviq
systemctl enable onyviq >/dev/null 2>&1
systemctl restart onyviq

if wait_ready "$version"; then
  ok "Version $version läuft"
else
  warn "Version $version antwortet nicht. Letzte Meldungen:"
  journalctl -u onyviq -n 15 --no-pager >&2 || true
  if [ -n "$old" ] && [ "$old" != "$target" ]; then
    switch_to "$old"
    systemctl restart onyviq
    if wait_ready "$(release_version "$old")"; then die "Zurück auf $(basename "$old"). Das neue Release ist nicht aktiv."; fi
  fi
  die "Der Server läuft nicht. Siehe: journalctl -u onyviq"
fi

if [ -n "$old" ] && [ "$old" != "$target" ]; then ln -sfn "$old" "$APP_HOME/previous"; fi
# The active release and the one before stay, and one more in reserve.
prev=$(readlink -e "$APP_HOME/previous" || true)
spare=0
while read -r name; do
  dir=$APP_HOME/releases/$name
  if [ "$dir" = "$target" ] || [ "$dir" = "$prev" ]; then continue; fi
  spare=$((spare + 1))
  [ "$spare" -le 1 ] || rm -rf "${APP_HOME:?}/releases/${name:?}"
done < <(find "$APP_HOME/releases" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*' -printf '%T@ %f\n' | sort -rn | cut -d' ' -f2)
