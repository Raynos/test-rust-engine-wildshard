#!/bin/bash
# Serves dist/ and prints the address. Options go to the server: web/run.sh --mbps 50
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target-gpu}"
[ -f dist/index.html ] || web/build.sh
exec cargo run --release --quiet -p server -- "$@"
