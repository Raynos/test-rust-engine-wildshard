# Which checks has exactly this passed before? `publish.sh` reads this file. A pass is remembered the moment it is there, also when
# another check fails later, so a stop at the last check doesn't cost all the others again. Tested by passed.test.ts.

# What may matter to a check, as sums in one file each. Whatever is missing ends it with an error: a sum over nothing would fit everything.
#   contents <folder> [find's own words]     every file in it, with its name
contents() { [ -n "$(ls -A "$1")" ] || return 1; (set -o pipefail; cd "$1" && shift && find -L . -type f "$@" | LC_ALL=C sort | tr '\n' '\0' | xargs -0 shasum -a 256); }

#   things <the last commit's files> <page> <its index.html without the names of its builds> <data> <world> <where the sums go>
# The page counts but for the names of its builds. waterfall.ts doesn't count: it is a check of its own that is never left out.
things() {
  local commit=$1 page=$2 index=$3 data=$4 world=$5 to=$6
  { contents "$page" ! -path ./index.html && shasum -a 256 < "$index"; } > "$to/page.sums" || return 1
  { contents "$commit/tools/pages" ! -name waterfall.ts ! -name '*.test.ts' && (cd "$commit/tools/flight/src" && shasum -a 256 chrome.ts steps.ts card.ts cdp.ts) && node --version; } > "$to/tools.sums" || return 1
  { contents "$data" && echo "world $world"; } > "$to/data.sums" || return 1
  # The browsers' check puts stand-ins in the place of the engine's three files and of the world, so another engine doesn't bring it back.
  { contents "$page" ! -path ./index.html ! -path ./client.js ! -path ./client_bg.wasm ! -path ./worker.js && shasum -a 256 < "$index" &&
    (cd "$commit/tools" && shasum -a 256 $SCREENS) && node --version; } > "$to/screens.sums" || return 1
}
# All that check is made of, seen from tools/. passed.test.ts knows if one is missing.
SCREENS="pages/loads.ts pages/twice.ts pages/browsers.ts pages/like.ts pages/fits.ts pages/names.ts pages/online.ts pages/kinds.ts flight/src/chrome.ts flight/src/inside.ts flight/src/steps.ts flight/src/temp.ts flight/src/card.ts flight/src/cdp.ts"
# The browsers, and the system they run on. Without PLAYWRIGHT nobody knows which ones they are: then the file stays empty, and nothing is remembered.
browsers() {
  [ -n "${PLAYWRIGHT:-}" ] || return 0
  # Where they lie has the number of their build in it.
  node -e 'const p = require(process.argv[1]); for (const b of ["webkit", "firefox", "chromium"]) console.log(b, p[b].executablePath())' "$PLAYWRIGHT" && cat "$PLAYWRIGHT/package.json" && "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --version && sw_vers && echo "${CHANNEL:-chrome}"
}

#   once <check> <file of sums>... -- <command>...     runs the command, unless this check has passed before with exactly these sums
# `lately=60 once ...`: only a pass of the last 60 minutes counts, for what also depends on the day: the network, the load.
# `passed` is the file with all passes, one in a line: check, sum, day and time. Whoever wants a check again deletes its lines.
once() {
  # What a check runs sees these, too. So they have names that publish.sh has none of.
  local once_name=$1 once_mark= once_file once_was; shift
  local once_files=()
  while [ "$1" != -- ]; do once_files+=("$1"); shift; done; shift
  for once_file in "${once_files[@]}"; do [ -s "$once_file" ] || { echo "$once_name: ${once_file##*/} is empty, so a pass can't be remembered."; "$@"; return; }; done
  once_mark=$(cat "${once_files[@]}" | shasum -a 256 | cut -d' ' -f1)
  once_was=$(grep "^$once_name $once_mark " "$passed" 2>/dev/null | tail -1 || true)
  # Both are written so that the later one is also the greater word.
  if [ -n "$once_was" ] && [ -n "${lately:-}" ] && [[ "${once_was#"$once_name $once_mark "}" < "$(date -v-"$lately"M '+%Y-%m-%d %H:%M')" ]]; then once_was=; fi
  if [ ${#once_mark} = 64 ] && [ -n "$once_was" ]; then echo "$once_name: NOT RUN AGAIN. Exactly this page, data and tools passed it on ${once_was#"$once_name $once_mark "}."; return 0; fi
  "$@" || return
  mkdir -p "$(dirname "$passed")" && echo "$once_name $once_mark $(date '+%Y-%m-%d %H:%M')" >> "$passed"
}
