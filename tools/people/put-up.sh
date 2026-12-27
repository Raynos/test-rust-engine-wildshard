#!/bin/bash
# Builds the people's server for Linux and puts its files into a folder on another machine (docs/people.md).
#
#   tools/people/put-up.sh --build <folder>                                       builds it there, on this computer
#   tools/people/put-up.sh --send <folder> <ssh name> <their folder> <shard files>   for example
#   tools/people/put-up.sh --send out/people people /srv/people/releases out
#
# It makes one new folder in theirs, <their folder>/<commit>, with the server and the zone files that it reads, and
# that is all: `into-a-folder.sh` runs there, without root. It starts nothing, stops nothing, sets nothing up and
# takes nothing away, so a machine may do other work beside it. What it hasn't made itself it doesn't touch, and it
# stops if something like that is in their folder. Who starts the server, and what stands in front of it, is the
# machine's own affair.
{
set -euo pipefail
cd "$(dirname "$0")/../.."
usage() { sed -n 2,6p "$0"; exit 2; }
stop() { echo "Nothing was sent: $1"; exit 1; }
if [ "${1:-}" = --build ] && [ $# = 2 ]; then
  [ -z "$(git status --porcelain -- crates Cargo.toml Cargo.lock)" ] || { echo "Not built: commit the changes first, the folder there is named by the commit."; exit 1; }
  to=x86_64-unknown-linux-musl
  export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
  rustup target add $to >/dev/null
  # Without any library of the machine, and without a linker for Linux on this one.
  CARGO_TARGET_X86_64_UNKNOWN_LINUX_MUSL_LINKER=rust-lld cargo build --release --locked --target $to -p server --bin server
  mkdir -p "$2"
  cp "${CARGO_TARGET_DIR:-target}/$to/release/server" "$2/server"
  git rev-parse HEAD > "$2/commit"
  exit 0
fi
[ "${1:-}" = --send ] && [ $# = 5 ] || usage
built=$2 machine=$3 folder=$4 data=$5
[[ "$machine" =~ ^[A-Za-z0-9_][A-Za-z0-9_.@-]*$ ]] || stop "\"$machine\" is no ssh name."
[[ "$machine" != root@* ]] || stop "it needs no root, and doesn't want it."
[[ "$folder" =~ ^(/[A-Za-z0-9_-][A-Za-z0-9_.-]*){2,}$ ]] || stop "\"$folder\" has to be a whole path at least two folders deep, without a slash at its end."
[ -x "$built/server" ] && [ -f "$built/commit" ] || stop "$built has no server. Build it with --build $built."
commit=$(cat "$built/commit")
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || stop "$built/commit has no commit in it."
# Without one of the first there are no crates that everybody shares, or they lie beside their lifts and in no water. Without
# the last it lets in pages with another list of heroes, and they see each other as somebody else.
files=(world.wsworld world.winds world.carries world.water world.traits)
for file in "${files[@]}"; do [ -s "$data/$file" ] || stop "$data has no $file."; done
# Of the zones it reads only those in which something lies loose.
for zone in $(awk '$1 == "zone" { z = $2 } $1 == "loose" { print z }' "$data/world.winds" | sort -u); do
  [ -s "$data/$zone.wshard" ] || stop "$data has no $zone.wshard, and things lie loose in that zone."
  files+=("$zone.wshard")
done
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/in/data"
cp "$built/server" "$work/in/"
for file in "${files[@]}"; do cp "$data/$file" "$work/in/data/"; done
chmod -R u=rwX,go=rX "$work/in"
chmod 755 "$work/in/server"
(cd "$work/in" && shasum -a 256 server data/* > sums)
there=$(cat tools/people/into-a-folder.sh)
# It goes over as one word in single quotes, whatever shell they have there.
[[ "$there" != *\'* ]] || stop "into-a-folder.sh may have no single quotes."
kb=$(du -sk "$work/in" | cut -f1)
COPYFILE_DISABLE=1 tar -C "$work/in" -cf - server data sums |
  ssh "$machine" "bash -c '$there' into-a-folder '$folder' '$commit' '$kb'"
exit 0
}
