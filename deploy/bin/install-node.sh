#!/usr/bin/env bash
# Installs exactly the Node.js version named in versions.env, checked against its checksum.
here=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=lib.sh
. "$here/bin/lib.sh"
need_root
# shellcheck source=../versions.env
. "$here/versions.env"
version=${1:-$NODE_VERSION} arch=${2:-x64}
sum=NODE_SHA256_$arch
name=node-v$version-linux-$arch
tmp=$(mktemp -d /tmp/onyviq-node.XXXXXX)
trap 'rm -rf "${tmp:?}"' EXIT
curl -fsSL --retry 3 -o "$tmp/node.tar.xz" "https://nodejs.org/dist/v$version/$name.tar.xz"
echo "${!sum}  $tmp/node.tar.xz" | sha256sum -c --quiet || die "Prüfsumme von Node.js stimmt nicht."
install -d -m 755 "$APP_HOME/$name"
tar -xJf "$tmp/node.tar.xz" -C "$APP_HOME" --no-same-owner --overwrite "$name/bin/node" "$name/LICENSE"
chmod -R a+rX "$APP_HOME/$name"
ln -sfn "$name" "$APP_HOME/node.new" && mv -T "$APP_HOME/node.new" "$APP_HOME/node"
