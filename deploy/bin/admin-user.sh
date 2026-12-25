#!/usr/bin/env bash
# Adds an administrator who signs in with an SSH key. Existing accounts and keys stay untouched.
#   admin-user.sh <name> <public-key-file>
#   admin-user.sh --keys-only      switches password sign-in off, once a key has been tested
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
drop=/etc/ssh/sshd_config.d/10-onyviq.conf
if [ "${1:-}" = --keys-only ]; then
  found=no
  for home in /root /home/*; do
    if [ -s "$home/.ssh/authorized_keys" ]; then
      found=yes
      ok "Schlüssel vorhanden: $(basename "$home")"
    fi
  done
  [ "$found" = yes ] || die "Kein Konto hat einen SSH-Schlüssel. Passwörter bleiben erlaubt, damit niemand ausgesperrt wird."
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' >"$drop"
  if ! sshd -t; then
    rm -f "$drop"
    die "Die SSH-Einstellungen wären ungültig; nichts geändert."
  fi
  systemctl reload ssh
  ok "Anmeldung nur noch mit Schlüssel. Diese Sitzung offen lassen und in einem zweiten Fenster testen."
  echo "  Rückgängig: sudo rm $drop && sudo systemctl reload ssh"
  exit 0
fi
name=${1:?Name fehlt} keyfile=${2:?Datei mit öffentlichem Schlüssel fehlt}
[[ $name =~ ^[a-z][a-z0-9-]{1,30}$ ]] || die "Ungültiger Name."
if grep -q 'PRIVATE KEY' "$keyfile"; then die "Das ist ein privater Schlüssel. Bitte die .pub-Datei verwenden."; fi
ssh-keygen -l -f "$keyfile" >/dev/null || die "Das ist kein öffentlicher SSH-Schlüssel."
id "$name" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$name"
home=$(getent passwd "$name" | cut -d: -f6)
install -d -m 700 -o "$name" -g "$name" "$home/.ssh"
touch "$home/.ssh/authorized_keys"
grep -qxFf "$keyfile" "$home/.ssh/authorized_keys" || cat "$keyfile" >>"$home/.ssh/authorized_keys"
chown "$name:$name" "$home/.ssh/authorized_keys"
chmod 600 "$home/.ssh/authorized_keys"
rule=/etc/sudoers.d/90-$name
echo "$name ALL=(ALL) NOPASSWD: ALL" >"$rule.new"
visudo -cqf "$rule.new" || { rm -f "$rule.new"; die "sudo-Regel ungültig."; }
chmod 440 "$rule.new" && mv "$rule.new" "$rule"
ok "'$name' kann sich mit dem Schlüssel anmelden. Der Zugang des Eigentümers ist unverändert."
