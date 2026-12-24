#!/bin/bash
# bundle.sh DATA APP [VERSION]: makes Wildshard.app, with the world inside.
#
# DATA is a folder like the `data/` of a page: world.wsworld, its zones, heroes and music.
# APP is where the .app goes, such as ../../dist/Wildshard.app. One that is there is replaced.
#
# If the music lies in a folder of its own, MUSIC names it.
#
# It is signed for this Mac only ("ad hoc"). For others it needs a Developer ID: put its name into
# SIGN, and have Apple notarize the result (`xcrun notarytool submit`, then `xcrun stapler staple`).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
data=$(cd "$1" && pwd)
app=$2
version=${3:-0.38}
[[ $app == *.app ]] || { echo "$app has to end in .app"; exit 1; }
[ -f "$data/world.wsworld" ] || { echo "no world.wsworld in $data"; exit 1; }

export MACOSX_DEPLOYMENT_TARGET=14.0
target=${CARGO_TARGET_DIR:-$here/../target}
commit=$(cd "$here" && git describe --always --dirty --abbrev=7)
(cd "$here/.." && WILDSHARD_BUILD=$commit CARGO_TARGET_DIR=$target cargo build --release)

new=$app.new
rm -rf "$new"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources/world"
# Without the names of functions it is a third of the size. The build keeps them, for reports.
strip -x -o "$new/Contents/MacOS/Wildshard" "$target/release/app"
cp "$here/icon.icns" "$new/Contents/Resources/"
python3 -I "$here/licences.py" "$here/.." > "$new/Contents/Resources/licences.txt"
sed -e "s/@VERSION@/$version/" -e "s/@BUILD@/$commit/" "$here/Info.plist" > "$new/Contents/Info.plist"
plutil -lint -s "$new/Contents/Info.plist"
# Only what the program asks for. On the same disk a copy takes no room (-c).
for f in "$data"/* ${MUSIC:+"$MUSIC"/*}; do
  case $f in
    *.wsworld | *.wshard | *.kinds | *.tables | *.wshero | *.carries | *.loose | *.shade | *.water | *.winds | *.m4a)
      cp -c "$f" "$new/Contents/Resources/world/" 2>/dev/null || cp "$f" "$new/Contents/Resources/world/" ;;
  esac
done

# What the world is made of, so that a newer one only has to bring what differs.
"$new/Contents/MacOS/Wildshard" --list "$new/Contents/Resources/world"

codesign --force --sign "${SIGN:--}" ${SIGN:+--options runtime --timestamp} "$new"
codesign --verify --strict "$new"
rm -rf "$app"
mv "$new" "$app"
du -sh "$app"
