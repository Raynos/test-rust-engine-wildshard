#!/bin/bash
# ways.sh OLD NEW START [DIR]: is every way on foot of the old .wshard still open in the new one?
# START is x,z of a place to stand. DIR keeps the lists (default: a new folder under $TMPDIR).
# Compares both files column by column, floods the changed columns and 4 m round them with the real walker in both,
# and walks again whatever the new one lacks. Ends with 1 if there is something to look at, with 2 if a trap is new or grew.
# Files whose solid shapes are the same byte for byte are only said to be so.
# WAYS_KNOWN=FILE: a look.txt of an earlier run that somebody has been through; only what isn't on it counts.
# Threads: WAYS_THREADS (6). Needs the toolchain of rust-toolchain.toml on the PATH.
# Signal Dunes, 39 % of the ground changed, takes 36 minutes of processor time in all.
set -euo pipefail
[ $# -ge 3 ] || { sed -n 2,9p "$0"; exit 2; }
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
if "$tool" same "$old" "$new" "$start"; then echo "SAME: no walk needed"; exit 0; fi
"$tool" diff "$old" "$new" "$dir/mask" "$start" | tee "$dir/diff.txt"
if grep -q "^0 columns count" "$dir/diff.txt"; then echo "SAME WAYS: no column differs by more than the least that counts"; exit 0; fi
BOXES=$dir/mask "$tool" flood "$old" "$dir/old.bin" "$start"
BOXES=$dir/mask "$tool" flood "$new" "$dir/new.bin" "$start"
BOXES=$dir/mask "$tool" compare "$new" "$dir/old.bin" "$dir/new.bin" "$start" > "$dir/compare.txt"
grep -A40 "pieces with a rim" "$dir/compare.txt" | grep -E "pieces with a rim|rim places|places gone" || true
exec python3 -I "$here/judge.py" "$tool" "$old" "$new" "$start" "$dir"
