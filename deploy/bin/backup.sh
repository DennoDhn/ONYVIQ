#!/usr/bin/env bash
# Writes one backup: database, private media, settings. Encrypted when BACKUP_RECIPIENT is set.
#   backup.sh [--tag name]
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
[ -n "${ONYVIQ_LOCKED:-}" ] || lock 300
tag=daily
[ "${1:-}" = --tag ] && tag=${2:?}
[[ $tag =~ ^[a-z-]+$ ]] || die "Ungültige Bezeichnung."
KEEP_DAYS=14 BACKUP_RECIPIENT='' BACKUP_REMOTE=''
# shellcheck disable=SC1091
[ -f "$ETC/backup.env" ] && . "$ETC/backup.env"
umask 077

name=$(date -u +%Y%m%dT%H%M%SZ)-$tag
work=$(mktemp -d "$BACKUPS/.work.XXXXXX")
trap 'rm -rf "${work:?}"' EXIT
info "Backup $name"

as_postgres pg_dump --format=custom --compress=6 "$DB" >"$work/database.dump"
pg_restore --list "$work/database.dump" >"$work/contents.txt"
grep -q 'TABLE DATA public users' "$work/contents.txt" || die "Der Datenbankabzug ist unvollständig."
tar -C "$DATA" -cf "$work/media.tar" media
tar -C / -cf "$work/settings.tar" "${ETC#/}"
[ ! -f "$DATA/erasures.log" ] || cp "$DATA/erasures.log" "$work/erasures.log"
basename "$(readlink -e "$APP_HOME/current")" >"$work/RELEASE"
(cd "$work" && sha256sum -- *.* RELEASE >SHA256SUMS)

out=$BACKUPS/$name.tar
if [ -n "$BACKUP_RECIPIENT" ]; then
  out=$out.age
  tar -C "$work" -cf - . | age -r "$BACKUP_RECIPIENT" -o "$out.part"
else
  warn "BACKUP_RECIPIENT ist leer: Das Backup ist nicht verschlüsselt und bleibt auf diesem Server."
  tar -C "$work" -cf "$out.part" .
fi
mv "$out.part" "$out"
ok "$(basename "$out") · $(du -h "$out" | cut -f1)"

# Older copies go: deleted accounts must not live on in backups for long.
find "$BACKUPS" -maxdepth 1 -type f -name '2*.tar*' -mtime "+$KEEP_DAYS" -delete

if [ -n "$BACKUP_REMOTE" ]; then
  if [ -n "$BACKUP_RECIPIENT" ]; then
    # --delete applies the same retention to the second place; other files there are left alone.
    rsync -a --delete --chmod=F600 --include='2*.tar.age' --exclude='*' -e "ssh -o BatchMode=yes" "$BACKUPS/" "$BACKUP_REMOTE/"
    ok "Kopie am zweiten Ort"
  else
    warn "Keine Übertragung: Nur verschlüsselte Backups verlassen den Server."
  fi
fi
date +%s >"$BACKUPS/.last-success"
