cd /private/tmp/claude-501/s/418837297372/scratchpad/tool
for z in "$@"; do bash start.sh $z; node ev.mjs label.js; node ev.mjs tree.js > ../out/tree-$z.txt; node ev.mjs -e 'return {ren:X.renderers.length,sc:X.scenes.length,last:X.last,err:X.errors.slice(0,5),fr:__media.frame}'; node ev.mjs --shot ../out/$z.png; done
bash close.sh
