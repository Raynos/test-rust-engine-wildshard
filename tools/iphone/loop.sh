#!/bin/bash
# Build, and try the build on the real iPhone: tools/iphone/loop.sh [options of run.ts]
# Needs tools/iphone/serve.ts running in another terminal, and PHONE_QUEUE (see README.md here).
#
# The build is a quick one in a folder of its own: the same shaders and the same work for the card, but Rust code that
# is less well optimized. So believe its memory and the card's times, and take WELL=1 for the times of our own threads.
set -euo pipefail
cd "$(dirname "$0")/../.."
begun=$SECONDS
if [ -z "${WELL:-}" ]; then
  export CARGO_TARGET_DIR="$PWD/target-gpu/quick" CARGO_INCREMENTAL=1 WASM_OPT=-O0
  export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=64
fi
web/build.sh
echo "built in $((SECONDS - begun)) s"
node tools/iphone/run.ts "$@"
echo "all of it took $((SECONDS - begun)) s"
