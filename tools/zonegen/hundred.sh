#!/bin/bash
# Makes a world of N truly different zones and replays flights over it, in stages, on a machine without a graphics card.
#   tools/zonegen/hundred.sh zones 1 32      makes, cooks, renews and tables the zones 1 to 32, as many at once as there are cores
#   tools/zonegen/hundred.sh fly 32          every replay for the first 32 zones
#   tools/zonegen/hundred.sh sums            what the zones weigh, and whether two of them share anything
#   tools/zonegen/hundred.sh told            prints what no call has printed yet
# Whatever is finished is left alone, so after a stop the same call goes on where it was.
# Needs: target/release/cook, target/release/tables, tools/visit/target/release/visit, and out/road-*.wspack.
cd "$(dirname "$0")/../.." || exit 1
O=out/honest; T=$O/told; CORES=${CORES:-$(getconf _NPROCESSORS_ONLN)}; export O T COOK_THREADS=1; mkdir -p $O/new $T/said
zone() {
  n=$(printf 'gen-%05d' "$1"); [ -s $O/new/$n.tables ] && exit 0
  node tools/zonegen/honest.ts make --seeds "$1" --out $O --cook target/release/cook > $T/zone-$n.txt 2>&1 || { echo "$n failed" >> $T/zone-$n.txt; exit 0; }
  # The replay reads the form that goes online. It is made from the pack, as for our own zones.
  target/release/cook renew $O/zones/$n.wshard $O/new/$n.part $O/zones/$n.wspack > $O/new/$n.txt 2>&1 && mv $O/new/$n.part $O/new/$n.wshard && target/release/tables $O/new/$n.wshard >> $O/new/$n.txt 2>&1 || { rm -f $O/new/$n.wshard $O/new/$n.part; { echo "$n failed after its cook"; tail -5 $O/new/$n.txt; } >> $T/zone-$n.txt; exit 0; }
  echo "$n $(wc -c < $O/new/$n.wshard) bytes, tables $(wc -c < $O/new/$n.tables)" >> $T/zone-$n.txt
}
fly() {
  read -r k by mbit how <<< "$1"; f=$T/fly-$k-$by-$mbit${how:+-design}.txt; [ -s "$f" ] && exit 0
  { echo "== $k zones, $by, $mbit Mbit/s ${how:-as it is}"; tools/visit/target/release/visit $O/first-$k --kinds "$k" --by "$by" --minutes 30 --mbit "$mbit" $how 2>&1; echo "ended with $?"; } > "$f.part"; mv "$f.part" "$f"
}
export -f zone fly
case $1 in
  zones) seq "$2" "$3" | xargs -P "$CORES" -I{} /bin/bash -c 'zone {}'; echo "$(ls $O/new/*.tables 2>/dev/null | wc -l) zones are there"; grep -l failed $T/zone-*.txt ;;
  fly) k=$2; mkdir -p $O/first-$k; ls $O/new/*.tables | head -"$k" | while read -r t; do for e in wshard tables; do ln -sf "../new/$(basename "${t%.tables}").$e" $O/first-$k/; done; done
    ways="board 50"; [ "$k" -ge 90 ] && ways="board 50;low 50;flight 50;high 50;mixed 50;board 30;board 22;flight 22"
    tr ';' '\n' <<< "$ways" | while read -r w; do echo "$k $w"; echo "$k $w --design"; done | xargs -P "$CORES" -I{} /bin/bash -c 'fly "{}"' ;;
  sums) node tools/zonegen/honest.ts sum --out $O > $T/sum.txt 2>&1; node tools/zonegen/check.ts $O/zones 2>&1 | tail -30 > $T/check.txt ;;
  told) for f in $T/*.txt; do s=$T/said/$(basename "$f"); cmp -s "$f" "$s" || { cat "$f"; cp "$f" "$s"; }; done ;;
  *) sed -n 2,9p "$0"; exit 1 ;;
esac
