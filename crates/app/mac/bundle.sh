#!/bin/bash
# bundle.sh DATA APP [VERSION]: makes Wildshard.app, with the world inside.
#
# DATA is a folder like the `data/` of a page: world.wsworld, its zones, heroes and music.
# APP is where the .app goes, such as ../../dist/Wildshard.app. One that is there is replaced.
#
# The program runs on Apple chips and on Intel, and needs Rust's part for both:
# rustup target add aarch64-apple-darwin x86_64-apple-darwin
#
# If the music lies in a folder of its own, MUSIC names it.
#
# RELEASE says which release of the page it is like, such as "38 (3ba5dcb9)". "About Wildshard" and the credits
# name it, beside the commit that the app was made from.
#
# It is signed for this Mac only ("ad hoc"). For others it needs a Developer ID: put its name into
# SIGN, and have Apple notarize the result (`xcrun notarytool submit`, then `xcrun stapler staple`).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
data=$(cd "$1" && pwd)
app=$2
version=${3:-0.38}
[[ $app == *.app ]] || { echo "$app has to end in .app"; exit 1; }
for f in world.wsworld world.ways; do # without its ways nobody lives in it
  [ -f "$data/$f" ] || { echo "no $f in $data"; exit 1; }
done

export MACOSX_DEPLOYMENT_TARGET=14.0
target=${CARGO_TARGET_DIR:-$here/../target}
commit=$(cd "$here" && git describe --always --dirty --abbrev=7)
release=${RELEASE:-}
build="$commit${release:+, release $release}"
(cd "$here/.." && WILDSHARD_VERSION=$version WILDSHARD_BUILD=$build CARGO_TARGET_DIR=$target \
  cargo build --release --target aarch64-apple-darwin --target x86_64-apple-darwin)

new=$app.new
rm -rf "$new"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources/world"
# Without the names of functions it is a third of the size. The build keeps them, for reports.
for kind in aarch64 x86_64; do
  strip -x -o "$new/Contents/MacOS/$kind" "$target/$kind-apple-darwin/release/app"
done
lipo -create "$new"/Contents/MacOS/{aarch64,x86_64} -output "$new/Contents/MacOS/Wildshard"
rm "$new"/Contents/MacOS/{aarch64,x86_64}
cp "$here/icon.icns" "$new/Contents/Resources/"
python3 -I "$here/licences.py" "$here/.." > "$new/Contents/Resources/licences.txt"
sed -e "s/@VERSION@/$version/" -e "s/@BUILD@/$build/" "$here/Info.plist" > "$new/Contents/Info.plist"
plutil -lint -s "$new/Contents/Info.plist"
# Only what the program asks for. On the same disk a copy takes no room (-c).
for f in "$data"/* ${MUSIC:+"$MUSIC"/*}; do
  case $f in
    *.wsworld | *.wshard | *.kinds | *.tables | *.wshero | *.carries | *.loose | *.map | *.shade | *.traits | *.water | *.ways | *.winds | *.m4a)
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
