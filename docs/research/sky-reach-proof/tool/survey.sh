cd /private/tmp/claude-501/s/418837297372/scratchpad/tool; V=$1; shift; SUF=""; [ "$V" = high ] && SUF=-high
for z in "$@"; do bash start.sh $z $V; node ev.mjs -e "window.__SUF='$SUF';return 1" >/dev/null; node ev.mjs label.js; timeout 420 node ev.mjs survey.js || echo TIMEOUT $z; node ev.mjs --shot ../out/air-$z$SUF.png; done; bash close.sh
