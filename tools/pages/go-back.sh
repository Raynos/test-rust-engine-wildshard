#!/bin/bash
# Puts an earlier release back online, exactly as it was. Only files that differ are uploaded.
#
#   tools/pages/go-back.sh <release, such as online-44.1> [--try]
#
# The release holds everything that `online-demo` held then. With --try it only says what it would do.
set -euo pipefail
from=$1 try=${2:-} to=online-demo
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
list() { gh release view "$1" --json assets --jq '.assets[] | "\(.digest) \(.name)"' | sort; }
list "$from" > "$work/from"
list "$to" > "$work/to"
grep -q ' site.tar.gz$' "$work/from" || { echo "$from has no site.tar.gz, so it's no whole release"; exit 1; }
comm -23 "$work/from" "$work/to" | cut -d' ' -f2 > "$work/up"
cut -d' ' -f2 "$work/from" | sort > "$work/names"
cut -d' ' -f2 "$work/to" | sort | comm -13 "$work/names" - > "$work/gone"
sed 's/^/puts back  /' "$work/up"
sed 's/^/takes away /' "$work/gone"
[ "$try" != --try ] || exit 0
mkdir "$work/files"
while read -r name; do gh release download "$from" --dir "$work/files" --pattern "$name"; done < "$work/up"
while read -r name; do
  sum=$(shasum -a 256 "$work/files/$name" | cut -d' ' -f1)
  grep -qx "sha256:$sum $name" "$work/from" || { echo "$name came damaged"; exit 1; }
done < "$work/up"
while read -r name; do gh release upload "$to" "$work/files/$name" --clobber; done < "$work/up"
while read -r name; do gh release delete-asset "$to" "$name" --yes; done < "$work/gone"
gh workflow run pages.yml --ref main
echo "$from is online again in a few minutes."
