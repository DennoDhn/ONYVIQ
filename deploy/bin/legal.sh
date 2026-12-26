#!/usr/bin/env bash
# Legal texts of the operator: copies the drafts to be completed, or checks completed ones and puts them online.
# Refuses anything with open blanks. It cannot judge whether a text is right: that is up to a professional.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
cur=$(readlink -e "$APP_HOME/current") || die "Es ist noch keine Version eingespielt."
dir=${1:-}
if [ -z "$dir" ]; then
  dir=/root/onyviq-rechtstexte
  [ ! -e "$dir" ] || die "$dir gibt es schon. Nach dem Ausfüllen: sudo onyviq legal $dir"
  install -d -m 700 "$dir"
  install -m 600 "$cur"/legal/*.md "$dir/"
  info "Entwürfe liegen in $dir."
  info "Ausfüllen und prüfen lassen, Entwurfshinweis und „Offene Fragen“ entfernen, dann: sudo onyviq legal $dir"
  exit 0
fi
[ -d "$dir" ] || die "Den Ordner $dir gibt es nicht."
# Root only reads the files and writes the pages. No configuration or key is needed for that.
"$NODE" "$cur/server/cli.mjs" legal "$dir" "$ETC/legal" || die "Bitte die genannten Stellen ergänzen."
DOMAIN=''
# shellcheck disable=SC1091
. "$ETC/setup.env"
ok "Veröffentlicht unter https://$DOMAIN/legal/"
cat <<TXT

In $ETC/onyviq.env eintragen, danach: sudo systemctl restart onyviq
  IMPRINT_URL=https://$DOMAIN/legal/impressum.html
  PRIVACY_URL=https://$DOMAIN/legal/datenschutz.html
  TERMS_URL=https://$DOMAIN/legal/nutzungsbedingungen.html
Erst nach dokumentierter rechtlicher Freigabe zusätzlich:
  PREREGISTRATION_APPROVED=true
TXT
