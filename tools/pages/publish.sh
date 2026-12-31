#!/bin/bash
# Puts a built page and a world online with GitHub Pages. Only files that changed are uploaded.
#
#   tools/pages/publish.sh [built page] [shard files] [world] [--try] [--people] [--server] [--no-card] [--phone=<file>] [--jake='<day> <sentence>' --notes=<file>] [--was=<release online>] [--gate=<program>] [--old=<folder>]     (default: dist out all)
#
# A page that was built for a server where people see each other (docs/people.md) only goes up with --people.
# If its code or its list of heroes isn't the one of the page online, the server of now would turn it away (docs/network.md): then it
# only goes up with --server, which says that the new server is started right before it.
#
# With --try it does everything but upload. With --gate it does all its checks and then waits, before it uploads anything, until
# that program, given the folder that goes online, ends with 0.
#
# The files of the release before that its pages still ask for stay online under their old names (tools/pages/names.ts). They come from
# what is online now, or with --old from a folder.
#
# Only the lead runs this: what it uploads is public. The music comes from out/music, or from the folder in MUSIC.
#
# Nothing goes up that isn't committed: the tools come from the last commit and not from the working copy,
# and the built page has to have that commit's web/ files, or it stops. The engine in the page says itself
# which commit it was built from. What is tested here is the same copy that is uploaded.
#
# Before anything goes up, the page has to pass in Chrome, Safari's engine and Firefox, on a computer and in
# phone sizes. That needs no graphics card, but Playwright: set PLAYWRIGHT to the folder of playwright-core
# (tools/pages/browsers.ts says more). `twice.ts` lets each browser repeat once, stops at what goes wrong both
# times, and knows the known faults. `loads.ts` counts how often the page loads itself. `back.ts` comes back
# to it: after the browser's cache has run out, and from the page that is online now. `waterfall.ts` sees that
# the start doesn't get worse. `visit.ts` opens the finished page with the real engine, in Chrome and in Safari's
# engine, presses PLAY at once and waits like everybody: nothing may let one in before all of the world is here, and then
# no shape of the first view may change. It needs the graphics card, and waits for its turn there.
# `alone.ts` opens every zone alone and in the world, on the card too.
#
# NO RELEASE GOES UP THAT IS WORSE THAN THE ONE ONLINE in what players notice: memory, download, or what a picture costs the graphics card.
# `weight.ts` and `tools/still/price.ts` measure both pages in turns at three places, `download.ts` reckons what they load, and `worse.ts` says
# no by itself: also when a number is missing. What somebody measured on a real iPhone comes in with --phone.
# Only Jake's own word lets a worse one through: --jake='2026-12-28 <his sentence, word for word>', with --notes, the release's notes, where it is
# written with all that got worse. No helper and no lead fills that in by themselves.
# With --no-card none of this is looked at, so then nothing can be uploaded, only tried.
# RELEASE=53.1 in front says which release this is: then no zone goes out that is marked as old until then (tools/world/src/old.ts).
# `tools/whole` compares each zone's file with its source: rooms, movers, places, walks.
# `asked.ts` looks whether all is there that the page may ask for.
# `lean.ts` looks whether phones get the plainer file of each zone that is too much for them, and whether any file is empty.
# `tables check`, built from the last commit, looks whether this engine takes the zones' tables and `world.kinds`, and whether it would make the same ones.
#
# `tools/app/builds.sh` looks whether the Mac app still compiles from the last commit: nothing else sees when a change breaks it.
#
# `phone --tiles-fit` flies over every zone without a card and says no if its textures ask for more room than the pools of a computer or an
# iPhone have. It takes some minutes and four threads, so it runs alone and before all others.
#
# What these have passed with exactly the same page, data, tools and browsers, they aren't put through again (passed.sh): the browsers,
# the source, the app, the textures, who comes back, a first visit, every zone alone. What was weighed and timed stays in out/worse. The start counts for an hour, and only for the same commit. Delete out/passed.txt to have all of them run.
# All of it in braces: bash reads a script while it runs, and somebody may change this one meanwhile.
{
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
try= people= newserver= card=1 gate= old= phone= jake= notes= named= rest=()
for word in "$@"; do if [ "$word" = --try ]; then try=1; elif [ "$word" = --people ]; then people=1; elif [ "$word" = --server ]; then newserver=1; elif [ "$word" = --no-card ]; then card=; elif [ "${word#--heavier}" != "$word" ]; then echo "--heavier is gone: only Jake's own word lets a heavier release through, see --jake in the head of this file."; exit 1; elif [ "${word#--phone=}" != "$word" ]; then phone=${word#--phone=}; elif [ "${word#--jake=}" != "$word" ]; then jake=${word#--jake=}; elif [ "${word#--notes=}" != "$word" ]; then notes=${word#--notes=}; elif [ "${word#--was=}" != "$word" ]; then named=${word#--was=}; elif [ "${word#--gate=}" != "$word" ]; then gate=${word#--gate=}; elif [ "${word#--old=}" != "$word" ]; then old=${word#--old=}; else rest+=("$word"); fi; done
set -- ${rest[@]+"${rest[@]}"}
if [ -n "$jake" ] && { [ -z "$notes" ] || [ ! -f "$notes" ]; }; then echo "--jake wants --notes=<the release's notes>: what Jake said goes into them."; exit 1; fi
if [ -z "$try$card" ]; then echo "Not uploaded: with --no-card nobody knows whether this release is heavier or slower than the one online. It can only be tried that way."; exit 1; fi
full() { case "$1" in /*) echo "$1" ;; *) echo "$root/$1" ;; esac; }
dist=$(full "${1:-dist}") data=$(full "${2:-out}") world=${3:-all}
tag=online-demo
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# The last commit's tools and page files, and the page that is tested and uploaded.
mkdir "$work/commit"
git archive HEAD tools web crates zones packages/shader package.json Cargo.toml Cargo.lock rust-toolchain.toml | tar -x -C "$work/commit"
[ ! -d node_modules ] || ln -s "$root/node_modules" "$work/commit/node_modules"
cp -R "$dist" "$work/page"

# Is the page made of these page files? Only the name of the build may differ.
web=$work/commit/web
# A zone that goes out in an older state (tools/world/old-zones.json) has to be exactly the file that was marked, with its old pictures.
old_zones() { REPO=$root node --no-warnings "$work/commit/tools/world/src/old.ts" "$@"; }
old_zones check "$data" ${RELEASE:-} || { echo "Not uploaded: a zone is marked as old, and its file isn't the marked one, or its time is over. Which one stands above."; exit 1; }
old_zones lay "$work/old-zones" > /dev/null
"$web/zones.sh" "$web" "$work/commit"/zones/*/ "$work/old-zones"/*/ ${MORE_ZONES:-}
python3 "$web/one-worker.py" "$work/page/client.js" "$web/worker.js" "$work/worker.js"
mv "$work/worker.js" "$web/worker.js"
plain() { sed -E 's/<meta name="(build|engine)" content="[^"]*">//' "$1" > "$2"; }
plain "$web/index.html" "$work/index-commit" && mv "$work/index-commit" "$web/index.html"
plain "$work/page/index.html" "$work/index-page"
wrong=
for file in "$web"/*.js "$web"/*.css "$web"/*.webp "$web"/*.txt "$web"/*.png "$web"/*.webmanifest "$web"/*.html "$web"/menu/*.webp; do
  name=${file#"$web/"} there=$work/page/${file#"$web/"}
  [ "$name" != index.html ] || there=$work/index-page
  cmp -s "$file" "$there" || wrong="$wrong $name"
done
if [ -n "$wrong" ]; then
  echo "Not uploaded: these files of $dist aren't those of the last commit:$wrong"
  echo "Commit them, or build the page again from what is committed."
  exit 1
fi
# By default the page online looks for nobody. The engine says itself what it was built with.
server=$(LC_ALL=C grep -aoE 'people-server=[!-~]+ ' "$work/page/client_bg.wasm" | head -1 | cut -d= -f2- || true)
if [ -n "$server" ] && [ -z "$people" ]; then
  echo "Not uploaded: this page would connect everybody to ${server% }. If that is meant, say --people."
  exit 1
fi
[ -n "$server" ] || [ -z "$people" ] || { echo "Not uploaded: --people, but this page was built without PEOPLE_SERVER."; exit 1; }
# The page works without its map, so nobody would notice that a part of it is missing.
node "$work/commit/tools/map/check.ts" "$work/page" "$data/$world.map" || exit 1
# The page's commit is this one; the engine's comes from its build, with the file's hash if main doesn't have it.
commit=$(git rev-parse --short HEAD)
engine=$(sed -n 's/.*<meta name="engine" content="\([^"]*\)">.*/\1/p' "$work/page/index.html")
git merge-base --is-ancestor "$engine" HEAD 2>/dev/null || engine="$engine (file $(shasum -a 256 "$work/page/client_bg.wasm" | cut -c1-8))"
sed -i '' -E "s/(<meta name=\"build\" content=\")[^,]*,/\1$commit,/; s/(<meta name=\"engine\" content=\")[^\"]*/\1$engine/" "$work/page/index.html"
echo "page and tools: commit $commit; engine: $engine"

# The check of the zones' shaders has to know the engine that goes online, or no zone passes at the next cook.
(cd "$work/commit" && node --test tools/shaders/check.test.ts) || exit 1

# No zone goes online with leftovers of its travel version or a map of another build. The tests allow both for a while.
going=(); for f in "$data"/*.wshard; do going+=("$(basename "$f" .wshard)"); done
node --no-warnings "$work/commit/tools/world/src/ready.ts" "${going[@]}" || { echo "Not uploaded: a zone isn't ready. What is left stands above."; exit 1; }

# The world's folder, and the music beside it if the page plays any. Music is never in git: tools/music makes it.
mkdir "$work/in"
ln -s "$data"/* "$work/in/"
if [ -e "$work/page/music.js" ]; then
  music=$(full "${MUSIC:-out/music}")
  node "$work/commit/tools/music/whole.ts" "$music" || { echo "Not uploaded: $music isn't the music of this page. tools/music/render.ts makes it."; exit 1; }
  # A zone that stands in no cell of the world keeps its piece at home.
  for piece in "$music"/music-*.m4a; do of=$(basename "$piece" .m4a); [ -e "$work/commit/zones/${of#music-}/not-in-the-world.txt" ] || ln -sf "$piece" "$work/in/"; done
fi
# Whatever the page may ask for has to be there, also what only one key in one zone needs. Once before the packing, which
# takes a while, and once with exactly what goes online.
asked() { node "$work/commit/tools/pages/asked.ts" "$1" "$2" "$world" || { echo "Not uploaded: the page may ask for files that don't go online. Which ones stands above."; exit 1; }; }
asked "$work/page" "$work/in"
names() { node "$work/commit/tools/pages/names.ts" "$@"; }
if [ -n "$old" ]; then old=$(full "$old"); elif [ -n "$(names list)" ]; then
  old=$work/old; mkdir "$old"; which=()
  for name in $(names list); do which+=(--pattern "$name"); done
  gh release download $tag "${which[@]}" --dir "$old" || { echo "Not uploaded: the files of the release before don't come from where they are online."; exit 1; }
fi
node "$work/commit/tools/pages/prepare.ts" "$work/page" "$work/in" "$world" "$work" ${old:+"$old"}
asked "$work/site" "$work/data"
# A phone takes a zone that is too much for it whole, without a word, if the page's list lacks a name of its plainer files. And no file goes up empty.
node "$work/commit/tools/pages/lean.ts" "$work/site" "$work/data" "$world" || { echo "Not uploaded: a phone would get a zone that is too much for it, or a file is empty. Which one stands above."; exit 1; }

# What each check depends on. A pass with all of it the same counts again.
passed=$root/out/passed.txt
. "$work/commit/tools/pages/passed.sh"
things "$work/commit" "$work/page" "$work/index-page" "$work/data" "$world" "$work" || { echo "Not uploaded: what the checks depend on can't be read."; exit 1; }
browsers > "$work/browsers.sums" 2>/dev/null || : > "$work/browsers.sums"
git ls-tree -r HEAD -- zones crates tools/whole tools/world/old-zones.json tools/world/src/old.ts Cargo.toml Cargo.lock rust-toolchain.toml > "$work/source.sums"
all=("$work/page.sums" "$work/data.sums" "$work/tools.sums" "$work/browsers.sums")

# The page that is online now, for who comes back to it, and to weigh it beside the new one.
mkdir "$work/was" "$work/was/site" "$work/was/data"
ln -s "$work/data"/* "$work/was/data/"
was=
if gh release download $tag --pattern site.tar.gz --dir "$work/was" 2>/dev/null; then
  tar -xzf "$work/was/site.tar.gz" -C "$work/was/site"
  was=$work/was/site
  # With every file it had. It refuses other zones, and without their tables it works them out: both make it lighter than it is.
  for name in $(names others "$work/data"); do
    rm -f "$work/was/data/$name"
    if [ -n "$old" ] && [ -e "$old/$name" ]; then ln -s "$old/$name" "$work/was/data/$name"
    else gh release download $tag --pattern "$name" --dir "$work/was/data" || { echo "Not uploaded: $name, as it is online now, doesn't come from there, so the page that is online can't be compared."; exit 1; }; fi
  done
elif gh release view $tag >/dev/null 2>&1; then
  echo "Not uploaded: the page that is online now doesn't come from there, so nothing can be compared with it."
  exit 1
fi
# It belongs to the checks that compare with it: after the next upload that is another page.
{ if [ -n "$was" ]; then shasum -a 256 < "$work/was/site.tar.gz"; else echo "nobody was here"; fi; } > "$work/online.sums"

# The start keeps what it has reached: when the download begins, and that nothing comes twice. The page online and the new one take turns,
# three visits each in both engines: a busy Mac delays both alike, so nobody waits for a calm one. A second run only if the first says no.
# It comes before the long checks: it takes two minutes, and what it finds makes a new page.
starts_well() {
  local run pages=("$work/site" "$work/data")
  [ -z "$was" ] || pages=("$was" "$work/was/data" "${pages[@]}")
  for run in 1 2; do
    if node "$work/commit/tools/pages/waterfall.ts" "${pages[@]}" --no-card --visits 1 --each 3 --limit 8 --hold > "$work/start.txt"; then
      grep "NOT JUDGED" "$work/start.txt" || true
      return 0
    fi
    grep -E "LOST|WRONG" "$work/start.txt" || true
  done
  cat "$work/start.txt"
  echo "Not uploaded: the start got worse in two runs. The last one stands above."
  return 1
}
# So that a --try doesn't make the upload right after it measure a second time.
{ git rev-parse HEAD && shasum -a 256 < "$work/commit/tools/pages/waterfall.ts"; } > "$work/start.sums"
lately=60 once start "${all[@]}" "$work/start.sums" "$work/online.sums" -- starts_well

# Does the server that runs now let this page in? release.ts ends with 0 if so, and with 3 if not.
if [ -n "$people" ] && [ -n "$was" ]; then
  # The engine's commit as the page online says it: "1b13043d", or with what was added behind it.
  before=$(sed -nE 's/.*<meta name="engine" content="([0-9a-f]+).*/\1/p' "$was/index.html" | head -1)
  traits=$(names list | grep -E '^world(-[0-9]+)?\.traits$' | head -1 || true)
  for from in "$work/was/data" "$old" "$work/data"; do [ -z "$traits" ] || [ -z "$from" ] || [ ! -e "$from/$traits" ] || { traits=$from/$traits; break; }; done
  [ -e "$traits" ] && [ -e "$work/in/$world.traits" ] || { echo "Not uploaded: the list of heroes online and the new one can't be compared."; exit 1; }
  fits=0
  # In the repository, since both commits are read out of it.
  node "$root/tools/people/release.ts" "$before" HEAD --heroes "$traits" "$work/in/$world.traits" || fits=$?
  case $fits in
  0) ;;
  3) [ -n "$newserver" ] || { echo "Not uploaded: the server that runs now would turn this page away. If the new one goes up right before it, say --server."; exit 1; } ;;
  *) echo "Not uploaded: whether the server that runs now lets this page in can't be said. Why stands above."; exit 1 ;;
  esac
fi

# Do the zones' textures fit into the pools? That can only change with the zones' files and the code that asks for textures.
{ cat "$work/data.sums" && REPO=$root node "$work/commit/tools/pages/reads.ts" HEAD; } > "$work/pools.sums" || { echo "Not uploaded: what the textures' check depends on can't be read."; exit 1; }
the_textures() { once textures "$work/pools.sums" -- textures_fit; }
textures_fit() {
  if [ -d /opt/homebrew/opt/rustup/bin ]; then PATH=/opt/homebrew/opt/rustup/bin:$PATH; fi
  (cd "$root" && CARGO_TARGET_DIR=$root/target-tables cargo build -q --release --locked --manifest-path "$work/commit/Cargo.toml" -p client --bin phone) || {
    echo "Not uploaded: the program that counts the textures didn't build. Why stands above."
    exit 1
  }
  # A phone gets the plainer file of a zone that has one, so it's looked at in a folder where that stands in for the other.
  local phones=$work/in f
  if [ -d "$work/in/lean" ] || [ -d "$work/in/phone" ]; then
    phones=$work/phones
    mkdir "$phones"
    for f in "$work"/in/*; do case "$f" in */lean|*/phone|*/lean_*) ;; *) cp -cL "$f" "$phones/" ;; esac; done
    [ ! -d "$work/in/lean" ] || cp -f "$work"/in/lean/* "$phones/"
  fi
  nice "$root/target-tables/release/phone" "$work/in/$world.wsworld" --tiles-fit --on large &&
    nice "$root/target-tables/release/phone" "$phones/$world.wsworld" --tiles-fit --on iphone &&
    # A phone that packs its shapes takes `phone` first, and the plainer files for all other zones.
    { [ ! -d "$work/in/phone" ] || { cp -f "$work"/in/phone/* "$phones/" && nice "$root/target-tables/release/phone" "$phones/$world.wsworld" --tiles-fit --on iphone; }; } || {
    echo "Not uploaded: zones ask for more texture tiles than the pools allow, so they would get blurred. Which ones stands above."
    exit 1
  }
  rm -rf "$work/phones"
}

# From here on everything that goes online lies ready, and none of these checks changes it. So they run side by side: they take
# as long as the longest, not as long as all together. Each writes a log of its own, and all logs stand below in the old order.
side() {
  local name=$1 since=$SECONDS end=0
  (set -euo pipefail; "$name") >> "$work/$name.log" 2>&1 & wait $! || end=$?
  echo "$end $((SECONDS - since))" >> "$work/$name.end"
}
the_browsers() { once browsers "$work/screens.sums" "$work/browsers.sums" -- in_browsers; }
in_browsers() {
  (cd "$work/commit" && node tools/pages/loads.ts "$work/page" && node tools/pages/twice.ts "$work/page") || {
    mkdir -p out/browsers && cp -R "$work/commit/out/browsers/." out/browsers/ || true
    echo "Not uploaded: the page doesn't pass. What is wrong stands above, the pictures are in out/browsers."
    exit 1
  }
}
the_source() { once source "$work/data.sums" "$work/source.sums" -- against_source; }
against_source() {
  # Every room, every mover, every named place and every walk of the zones' source has to be in these files.
  # rustup's cargo takes the compiler that rust-toolchain.toml names. Homebrew's own one may be older and stand first in PATH.
  if [ -d /opt/homebrew/opt/rustup/bin ]; then PATH=/opt/homebrew/opt/rustup/bin:$PATH; fi
  (cd "$root" && CARGO_TARGET_DIR=$root/target-whole cargo build -q --release --locked --manifest-path "$work/commit/tools/whole/Cargo.toml") || {
    echo "Not uploaded: tools/whole, which compares the files with their source, didn't build. Why stands above."
    exit 1
  }
  # The plainer files of phones too, `lean_<zone>.wshard`: what the list beside the source names has to be in them as well.
  REPO=$root "$root/target-whole/release/whole" "$work"/data/*.wshard || {
    echo "Not uploaded: a zone's file lacks something of its source. What it is stands above."
    exit 1
  }
}
the_tables() { once tables "$work/page.sums" "$work/data.sums" "$work/source.sums" -- made_by_this_code; }
made_by_this_code() {
  # An engine doesn't say when tables or kinds are of other code: it works them out itself, and everybody waits longer.
  if [ -d /opt/homebrew/opt/rustup/bin ]; then PATH=/opt/homebrew/opt/rustup/bin:$PATH; fi
  (cd "$root" && CARGO_TARGET_DIR=$root/target-tables cargo build -q --release --locked --manifest-path "$work/commit/Cargo.toml" -p client --bin tables) || {
    echo "Not uploaded: the program that checks the tables didn't build. Why stands above."
    exit 1
  }
  # The zones first: a world's kinds are read out of their tables.
  local files=("$work"/in/*.wshard) f z plainer=()
  # A zone that is too much for a phone may only go up beside its plainer file, and that has to keep to the usual limits, under its own name.
  # Its world file and kinds are looked at in a folder where it stands in for the other.
  if [ -d "$work/in/lean" ]; then
    mkdir "$work/plainer"
    for f in "$work"/in/*; do [ -d "$f" ] || cp -cL "$f" "$work/plainer/"; done
    cp -f "$work"/in/lean/* "$work/plainer/"
    for f in "$work"/in/lean/*.wshard; do
      z=$(basename "$f" .wshard); plainer+=("$work/plainer/lean_$z.wshard")
      ln -s "$f" "$work/in/lean_$z.wshard"
      cp "$f" "$work/plainer/lean_$z.wshard"; cp "${f%.wshard}.tables" "$work/plainer/lean_$z.tables"
    done
  fi
  "$root/target-tables/release/tables" check "$work/page/client_bg.wasm" "${files[@]}" "$work/in/$world.wsworld" &&
    { [ ${#plainer[@]} = 0 ] || "$root/target-tables/release/tables" check "$work/page/client_bg.wasm" "${plainer[@]}" "$work/plainer/$world.wsworld"; } &&
    # The files of a phone that packs its shapes, laid over the plainer ones, in the same way.
    { [ ! -d "$work/in/phone" ] || packed_by_this_code; } || {
    echo "Not uploaded: tables or kinds aren't what this commit's code makes. Which ones stands above. \`tables\` makes them."
    exit 1
  }
  rm -rf "$work/plainer"
}
packed_by_this_code() {
  local f z own=()
  cp -f "$work"/in/phone/* "$work/plainer/" || return 1
  for f in "$work"/in/phone/*.wshard; do
    z=$(basename "$f" .wshard); own+=("$work/plainer/phone_$z.wshard")
    cp "$f" "$work/plainer/phone_$z.wshard" && cp "${f%.wshard}.tables" "$work/plainer/phone_$z.tables" || return 1
  done
  "$root/target-tables/release/tables" check "$work/page/client_bg.wasm" "${own[@]}" "$work/plainer/$world.wsworld"
}
the_app() { once app "$work/page.sums" "$work/source.sums" -- app_compiles; }
app_compiles() {
  # The Mac app is made of the same crates and lies outside the workspace.
  REPO=$root CARGO_TARGET_DIR=$root/target-app "$work/commit/tools/app/builds.sh" || {
    echo "Not uploaded: the Mac app doesn't compile from this commit. Why stands above."
    exit 1
  }
}
who_comes_back() {
  # Whoever was here before comes back with the service worker of the page that is online now.
  once back "${all[@]}" "$work/online.sums" -- comes_back
}
comes_back() {
  node "$work/commit/tools/pages/back.ts" "$work/site" ${was:+"$was"} || {
    echo "Not uploaded: who comes back doesn't find the page. What is wrong stands above."
    exit 1
  }
}
on_the_card() {
  # A first visit as a person has it: PLAY waits until all is here, and then the world stands there finished.
  if [ -z "$card" ]; then
    echo "NOT LOOKED AT: a first visit with the real engine, every zone alone and in the world, and whether the page got heavier (--no-card)."
    return
  fi
  once visit "${all[@]}" -- first_visit
  once alone "${all[@]}" -- every_zone
  if [ -n "$was" ]; then no_worse; else echo "NOT LOOKED AT: whether the page got worse. Nothing is online to compare it with."; fi
}
first_visit() {
  node "$work/commit/tools/pages/visit.ts" "$work/site" "$work/data" --turn "$root/out/flight/running" || {
    mkdir -p out/visit && cp -R "$work/commit/out/visit/." out/visit/ || true
    echo "Not uploaded: a first visit goes wrong. The page's own words stand above, the pictures are in out/visit."
    exit 1
  }
}
every_zone() {
  # Every zone alone and in the whole world, with the real engine on the real card, and no error in any console.
  REPO=$root node "$work/commit/tools/pages/alone.ts" "$work/site" "$work/data" || {
    echo "Not uploaded: a zone doesn't stay well alone or in the world. What is wrong stands above."
    exit 1
  }
}
# Both pages in turns, one turn at the card for each place and tool, so that others get theirs in between. What was measured for exactly these
# two pages is kept in out/worse, also when a later place fails.
no_worse() {
  local place kept rules=$work/commit/tools/still/rules.ts said=() files=("$work/page.sums" "$work/data.sums" "$work/tools.sums" "$work/online.sums")
  kept=$root/out/worse/$({ cat "${files[@]}" && cd "$work/commit/tools" && shasum -a 256 still/price.ts still/clock.ts still/clock.c still/rest.ts still/rules.ts still/window.ts world/src/stands.ts ../zones/*/stands.json flight/src/others.ts; } | shasum -a 256 | cut -c1-16)
  mkdir -p "$kept"
  node "$work/commit/tools/pages/download.ts" "$was" "$work/was/data" "$work/site" "$work/data" "$kept/download.json" || true
  # Which builds these are, for the ten lines of rules.ts: by name, and by what lies in these four folders now. A tool that finds something else there gives no number.
  # It says "not quiet" always: nobody keeps the Mac quiet for a release.
  local a=() b=()
  read -ra a < <(node --no-warnings "$rules" sums "$was" "$work/was/data"); read -ra b < <(node --no-warnings "$rules" sums "$work/site" "$work/data")
  [ "${#a[@]}" = 4 ] && [ "${#b[@]}" = 4 ] || { echo "Not uploaded: no checksum of the pages."; exit 1; }
  export MEASURE="build.old=${named:-online}:${a[1]}; world.old=${named:-online}:${a[3]}; build.new=$commit:${b[1]}; world.new=$commit:${b[3]}; quiet=no"
  # All in the card's line at once, or each would begin to wait only when the one before it is through. They still take their turns one by one.
  # A price may take 800 s: the city needs 50 s to come to rest, so its six loads took 441 s on 28 December, and one or two that somebody disturbed
  # have to be made up for. A load begins in the first 680.
  for place in start pine-hollow-wood nine-dragon-v2-market; do
    [ -s "$kept/weight-$place.json" ] || { REPO=$root node "$work/commit/tools/pages/weight.ts" "$work/site" "$was" "$work/data" "$work/was/data" --place=$place --raw="$root/out/weight" --out="$kept/weight-$place.json" >> "$work/weight-$place.txt" 2>&1 || true; } &
    [ -s "$kept/price-$place.json" ] || { LIMIT=800 LAST=680 JSON_OUT=$kept RUNNING=$root/out/flight/running OLD=$was:$work/was/data NEW=$work/site:$work/data node --no-warnings "$work/commit/tools/still/price.ts" "$place" "$root/out/price" >> "$work/price-$place.txt" 2>&1 || true; } &
  done
  wait
  for place in start pine-hollow-wood nine-dragon-v2-market; do cat "$work/weight-$place.txt" "$work/price-$place.txt" 2>/dev/null || true; done
  [ -z "$phone" ] || said+=("--phone=$phone")
  [ -z "$jake" ] || said+=("--jake=$jake")
  [ -z "$named" ] || said+=("--was=$named")
  # Nothing is written into the notes by a mere trial.
  [ -z "$jake" ] || [ -n "$try" ] || said+=("--notes=$notes")
  node "$work/commit/tools/pages/worse.ts" "$kept" ${said[@]+"${said[@]}"} || {
    echo "Not uploaded: worse than the release online, or not measured. Which of the two stands above. The numbers are in $kept."
    exit 1
  }
}
sides="the_browsers the_textures the_source the_tables the_app who_comes_back on_the_card"
for name in $sides; do side $name & done
wait
bad=
for name in $sides; do
  end=1 took=?
  read -r end took < "$work/$name.end" || true
  cat "$work/$name.log"
  echo "== $name: exit $end, $took s"
  [ "$end" = 0 ] || bad="$bad $name"
done
[ -z "$bad" ] || { echo "Not uploaded:$bad. What is wrong stands above."; exit 1; }

if [ -n "$try" ]; then echo "Only tried: nothing is uploaded."; exit 0; fi
if [ -n "$gate" ]; then
  echo "All checks passed, $(date +%T). Nothing is uploaded before $gate says yes."
  until "$gate" "$work/data"; do sleep 20; done
fi

names check "$work/data" || { echo "Not uploaded: the names of the world's files aren't right. What is wrong stands above."; exit 1; }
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
# What the checks built. Each run builds from another folder, so little of it serves the next one, and it only grew: 2 GB in two releases.
for built in target-tables target-whole target-app; do cargo clean -q --target-dir "$root/$built" || true; done
exit 0
}
