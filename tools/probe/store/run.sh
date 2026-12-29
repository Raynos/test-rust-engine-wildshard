#!/bin/bash
# run.sh <result file> <profile folder> [page]: headless Chrome with a profile of its own, muted, without
# the graphics card. The profile grows to about 3 GB and stays; delete it afterwards.
D=$(cd "$(dirname "$0")" && pwd); P="$2"; mkdir -p "$P"; PORT=${PORT:-8391}
[ "$D/evict" -nt "$D/evict.c" ] || cc -O2 -o "$D/evict" "$D/evict.c"
[ "$D/coldread" -nt "$D/coldread.c" ] || cc -O2 -o "$D/coldread" "$D/coldread.c"
node "$D/serve.mjs" "$P" "$PORT" "$1" & S=$!
sleep 0.7
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --mute-audio --use-mock-keychain --no-first-run --no-default-browser-check "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost" --user-data-dir="$P" "http://127.0.0.1:$PORT/$3" >/dev/null 2>&1 & C=$!
wait $S; F=$(find "$P" -size +1000M | head -1); [ -n "$F" ] && "$D/coldread" "$F"
kill $C; wait $C 2>/dev/null; echo finished
