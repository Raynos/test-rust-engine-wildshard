#!/bin/bash
# packs.sh comp|phones FOLDER: Sky Reach's pack for computers or for phones, from this commit alone, up to the cook (nothing is cooked here).
# FOLDER needs 3 GB and keeps the steps between. PIECES is where zones/roads/strip, round and cliff were built to (out/ if not said), from this same commit:
#   WSHARD_SHADERS=off node packages/sdk/src/cli.ts build zones/roads/strip --no-cook --out out/road-strip.wspack      (round and cliff alike)
# zones/roads last changed in 175e15ae8be9e1680adfdfc6ec04300c7f67bac6. The packs of December 2026 were made with the three sums in ROADS; others only get a warning.
# 1. build: the zone as a pack                         4. leaveout.py: without the drawn lip of Southgate
# 2. world.ts ring: road, bank and cliff round it      5. lean.ts: phones only, coarser from afar; then cells.ts: small things in cells, for computers only their ends
# 3. placed.ts: metres across a face from its place    6. floors.ts: a plain slab where the planks of a floor end, and no end for what is large; for computers that ends late
# The build writes fingerprint.json anew: look at what changed in it, then commit it or put it back.
set -o pipefail; k=$1; W=$2; case $k in comp|phones) ;; *) echo "packs.sh comp|phones FOLDER"; exit 2;; esac
[ -n "$W" ] && mkdir -p "$W" && W=$(cd "$W" && pwd) || exit 2
cd "$(dirname "$0")/../../.." || exit 1; T=zones/sky-reach/tools; N="node --no-warnings --max-old-space-size=20000"; P=${PIECES:-out}
step() { local n=$1; shift; "$@" > "$W/$k-$n.log" 2>&1 || { echo "RED: $n"; tail -5 "$W/$k-$n.log"; exit 1; }; echo "$n $(date +%T)"; }
git log -1 --format='commit %H'; git diff --quiet || echo "NOT THIS COMMIT ALONE: something here is changed and not committed"
ROADS="9beacdb9972f7cef014a6ffa5c16427c3098f5ce003ac21cd5e99b15199c566d  road-strip.wspack
d745e05951a9f3e0519040977686d59e3cf5a95048bf474486fd3d3fb45e27d9  road-round.wspack
b85573524c04b8a0932ddf740e57b7ed4a92f03e307b5020905722fbd8bc86d2  road-cliff.wspack"
is=$(cd "$P" && shasum -a 256 road-strip.wspack road-round.wspack road-cliff.wspack) || exit 1
echo "$is"; [ "$is" = "$ROADS" ] || echo "OTHER ROADS than in December 2026: the pack gets another sum"
step build env WSHARD_SHADERS=off $N packages/sdk/src/cli.ts build zones/sky-reach --no-cook --accept --out "$W/$k-zone.wspack"
step ring $N tools/world/world.ts ring "$W/$k-zone.wspack" "$W/$k-ring.wspack" --hollow 13 --pieces "$P"
step placed $N $T/placed.ts "$W/$k-ring.wspack" "$W/$k-placed.wspack"
step leaveout python3 -I $T/leaveout.py "$W/$k-placed.wspack" "$W/$k-whole.wspack" "southgate's lip"
if [ $k = phones ]; then
  step lean $N $T/lean.ts "$W/$k-whole.wspack" "$W/$k-lean.wspack" 350 0 .06 "leaves up close"
  step cells $N $T/cells.ts "$W/$k-lean.wspack" "$W/$k-cells.wspack" 40
else
  step cells $N $T/cells.ts "$W/$k-whole.wspack" "$W/$k-cells.wspack" 0
fi
step floors $N $T/floors.ts "$W/$k-cells.wspack" "$W/$k.wspack" "$W/$k-slabs.json" $([ $k = comp ] && echo 1000)
shasum -a 256 "$W/$k-cells.wspack" "$W/$k.wspack"
