#!/bin/bash
# Does the Mac app still compile, for both chips? It is a workspace of its own, so no test and no hint of the main one sees when a
# change breaks it. Nothing is linked and nothing starts.
#
#   tools/app/builds.sh
#
# Run it before a page is built to go online: a mend afterwards makes another page, and 50 went online without its app for that.
# `tools/pages/publish.sh` runs it too. The compiled parts go to CARGO_TARGET_DIR, or to target-app beside this copy of the engine.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
if [ -d /opt/homebrew/opt/rustup/bin ]; then PATH=/opt/homebrew/opt/rustup/bin:$PATH; fi
export MACOSX_DEPLOYMENT_TARGET=14.0 CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$root/target-app}
# rustup picks the compiler by the folder one stands in, and only this one's has both chips.
cd "$root"
cargo check -q --release --locked --manifest-path "$root/crates/app/Cargo.toml" --target aarch64-apple-darwin --target x86_64-apple-darwin
echo "The Mac app compiles for both chips."
