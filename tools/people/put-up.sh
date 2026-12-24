#!/bin/bash
# Builds the people's server for Linux and puts it on a machine of its own (docs/people.md).
#
#   tools/people/put-up.sh --build <folder>                                        only builds it there
#   tools/people/put-up.sh <ssh name> <name of the machine> <page> <shard files>   for example
#   tools/people/put-up.sh people people.example.org https://example.org out
#
# The machine needs Debian or Ubuntu, Caddy, and root over ssh. It gets the server, the zone files, the service
# and the Caddyfile. Run it again for each release, right before the page goes online: whoever has the old page
# open is told to load it again.
{
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
to=x86_64-unknown-linux-musl
build() {
  rustup target add $to >/dev/null
  # Without any library of the machine, and without a linker for Linux on this one.
  CARGO_TARGET_X86_64_UNKNOWN_LINUX_MUSL_LINKER=rust-lld cargo build --release --locked --target $to -p server --bin server
  mkdir -p "$1"
  cp "${CARGO_TARGET_DIR:-target}/$to/release/server" "$1/server"
  cp tools/people/people.service tools/people/Caddyfile "$1/"
}
if [ "${1:-}" = --build ]; then build "$2"; exit 0; fi
[ $# = 4 ] || { sed -n 2,10p "$0"; exit 2; }
machine=$1 name=$2 page=$3 data=$4
[ -e "$data/world.wsworld" ] || { echo "$data has no world.wsworld"; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
build "$work/in"
mkdir "$work/in/data"
for file in "$data"/world.wsworld "$data"/world.carries "$data"/world.water "$data"/*.wshard; do
  [ ! -e "$file" ] || cp "$file" "$work/in/data/"
done
echo "PEOPLE_PAGES=$page" | tee "$work/in/people.env"
echo "PEOPLE_NAME=$name" | tee "$work/in/caddy.env"
rsync -az --delete "$work/in/" "root@$machine:/opt/people-new/"
ssh "root@$machine" bash -s < tools/people/on-the-machine.sh
echo "The page for it is built with PEOPLE_SERVER=wss://$name/live web/build.sh"
exit 0
}
