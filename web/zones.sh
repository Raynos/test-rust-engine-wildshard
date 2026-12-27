#!/bin/bash
# zones.sh <zones> <page>: puts into a page what each zone has for it in its own folder. Its pictures, `menu/`, get the names that
# the page asks for: on a zone's card, wide behind the menu, and from above for the map. Whom it thanks, `credits.txt`, goes
# into the page's credits, before the line. `crates/app/build.rs` does the same for the Mac app.
set -euo pipefail
mkdir -p "$2/menu"
for picture in "$1"/*/menu/*.webp; do
  zone=$(basename "$(dirname "$(dirname "$picture")")")
  case $(basename "$picture" .webp) in
    card) cp "$picture" "$2/menu/$zone.webp" ;;
    wide) cp "$picture" "$2/menu/$zone-wide.webp" ;;
    above) cp "$picture" "$2/menu/above-$zone.webp" ;;
  esac
done
all=$(cat "$2/credits.txt" && echo .)
{
  echo "CREDITS"
  echo
  for thanks in "$1"/*/credits.txt; do
    [ ! -e "$thanks" ] || { cat "$thanks"; echo; }
  done
  printf %s "${all%.}" | tail -n +3
} > "$2/credits.txt"
