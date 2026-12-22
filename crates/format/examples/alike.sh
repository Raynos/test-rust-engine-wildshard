#!/bin/bash
# alike.sh <zone.wshard>...: opens every group, near part and solid page of these zones here and in
# WebAssembly, as the page is built, and compares what comes out. Run it whenever the coder changes.
set -euo pipefail
[ $# -gt 0 ] || { echo "which zones?" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
target=${CARGO_TARGET_DIR:-$root/target}
lists=$(mktemp -d)
trap 'rm -rf "$lists"' EXIT
cargo build --release --manifest-path "$root/Cargo.toml" -p cook --example tables
cargo build --release --manifest-path "$root/Cargo.toml" -p format --example alike
RUSTFLAGS="-Ctarget-feature=+simd128" cargo build --release --manifest-path "$root/Cargo.toml" -p format \
  --example alike --target wasm32-unknown-unknown
for zone in "$@"; do
  "$target/release/examples/tables" "$zone" --ours --packs "$lists/$(basename "$zone" .wshard)" | tail -1
done
node "$here/alike.mjs" "$target/wasm32-unknown-unknown/release/examples/alike.wasm" "$lists"/*
"$target/release/examples/alike" $(ls -d "$lists"/* | grep -v '\.hashes$')
