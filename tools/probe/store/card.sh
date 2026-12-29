#!/bin/bash
# card.sh <result file> <profile folder>: the same with the graphics card. Waits for its turn at the card first.
D=$(cd "$(dirname "$0")" && pwd)
[ "$3" = now ] || exec node "$D/turn.ts" "$D/card.sh" "$1" "$2" now
P="$2"; mkdir -p "$P"; PORT=${PORT:-8393}
[ "$D/evict" -nt "$D/evict.c" ] || cc -O2 -o "$D/evict" "$D/evict.c"
node "$D/serve.mjs" "$P" "$PORT" "$1" & S=$!
sleep 0.7
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio --use-mock-keychain --no-first-run --no-default-browser-check "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost" --user-data-dir="$P" "http://127.0.0.1:$PORT/card.html" >/dev/null 2>&1 & C=$!
( sleep 60; kill $S 2>/dev/null ) & T=$!
wait $S; kill $C $T 2>/dev/null; wait $C 2>/dev/null; echo finished
