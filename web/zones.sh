#!/bin/bash
# zones.sh <page> <zone folder> ...: puts into a page what each zone has for it in its own folder. Its pictures, `menu/`, get the names that
# the page asks for: on a zone's card, wide behind the menu, and from above for the map. Whom it thanks, `credits.txt`, goes
# into the page's credits, before the line. `crates/app/build.rs` does the same for the Mac app.
# A zone whose folder has a not-in-the-world.txt stands in no cell, and nothing of it goes into the page.
set -euo pipefail
page=$1; shift
mkdir -p "$page/menu"
in=(); for own in "$@"; do [ -e "$own/not-in-the-world.txt" ] || in+=("$own"); done
set -- ${in[@]+"${in[@]}"}
for own in "$@"; do for picture in "$own"/menu/*.webp; do
  [ -e "$picture" ] || continue
  zone=$(basename "$(dirname "$(dirname "$picture")")")
  case $(basename "$picture" .webp) in
    card) cp "$picture" "$page/menu/$zone.webp" ;;
    wide) cp "$picture" "$page/menu/$zone-wide.webp" ;;
    above) cp "$picture" "$page/menu/above-$zone.webp" ;;
  esac
done; done
all=$(cat "$page/credits.txt" && echo .)
{
  echo "CREDITS"
  echo
  for own in "$@"; do
    thanks=$own/credits.txt
    [ ! -e "$thanks" ] || { cat "$thanks"; echo; }
  done
  printf %s "${all%.}" | tail -n +3
} > "$page/credits.txt"
