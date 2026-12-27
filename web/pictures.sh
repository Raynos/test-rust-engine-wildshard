#!/bin/bash
# pictures.sh <zones> <menu folder of a page>: each zone's pictures lie with the zone, `menu/` in its folder. This lays them out
# under the names that the page asks for: on a zone's card, wide behind the menu, and from above for the map.
set -euo pipefail
mkdir -p "$2"
for picture in "$1"/*/menu/*.webp; do
  zone=$(basename "$(dirname "$(dirname "$picture")")")
  case $(basename "$picture" .webp) in
    card) cp "$picture" "$2/$zone.webp" ;;
    wide) cp "$picture" "$2/$zone-wide.webp" ;;
    above) cp "$picture" "$2/above-$zone.webp" ;;
  esac
done
