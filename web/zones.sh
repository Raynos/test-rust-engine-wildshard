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
# A zone needn't be called as its folder is: then its build has left the name in it, `sayCalled` of packages/sdk/src/run.ts.
named=
for own in "$@"; do
  own=${own%/} folder=$(basename "$own") zone=$(basename "$own")
  [ ! -e "$own/.slug" ] || zone=$(head -n 1 "$own/.slug")
  [[ $zone =~ ^[a-z][a-z0-9-]*$ || ! -d $own/menu ]] || { echo "zones.sh: $own/.slug says '$zone', which is no zone's name" >&2; exit 1; }
  # An older state of a zone may go over it: it lies in a folder of the same name.
  while read -r other from; do
    [ "$other" != "$zone" ] || [ "$from" = "$folder" ] || { echo "zones.sh: two zones are called $zone, in the folders $from and $folder" >&2; exit 1; }
  done <<< "$named"
  named+="$zone $folder"$'\n'
  for picture in "$own"/menu/*.webp; do
    [ -e "$picture" ] || continue
    case $(basename "$picture" .webp) in
      card) cp "$picture" "$page/menu/$zone.webp" ;;
      wide) cp "$picture" "$page/menu/$zone-wide.webp" ;;
      above) cp "$picture" "$page/menu/above-$zone.webp" ;;
    esac
  done
done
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
