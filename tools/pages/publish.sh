#!/bin/bash
# Puts a built page and a world online with GitHub Pages. Only files that changed are uploaded.
#
#   tools/pages/publish.sh [built page] [shard files] [world]     (default: dist out all)
#
# Only the lead runs this: what it uploads is public.
#
# Before anything goes up, the page has to pass in Chrome, Safari's engine and Firefox, on a computer and in
# phone sizes. That needs no graphics card, but Playwright: set PLAYWRIGHT to the folder of playwright-core
# (tools/pages/browsers.ts says more).
set -euo pipefail
cd "$(dirname "$0")/../.."
dist=${1:-dist} data=${2:-out} world=${3:-all}
tag=online-demo
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

node tools/pages/loads.ts "$dist" && node tools/pages/browsers.ts "$dist" || {
  echo "Not uploaded: the page doesn't pass. What is wrong stands above, the pictures are in out/browsers."
  exit 1
}

node tools/pages/prepare.ts "$dist" "$data" "$world" "$work"
ls "$work/data" > "$work/site/files.txt"
# The same bytes in give the same archive out.
find "$work/site" -exec touch -t 202601010000 {} +
(cd "$work/site" && COPYFILE_DISABLE=1 tar -cf - --uid 0 --gid 0 --uname '' --gname '' $(ls) | gzip -n9) > "$work/data/site.tar.gz"

gh release view $tag >/dev/null 2>&1 ||
  gh release create $tag --prerelease --title "Online demo: files" \
    --notes "The page and the zones that GitHub Pages serves. Replaced with every update."

gh release view $tag --json assets --jq '.assets[] | "\(.digest) \(.name)"' > "$work/there"
for file in "$work"/data/*; do
  name=$(basename "$file")
  sum=$(shasum -a 256 "$file" | cut -d' ' -f1)
  if grep -qx "sha256:$sum $name" "$work/there"; then
    echo "unchanged  $name"
  else
    echo "uploading  $name"
    gh release upload $tag "$file" --clobber
  fi
done
# Files that no world names any more.
cut -d' ' -f2 "$work/there" | while read -r name; do
  [ -e "$work/data/$name" ] || gh release delete-asset $tag "$name" --yes
done

gh workflow run pages.yml --ref main
echo "The new version is online in a few minutes."
