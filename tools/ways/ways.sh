#!/bin/bash
# ways.sh OLD NEW START [DIR]: is every way on foot of the old .wshard still open in the new one?
# START is x,z of a place to stand. DIR keeps the lists (default: a new folder under $TMPDIR).
# Compares both files column by column, floods the changed columns and 4 m round them with the real walker in both,
# and walks again whatever the new one lacks. Ends with 1 if there is something to look at.
# Threads: WAYS_THREADS (6). Needs the toolchain of rust-toolchain.toml on the PATH.
set -euo pipefail
[ $# -ge 3 ] || { sed -n 2,6p "$0"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
old=$1 new=$2 start=$3
dir=${4:-$(mktemp -d "${TMPDIR:-/tmp}/ways.XXXXXX")}
mkdir -p "$dir"
export WAYS_THREADS=${WAYS_THREADS:-6}
(cd "$root" && cargo build --release -q -p physics --example passages)
tool=${CARGO_TARGET_DIR:-$root/target}/release/examples/passages
echo "lists in $dir"
shasum -a 256 "$old" "$new"
unset BOXES JUMP
"$tool" diff "$old" "$new" "$dir/mask" "$start"
BOXES=$dir/mask "$tool" flood "$old" "$dir/old.bin" "$start"
BOXES=$dir/mask "$tool" flood "$new" "$dir/new.bin" "$start"
BOXES=$dir/mask "$tool" compare "$new" "$dir/old.bin" "$dir/new.bin" "$start" > "$dir/compare.txt"
grep -A40 "pieces with a rim" "$dir/compare.txt" | grep -E "pieces with a rim|rim places|places gone" || true
exec python3 -I "$here/judge.py" "$tool" "$old" "$new" "$start" "$dir"
