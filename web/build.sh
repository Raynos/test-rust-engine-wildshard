#!/bin/bash
# Builds the engine into dist/, or into another folder: web/build.sh target-gpu/try
set -euo pipefail
cd "$(dirname "$0")/.."
dist="${1:-dist}"
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target-gpu}"
want=0.2.130

# One source tree, one build folder. Cargo tells what is new by the files' times and not by their folder, so
# two trees that share CARGO_TARGET_DIR can get each other's old parts, without an error.
mkdir -p "$CARGO_TARGET_DIR"
last=$(cat "$CARGO_TARGET_DIR/built-from" 2>/dev/null || true)
if [ -n "$last" ] && [ "$last" != "$PWD" ]; then
  echo "web/build.sh: WARNING: $CARGO_TARGET_DIR was last used for $last. Parts of this build may be from there. Give each source tree its own CARGO_TARGET_DIR." >&2
fi
echo "$PWD" > "$CARGO_TARGET_DIR/built-from"

have=$(wasm-bindgen --version 2>/dev/null | awk '{print $2}' || true)
if [ "$have" != "$want" ]; then
  echo "web/build.sh needs wasm-bindgen $want, and found '${have:-none}'." >&2
  exit 1
fi
command -v wasm-opt >/dev/null || { echo "web/build.sh needs wasm-opt (brew install binaryen)." >&2; exit 1; }

# Where an error can happen the compiler writes the file's name into the page, and for the parts from others that is a folder of
# whoever builds. The last that fits counts. Given this way it comes on top of the flags in .cargo/config.toml, as RUSTFLAGS would not.
cargo_home="${CARGO_HOME:-$HOME/.cargo}" rustup_home="${RUSTUP_HOME:-$HOME/.rustup}"
names="target.wasm32-unknown-unknown.rustflags=['--remap-path-prefix=$HOME=/home', '--remap-path-prefix=$PWD=/engine', '--remap-path-prefix=$rustup_home=/rustup', '--remap-path-prefix=$cargo_home=/cargo']"

cargo build --config "$names" --release --target wasm32-unknown-unknown -p client ${FEATURES:+--features "$FEATURES"}
out="$CARGO_TARGET_DIR/web"
rm -rf "$out"
mkdir -p "$out" "$dist"
wasm-bindgen --target web --no-typescript --out-dir "$out" --out-name client \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/client.wasm"
wasm-opt "${WASM_OPT:--O3}" --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
  --enable-reference-types --enable-multivalue \
  "$out/client_bg.wasm" -o "$dist/client_bg.wasm"
# The inhabitants of a page without a server, in a small file that comes after the player can fly.
cargo build --config "$names" --release --target wasm32-unknown-unknown -p life
wasm-bindgen --target no-modules --no-typescript --out-dir "$out" --out-name life \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/life.wasm"
wasm-opt "${WASM_OPT:--Oz}" --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
  --enable-reference-types --enable-multivalue \
  "$out/life_bg.wasm" -o "$dist/life_bg.wasm"
cat "$out/life.js" web/life/folk.js > "$dist/folk.js"
cp web/*.js web/*.css web/*.webp web/*.txt web/*.png web/*.webmanifest web/fresh.html "$out/client.js" "$dist/"
python3 web/one-worker.py "$out/client.js" web/worker.js "$dist/worker.js"
# A zone from another repository: MORE_ZONES="/path/to/mill /path/to/pier".
# A zone that goes out in an older state for one release has the pictures of that state: tools/world/src/old.ts. Most often there is none.
node --no-warnings tools/world/src/old.ts lay "$out/old-zones"
web/zones.sh "$dist" zones/*/ "$out/old-zones"/*/ ${MORE_ZONES:-}
# The page names its build: its own commit, and the engine's, with a + if the code isn't quite that commit's.
# `publish.sh` puts in the page's commit once more, and never touches the engine's. A copy without git gets
# the commit in COMMIT.
commit=${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo unknown)} changed=
[ -n "${COMMIT:-}" ] || git diff --quiet HEAD -- crates Cargo.toml Cargo.lock 2>/dev/null || changed=+
sed "s/@build@/$commit, $(date '+%Y-%m-%d %H:%M')/; s/@engine@/$commit$changed/" web/index.html > "$dist/index.html"
[ -z "${PEOPLE_SERVER:-}" ] || echo "This page connects everybody who opens it to $PEOPLE_SERVER"
echo "$dist/client_bg.wasm is $(($(wc -c < "$dist/client_bg.wasm") / 1024)) KB"
if grep -rqaF -e "$HOME/" -e "$PWD/" "$dist"; then
  echo "web/build.sh: a folder of this computer stands in the page:" >&2
  grep -rlaF -e "$HOME/" -e "$PWD/" "$dist" >&2
  exit 1
fi
