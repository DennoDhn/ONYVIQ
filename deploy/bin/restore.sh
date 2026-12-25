#!/usr/bin/env bash
# Restores a backup.
#   restore.sh --check <file> [--key identity.txt]   reads it back into a temporary database, changes nothing
#   restore.sh --apply <file> [--key identity.txt] [--new-server]
#                                                    replaces the data; the current state is kept as a database copy
# --new-server  after the loss of the old one: also takes the secret from the backup. Without it no second factor works.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
usage() { die "Aufruf: onyviq restore --check|--apply <Datei> [--key <Schlüsseldatei>] [--new-server]"; }
mode=${1:-} file=${2:-} key='' adopt=no
if [[ $mode != --check && $mode != --apply ]] || [ ! -f "$file" ]; then usage; fi
shift 2
while [ $# -gt 0 ]; do
  case $1 in
    --key) key=${2:?}; shift 2 ;;
    --new-server) adopt=yes; shift ;;
    *) usage ;;
  esac
done
lock 60
umask 077
work=$(mktemp -d "$BACKUPS/.restore.XXXXXX")
fresh=onyviq_restore
cleanup() {
  rm -rf "${work:?}"
  as_postgres dropdb --if-exists --force "$fresh" 2>/dev/null || true
}
trap cleanup EXIT

info "Backup prüfen"
if [[ $file == *.age ]]; then
  [ -n "$key" ] || die "Verschlüsseltes Backup: bitte --key angeben."
  age -d -i "$key" "$file" | tar -C "$work" -xf -
else
  tar -C "$work" -xf "$file"
fi
(cd "$work" && sha256sum -c --quiet SHA256SUMS) || die "Das Backup ist beschädigt."
ok "Prüfsummen stimmen"

info "Datenbank einspielen (Kopie)"
as_postgres dropdb --if-exists --force "$fresh"
as_postgres createdb --owner "$OWNER_USER" --encoding UTF8 --template template0 --locale C.UTF-8 "$fresh"
as_postgres pg_restore --exit-on-error --dbname "$fresh" <"$work/database.dump"
count() { as_postgres psql -Atqd "$1" -c "select format('%s Konten, %s Nachrichten, %s Protokolleinträge', (select count(*) from users), (select count(*) from messages), (select count(*) from audit_events))"; }
ok "$(count "$fresh")"
if [ "$mode" = --check ]; then
  ok "Das Backup ist vollständig lesbar. Es wurde nichts verändert."
  exit 0
fi

cat <<TXT

Jetzt aktiv:  $(count "$DB")
Aus Backup:   $(count "$fresh")
Die Daten werden ersetzt. Der jetzige Stand bleibt als eigene Datenbank erhalten.
TXT
if [ "${ONYVIQ_YES:-}" != 1 ]; then
  read -r -p "Zum Fortfahren RESTORE eingeben: " answer
  [ "$answer" = RESTORE ] || die "Abgebrochen. Es wurde nichts verändert."
fi

if [ "$adopt" = yes ]; then
  secret=$(tar -xOf "$work/settings.tar" "${ETC#/}/onyviq.env" | grep '^APP_SECRET=.') || die "Im Backup fehlt der Geheimschlüssel. Es wurde nichts verändert."
  settings=$(mktemp "$ETC/.env.XXXXXX")
  while IFS= read -r line; do
    case $line in APP_SECRET=*) line=$secret ;; esac
    printf '%s\n' "$line"
  done <"$ETC/onyviq.env" >"$settings"
  chown root:"$APP_USER" "$settings" && chmod 640 "$settings" && mv "$settings" "$ETC/onyviq.env"
  ok "Geheimschlüssel aus dem Backup übernommen"
fi

info "Umschalten"
current=$(readlink -e "$APP_HOME/current")
run_migrations "$current" "$fresh"
systemctl stop onyviq
aside=onyviq_before_$(date -u +%Y%m%d_%H%M%S)
as_postgres psql -q -c "alter database $DB rename to $aside"
if ! as_postgres psql -q -c "alter database $fresh rename to $DB"; then
  as_postgres psql -q -c "alter database $aside rename to $DB"
  systemctl start onyviq
  die "Umbenennen fehlgeschlagen; der vorherige Stand läuft weiter."
fi
as_postgres psql -qd "$DB" -c "revoke all on database $DB from public" -c "grant connect on database $DB to $APP_USER"
mv "$DATA/media" "$DATA/media.$aside"
tar -C "$DATA" -xf "$work/media.tar"
# Both logs together: whoever was deleted after this backup must not come back.
[ ! -f "$work/erasures.log" ] || cat "$work/erasures.log" >>"$DATA/erasures.log"
if [ -f "$DATA/erasures.log" ]; then
  sort -u -o "$DATA/erasures.log" "$DATA/erasures.log"
  chown "$APP_USER:$APP_USER" "$DATA/erasures.log"
fi
chown -R "$APP_USER:$APP_USER" "$DATA/media"
chmod 750 "$DATA/media"
app_cli "$current" "$APP_USER" reapply-erasures
systemctl start onyviq
wait_ready "$(release_version "$current")" || die "Der Server antwortet nicht. Vorheriger Stand: Datenbank $aside"
ok "$(count "$DB")"
cat <<TXT

Wiederhergestellt. Der vorherige Stand liegt in der Datenbank '$aside' und in
$DATA/media.$aside. Beides nach der Prüfung löschen, siehe docs/DEPLOYMENT.md.
Der Geheimschlüssel in $ETC/onyviq.env muss zum Backup gehören. Auf einem neuen Server
übernimmt ihn die Option --new-server. Alle übrigen Einstellungen liegen in settings.tar im Backup.
TXT
