# shellcheck shell=bash
# Shared by the acceptance tests: one test domain, requests through nginx, plain checks.
set -Eeuo pipefail
[ "${ONYVIQ_THROWAWAY_MACHINE:-}" = yes ] || { echo "Nur für Wegwerf-Maschinen: ONYVIQ_THROWAWAY_MACHINE=yes setzen." >&2; exit 1; }
trap 'echo "✗ Zeile $LINENO: $BASH_COMMAND" >&2; journalctl -u onyviq -u nginx -n 40 --no-pager >&2; ss -ltnp >&2 || true' ERR
D=onyviq.test
O=https://$D
W=$(mktemp -d /tmp/onyviq-acceptance.XXXXXX)
grep -q " $D$" /etc/hosts || echo "127.0.0.1 $D" >>/etc/hosts
step() { printf '\n\033[1;36m══ %s\033[0m\n' "$*"; }
pass() { printf '  \033[32mPASS\033[0m %s\n' "$*"; }
equal() { [ "$2" = "$3" ] || { echo "  FAIL $1: erwartet '$3', war '$2'" >&2; return 1; }; pass "$1"; }
req() { curl -ksS -m 20 -b "$W/$1.jar" -c "$W/$1.jar" -H "Origin: $O" -H 'Content-Type: application/json' -X "$2" "$O/api$3" ${4:+--data-raw "$4"}; }
post() { req "$1" POST /messages "{\"channelId\":\"global\",\"clientId\":\"acc-$(openssl rand -hex 8)\",\"text\":\"$2\"}" | jq -r .id; }
texts() { req "$1" GET /channels/global/messages | jq -r '[.items[].text] | join("|")'; }
version() { curl -fsS http://127.0.0.1:3000/readyz | jq -r .version; }
register() {
  local code
  code=$(onyviq invite --uses 1 --label Abnahme)
  req "$1" POST /register "{\"nick\":\"$2\",\"birthDate\":\"1990-01-01\",\"email\":\"$1@example.org\",\"password\":\"kupfer-regen-tasse\",\"adultConfirmed\":true,\"termsAccepted\":true,\"invite\":\"$code\",\"interests\":[]}" >/dev/null
  req "$1" GET /bootstrap | jq -r .profile.id
}
# Unpacks a release and prints its version.
unpack() {
  local dir=$W/$1
  mkdir "$dir" && tar -xzf "$2" -C "$dir" --strip-components=1
  sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$dir/server/package.json"
}
