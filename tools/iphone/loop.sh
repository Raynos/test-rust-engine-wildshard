#!/bin/bash
# Build, and try the build on the real iPhone: tools/iphone/loop.sh [options of run.ts]
# Needs tools/iphone/serve.ts running in another terminal, and PHONE_QUEUE (see README.md here).
set -euo pipefail
cd "$(dirname "$0")/../.."
begun=$SECONDS
web/build.sh
echo "built in $((SECONDS - begun)) s"
node tools/iphone/run.ts "$@"
echo "all of it took $((SECONDS - begun)) s"
