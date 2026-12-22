S=/private/tmp/claude-501/s/418837297372/scratchpad; bash $S/tool/close.sh; sleep 1; rm -f $S/out/open.log
nohup node $S/tool/open.mjs "$@" > $S/out/open.log 2>&1 < /dev/null & disown
for i in $(seq 200); do grep -qE '^OPEN|Error' $S/out/open.log && break; sleep 0.5; done; cat $S/out/open.log | head -20
