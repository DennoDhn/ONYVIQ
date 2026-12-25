#!/usr/bin/env bash
# Optional: 2 GB swap as a safety margin for servers with 1 GB RAM.
# shellcheck source=lib.sh
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"
need_root
if swapon --show --noheadings | grep -q .; then ok "Swap ist schon aktiv"; exit 0; fi
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
fi
swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
# Used only under pressure: the database and the chat should stay in memory.
echo 'vm.swappiness=10' >/etc/sysctl.d/60-onyviq.conf
sysctl -q -p /etc/sysctl.d/60-onyviq.conf
ok "2 GB Swap aktiv"
