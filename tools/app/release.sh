#!/bin/bash
# The Mac app of a release, from exactly the commit and the world that the page has. Uploads nothing and opens nothing.
#
#   tools/app/release.sh COMMIT DATA APP RELEASE VERSION          as in: tools/app/release.sh 2dc91114 DATA dist/Wildshard-46.app 46 0.46.0
#
# DATA is the page's data folder, with plain names and complete. It is only read. MUSIC names the folder of the music, if that lies apart.
# APP must not be there yet: whatever stands under that name afterwards was built by this run. A trial gets another name, release and
# version, such as Trial.app "trial, not 46" 0.0.1, so that nobody takes it for the real one.
# Beside it comes APP with -test in its name: the same program and world, but its Info.plist says that it is never seen. For checks
# without a window.
#
# It stops at the first thing that is wrong. The last lines are for whoever compares: version, commit, SHA-256 of the program.
# App, page and people's server need the same crates/net and crates/physics, or nobody meets.
#
# In braces: bash reads a script while it runs, and somebody may change this one meanwhile.
{
set -euo pipefail
stop() { echo "STOPPED: $1" >&2; exit 1; }
[ $# = 5 ] || stop "release.sh COMMIT DATA APP RELEASE VERSION"
data=$(cd "$2" && pwd) || stop "no folder $2"
[[ $3 == *.app ]] || stop "$3 has to end in .app"
mkdir -p "$(dirname "$3")"
app=$(cd "$(dirname "$3")" && pwd)/$(basename "$3") version=$5
test=${app%.app}-test.app
cd "$(dirname "$0")/../.."

commit=$(git rev-parse --verify --quiet "$1^{commit}") || stop "no commit $1"
[ "$(git rev-parse HEAD)" = "$commit" ] || stop "this clone stands at $(git rev-parse --short=8 HEAD), not at $1"
[ -z "$(git status --short)" ] || stop "something here is not committed"
for a in "$app" "$test"; do [ ! -e "$a" ] || stop "$a is there already"; done
# A world folder that is still being filled looks whole to the build.
[ -f "$data/world.json" ] || stop "no world.json in $data"
zones=$(python3 -Ic 'import json, sys; print("\n".join(json.load(open(sys.argv[1]))["shards"]))' "$data/world.json")
for z in $zones; do for f in "$z" "${z%.wshard}.tables"; do [ -s "$data/$f" ] || stop "$f is missing in $data"; done; done

release="$4 (${commit:0:8})"
RELEASE=$release bash crates/app/mac/bundle.sh "$data" "$app" "$version" || stop "the build failed"

# What was built has to say so itself, and has to hold the world that was given.
says=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
[ "$says" = "$version" ] || stop "the app says version $says, not $version"
strings -a "$app/Contents/MacOS/Wildshard" > "$app.strings"
grep -qF "release $release" "$app.strings" || { rm "$app.strings"; stop "the program doesn't say release $release"; }
rm "$app.strings"
same=0
for f in "$app"/Contents/Resources/world/*; do
  from=$data/$(basename "$f")
  [ -e "$from" ] || continue # the music, and the list of the files
  cmp -s "$f" "$from" || stop "$(basename "$f") is not the one in $data"
  same=$((same + 1))
done
[ $same -gt 0 ] || stop "nothing of $data is in the app"
codesign --verify --strict "$app"

cp -cR "$app" "$test" 2>/dev/null || cp -R "$app" "$test"
plutil -insert LSBackgroundOnly -bool true "$test/Contents/Info.plist"
codesign --force --sign - "$test"
codesign --verify --strict "$test"

echo "world    $same files as in $data, $(wc -w <<< "$zones" | tr -d ' ') zones"
echo "version  $version, $(plutil -extract NSHumanReadableCopyright raw "$app/Contents/Info.plist")"
echo "commit   $commit"
echo "sha256   $(shasum -a 256 "$app/Contents/MacOS/Wildshard" | cut -d' ' -f1)  $(basename "$app")"
echo "sha256   $(shasum -a 256 "$test/Contents/MacOS/Wildshard" | cut -d' ' -f1)  $(basename "$test")"
exit
}
