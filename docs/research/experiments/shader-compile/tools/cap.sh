W=/private/tmp/claude-501/s/418837297372/scratchpad/custom-shaders; cd $W
stop() { pkill -f "$W/tools/open.mjs"; [ -f $W/out/pid ] && kill -9 -$(cat $W/out/pid) 2>/dev/null; rm -f $W/out/pid; }
for z in "$@"; do stop; sleep 1; rm -f out/open.log
 nohup node $W/tools/open.mjs $z phone > out/open.log 2>&1 < /dev/null &
 for i in $(seq 300); do grep -qE '^OPEN|Error' out/open.log && break; sleep 0.5; done; head -c 400 out/open.log
 node tools/ev.mjs ../tool/label.js; node tools/ev.mjs tools/dump-full.js | head -c 900; echo; done; stop
