#!/bin/bash
# Builds the engine into dist/, or into another folder: web/build.sh target-gpu/try
set -euo pipefail
cd "$(dirname "$0")/.."
dist="${1:-dist}"
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target-gpu}"
want=0.2.130

have=$(wasm-bindgen --version 2>/dev/null | awk '{print $2}' || true)
if [ "$have" != "$want" ]; then
  echo "web/build.sh needs wasm-bindgen $want, and found '${have:-none}'." >&2
  exit 1
fi
command -v wasm-opt >/dev/null || { echo "web/build.sh needs wasm-opt (brew install binaryen)." >&2; exit 1; }

cargo build --release --target wasm32-unknown-unknown -p client
out="$CARGO_TARGET_DIR/web"
rm -rf "$out"
mkdir -p "$out" "$dist"
wasm-bindgen --target web --no-typescript --out-dir "$out" --out-name client \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/client.wasm"
wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
  --enable-reference-types --enable-multivalue \
  "$out/client_bg.wasm" -o "$dist/client_bg.wasm"
cp "$out/client.js" web/loading.js web/loading.webp web/menu.js web/menu.css web/benchmark.js web/phone.js web/touch.js "$dist/"
python3 web/one-worker.py "$out/client.js" web/worker.js "$dist/worker.js"
mkdir -p "$dist/menu"
cp web/menu/*.webp "$dist/menu/"
# The loading screen names the build. A copy without git gets the commit in COMMIT.
build="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo unknown)}, $(date '+%Y-%m-%d %H:%M')"
sed "s/@build@/$build/" web/index.html > "$dist/index.html"
echo "$dist/client_bg.wasm is $(($(wc -c < "$dist/client_bg.wasm") / 1024)) KB"
