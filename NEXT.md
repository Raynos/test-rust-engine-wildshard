# Next: how to go on with Engine 2

> Written by: Claude, 26 December 2026, the day of releases 45 and 46. For somebody who knows nothing of the work so far:
> a person, or a new Claude. Everything named here is in this repository or in its releases on GitHub.

Engine 2 is a game engine in Rust that runs in the browser and as a Mac app: ten zones from the Wildshard trailer in one
world of 81 x 81 cells, where one flies, walks, rides, swims and meets others. The [README](README.md) says what it is for,
and [docs/architecture.md](docs/architecture.md) how it works.

## 1. Where it stands

| What | State |
|---|---|
| Page | release 61.2, `8e8ee68f`, online since 30 December, 15:06 |
| Mac app | 0.51.1, 471 MB, both chips, not offered for download (section 2) |
| People's server | online since 26 December, 12:02: <https://rust-engine-test.wildshard.io> |
| Proven | 22 of 48 boxes in [docs/DONE.md](docs/DONE.md) |
| Notes and faults | [61.2](docs/release-61.2.md), [61.1](docs/release-61.1.md), [61](docs/release-61.md), [60.9](docs/release-60.9.md), [60.8](docs/release-60.8.md), [60.7](docs/release-60.7.md), [60.6](docs/release-60.6.md), [60.5](docs/release-60.5.md), [60.4](docs/release-60.4.md), [60.3](docs/release-60.3.md), [60.2](docs/release-60.2.md), [60.1](docs/release-60.1.md), [60](docs/release-60.md), [59.1](docs/release-59.1.md), [59](docs/release-59.md), [58.1](docs/release-58.1.md), [58](docs/release-58.md), [57](docs/release-57.md), [56.1](docs/release-56.1.md), [56](docs/release-56.md), [55](docs/release-55.md), [54](docs/release-54.md), [53.5](docs/release-53.5.md), [53.4](docs/release-53.4.md), [53.3](docs/release-53.3.md), [53.2](docs/release-53.2.md), [53.1](docs/release-53.1.md), [53](docs/release-53.md), [52.1](docs/release-52.1.md), [52](docs/release-52.md), [51.3](docs/release-51.3.md), [51.2](docs/release-51.2.md), [51.1](docs/release-51.1.md), [51](docs/release-51.md), [50](docs/release-50.md), [49](docs/release-49.md), [48](docs/release-48.md), [47](docs/release-47.md), [46](docs/release-46.md), [45](docs/release-45.md) |
| **The plan** | [docs/engine-2.6.md](docs/engine-2.6.md): goal, nine objectives, and all that comes after |

The page: <https://raynos.github.io/test-rust-engine-wildshard/>

A box in DONE.md is ticked only when everything its proof asks for was seen, with the numbers beside it. Under each open
box stands what it still needs. Read it before you believe any number, also those below. The names and hours under "Who" and
"When" there are those of the night before 45. Nobody works on these boxes any more until somebody takes one.

### The honest numbers

"M" is a million clocks of the graphics card. At full speed the card does 12.4 M in 8.3 ms, and that is the limit for 120
pictures a second. All at 2938 x 1670 on an M5 Max.

- **120 FPS isn't proven.** Pine Hollow's wood takes 12.44 M with release 48. The slowest corner of the world, cell (34,35), took
  9.96 ms with release 40, and nobody has measured it since at that size. In Chrome the ten-minute flight has never been done.
- **The Mac app isn't smooth either.** Its ten minutes in full screen, 2992 x 1876, missed 2,301 beats of 74,102, 3.1%. In the
  slowest corner it takes 5.14 ms of the card and Chrome 4.65, both at 2560 x 1600 (section 2, "The Mac app").
- **The download is too big.** The ten zone files have 390.7 MB in 44.1 and about 2 MB more in 45 and 46, whose files are the same. The goal is 240. A first
  visit waits for all of it, and since 53.1 nothing lets one in before.
- **The phone:** 49 brings low graphics for it. Trials of them flew on an iPhone 13; the release itself was only tried at a phone's
  size on a Mac, and no Android phone has drawn it ([docs/low.md](docs/low.md)). Standing still after a jump, 15 of 29,184
  views have land that is too coarse, all in Sky Reach (counted, not filmed). After stopping in full flight it is 8 of 96
  views there, and those stay so until one moves.
- **Memory:** two hours have never been flown without our own measuring script, and that script makes memory of its own.
  With it, 44.1 and 45 grow alike. About half of the slow growth, 0.4 MB a minute, has no explanation.
- **More zones than ten:** a world with 32 kinds was flown on 44's page. Before one could fly, the page also loaded 32 MB from
  zones far away. 100 kinds were only opened in software drawing. The cure is written (see 3.1).

## 2. Build, test, run, release

You need a Mac with an Apple chip, Node 24.18, pnpm 10.21, Chrome, Rust through rustup, `wasm-bindgen` 0.2.130 and
`wasm-opt` (`brew install binaryen`).

```sh
git clone https://github.com/Raynos/test-rust-engine-wildshard engine2 && cd engine2
pnpm install
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"   # if Homebrew has a Rust of its own
```

| What | Command |
|---|---|
| Get the world | `node tools/pages/get-world.ts out/world` |
| Build the page | `web/build.sh` |
| Run it | `web/run.sh --data out/world` |
| Rust's tests | `HEROES=$PWD/out/world cargo test --workspace` |
| Rust's hints | `cargo clippy --workspace --all-targets` |
| Kit and zones | `pnpm -r --workspace-concurrency=1 test` |
| The page's tools | `node --test 'tools/pages/*.test.ts'` |
| Mac app | `crates/app/mac/bundle.sh "$PWD/out/world" Wildshard.app` |
| Try a release | `tools/pages/publish.sh dist out/world world --try` |
| Release | the same without `--try` |

One thing here is still open and marked **OPEN**: the app's late pictures.

**Tried on 26 December in an empty clone** of `main`, on a very busy Mac:

- `pnpm install`, `web/build.sh` (7 minutes) and `cargo build --release -p server -p cook` (6 minutes) went through.
- `cargo test --workspace` without `HEROES` is red in three tests of `client`, which ask for the heroes' files. With the fetched
  world as `HEROES` all 347 of that program pass. Cargo stops at the first red program, so what comes after it wasn't run there.
- `get-world.ts`: all 53 files are the same as those online, 3 minutes. That was with 44.1.
- Not run there: clippy, the kit's and the page's tests, the app, and the built page with the fetched world.

`web/run.sh` prints the address, `http://127.0.0.1:8200/`. Two tabs there see each other, because the same program is the
people's server. The page's options stand in [web/README.md](web/README.md).

### The world's files aren't in git

- **Fetch them:** `get-world.ts` takes what is online now out of this repository's release `online-demo`, about 450 MB,
  compares every sum and gives the files their plain names. It needs no login. The page has to be built from a commit whose
  `crates/format` still fits: right after 45 and 46 that is `main`. If the page refuses the world, build the commit that
  the state table above names.
- **Cook one zone:** the README, "Build a zone of your own". It works for the ten as well: `pnpm --dir zones/village build`.
- **Cook a zone for the world,** with its roads, and lay out the world: [tools/world/README.md](tools/world/README.md). After
  a cook come, in this order, the shade file, the pictures of far trees (3.4), the ways and the tables. What each zone still
  wants, and the checks before and after a cook: [docs/next-cook.md](docs/next-cook.md). There is no one command for
  all of it; entry 46 on branch `wip/zones46` has them in order.
- **Music** is made by `tools/music`. `get-world.ts` brings the finished pieces along.

### Other people

[docs/people.md](docs/people.md) has it all. On this Mac: `web/run.sh`, and everybody who opens that address meets. On a
machine of its own: `tools/people/put-up.sh --build <folder>`, then `--send`; then that machine's owner starts it.

- The server lets in only pages with the same `crates/net` and `crates/physics`. So page, app and server always come from
  one commit, and the server goes up right before the page. Only if `node tools/people/release.ts <the release before>` says that
  they fit, the page may go out alone. `publish.sh` asks it too, and wants `--server` if they don't.
- A folder laid out for a release has names like `world-45.ways`. The server looks for `world.ways` and says "no shared
  crates" otherwise: put the four `world.*` files there under both names (46's list has the cure).
- **The public one** is <https://rust-engine-test.wildshard.io>, with its line at `wss://rust-engine-test.wildshard.io/live`. It
  hands out the page and the files itself, and lets in only that page and the Mac app. The address is on since
  26 December, 12:02.

### The Mac app

[docs/mac-app.md](docs/mac-app.md). `crates/app` has a Cargo workspace of its own, so the commands above don't test it:
`cargo test --release --manifest-path crates/app/Cargo.toml`. 45's app is build `c681597`, two commits
after `2e485a4f`, and `main` has them. Without them the app knows no server but one on its own Mac, and its picture can freeze for good in a window,
and then it doesn't quit either: two threads each waited for a lock that the other one held.

- **To build it** with the public people's server:

  ```sh
  PEOPLE_SERVER=wss://rust-engine-test.wildshard.io/live RELEASE="45 (2e485a4f)" \
    crates/app/mac/bundle.sh "$PWD/out/world" Wildshard.app 0.45.0
  ```

  Without `PEOPLE_SERVER` it looks for a server only on its own Mac, port 8200. If the music lies elsewhere than in the world's
  folder, `MUSIC=<folder>` names it; without any the app is silent.
- **Tried on this build,** all without a window: 200,000 beats of a screen against a drawing thread, which hung before; four
  ways of quitting, each gone within a second with its place kept; it remembers after being killed; with the network blocked it
  starts from its own world, one place in each of the ten zones; every zone plays its own music (compared, not listened to); all
  nine heroes stand whole on the ground. Its 40 tests pass, and those of `stand` and `client`.
- **Tried on the build before it only** (`fc329ca`): a missing or silent server doesn't hold it up, and the 20 inhabitants come.
- **Seen in a real window,** 26 December, 07:19 to 07:34, on one M5 Max: it opens in front with its icon in the Dock, quits
  within 0.09 s, stands where one stood, and goes to full screen and back twice. It flew ten minutes in full screen without
  freezing.
- **OPEN: two misses in that window.**
  1. *Late pictures:* 3.1% of the beats got none, 41.7 ms at the longest. Only the first 40 late moments are written down: 3 beats
     in the first 60 s along roads, then 42 in 1.7 s while the camera rose at Sky Reach's edge. For about three in four of all
     misses the card still had the pictures before; for the rest the app began none, and nobody knows why. So first let `shown`
     (`crates/app/src/screen.rs`, `take(40)`) write down every late moment, with its place and whether the card had room, and
     write down beside it what other programs take. Then fly again.
  2. *Slower than Chrome:* 10% more of the card in the slowest corner. Nobody has looked for the cause.
- **Not tried:** meeting somebody over the internet, any other Mac, and notarisation by Apple. It is signed only for the
  Mac that made it and isn't offered for download: without a Developer ID macOS warns everybody else. With one, put `SIGN="Developer ID Application:
  ..."` before the same command.
- **Traps:** macOS lets only one Wildshard run at a time. `--hidden`, `--ghost` and `--seen` all make a window; a run without one is
  `--play "STEPS"` alone. Such a run hears no beats of a screen, so it can't show faults between the screen's thread and the
  drawing thread, and no late pictures. Nor does the system's "quit" reach it. The first pictures after a start are always late:
  while the world loads, only one at a time goes to the card. So begin to count after that.

### A release

1. Everything is committed. Page, tables, app and server come from that one commit.
2. `node tools/pages/names.ts note <data online now> <its release> <its page's commit>`. The names of the world's files
   follow from it: whatever has the bytes of the release online keeps its name, and all else is called after what is in it.
   After a change in `web/loading.js` also run `cargo test --release -p client --lib`: the client's tests read that file, and the page
   tests alone don't see when the two disagree. In 50 one test was red for it.
   Before the page is built, run `tools/app/builds.sh`: the Mac app has to compile from the same commit. 50 went online without its
   app, because that was only tried when the page was frozen. `publish.sh` stops at it too.
3. Write `docs/release-NN.md`. Its numbers have to be measured on the final files.
4. `web/build.sh`, make the tables with that build, then `publish.sh ... --try`. It runs all checks in three browsers and
   uploads nothing. It wants turns at the graphics card. If it says WORSE, make the release lighter, or ask Jake: nobody
   else may write `--jake`. What was measured stays in `out/worse`, so a second try doesn't measure the same again.
5. The same without `--try`. It fills the release `online-demo` and starts the workflow that puts the page online.

**To go back to the release before:** `tools/pages/go-back.sh online-44.1 --try`, then without `--try`. It compares every sum with
what is online, puts back what differs, takes away what is new, and starts the workflow. With `--try` it only says
what it would do. It has never been needed for real.

**Before each release, put what is online into a release of its own first,** named `online-` and its number. A new release puts
its changed zone files over the old ones under the same names, so without that copy there is no quick way back.

## 3. What to do next, in this order

The goal of 46: the wood under 8.3 ms, land that is always sharp, one sea for all, nobody caught.

### 3.1 The page's cures that are written

- **Why:** land stays coarse after a flight; a page that gave up downloads 214 to 330 MB more; before one can fly, things come
  from zones that nobody sees.
- **Branch:** `wip/next46`. It holds `let46`, `giveup46` and `outside46`.
- **Proven:** the three together were never tested as a whole. Sharp land alone: 489 tests; in Sky Reach's hard views on a
  phone at least 0.529 of the distances after letting go, before as little as 0.103, and nothing moves after 11 s. Giving up, drawn
  in software: 0.0 MB come after the message.
- **Missing:** for sharp land 10 of the 14 jobs that count all views. For giving up: in flight, and in Safari's engine. For things
  from far zones any run on a real page.
- **Known price:** in one view, setting off again, 7 near pieces come late instead of 3, by at most 2.7 pixels for at most 9
  pictures. One pair of still pictures shows no difference.
- **First:** `git merge origin/wip/next46 && cargo test --workspace`
- **Trap:** don't take the easy way of branch `slide45` for sharp land: in a small pool the detail went round and round.

Then, on top and each with its own tests:

- **`wip/hero-ahead`:** on a slow line the hero of a zone comes late, because their file shares the line with about 100 pieces of
  land. At 10 Mbit/s 2 of 15 changes came 3.0 and 2.3 s late. The branch fetches the file of the zone ahead first and lets finer
  land wait for up to 5 s. Its 345 tests of `client` passed before `main` was merged in; the whole suite after that was never
  finished. **Missing** is what decides: flights at the graphics card with and without it, 12 borders for each page. Yes only if no hero comes later than 1 s, no more land is missing and the land looks
  alike. It touches `fetcher.rs`, as `next46` does, so test it again after that merge. The flights, part 0 and then part 1, each
  under five minutes:

  ```sh
  WITH=<page> WITHOUT=<page> CELLS=<world> OUT=<folder> node tools/pages/heroahead.ts 0
  ```
- **`wip/frametable`:** the page's record of its pictures takes 1.4 MB instead of 26. 455 Rust tests and 65 of the page pass. It can
  go in at any time. Missing: the page on the card, and two hours in one go. First: `web/build.sh && node tools/pages/kept.ts dist`.
- **`wip/fartrees-one`:** see 3.4.

### 3.2 The download is slow

- **Why:** Jake finds it slow, and it is the first thing that anybody sees.
- **Known since 26 December,** one Mac's Wi-Fi (2.4 GHz), other work on the same line, so these are rough:
  - A whole first visit from GitHub took 94 s. The bytes at the line's best speed need 59 of them.
  - It asks 3,283 times for zone data, half of the answers 16 KB or less, all on one HTTP/2 connection. An older note here said
    615 requests; that was wrong.
  - **The page's own fault:** while anything small is wanted it loads nothing ahead, and the line runs half empty.
  - Bigger pieces are faster: 256 KB 2.0 MB/s, 1 MB 3.0, whole packs 4.3 (three turns each). More connections aren't clearly so.
  - Unpacking and the disk aren't the limit: without a limit on the line all of it is here in 7.3 s.
- **In work:** the line is kept full beside the small wanted pieces. On a steady line of 50 Mbit/s with 300 ms, one visit each, all
  was here after 69 s instead of 118; the bytes alone need 67. Not on main yet.
- **Where the files lie,** measured in turns with one file: Cloudflare's storage (R2) isn't faster than GitHub, 3.2 against
  3.1 MB/s on six connections. It is faster than our own server, 4.1 against 3.3, with the first byte after 0.15 s instead of 0.8.
  So GitHub's page stays as it is, and the page with people is to get its zone files from a bucket of its own,
  `rust-test-engine`. Its files must end in `.bin`: Cloudflare keeps that ending at its edge without a rule.
- **Trap:** a slow line, a busy Mac and a slow page look the same on the loading screen. Measure in turns only.

### 3.3 One cook for 46: Pine Hollow, Cratefall, Driftwood

- **Why:** the three wait for things that only the cook can give, and every cook of a zone is a new download for everybody. So
  all of it goes into one cook.
- **Branches:** `wip/zones46` is the source of all three: the cook, the sea, Cratefall's edge, Pine Hollow. `wip/zones46-clefts` is
  the same with Pine Hollow's clefts closed. `wip/blades46` and `wip/whole46` have the far plants and must still be merged into
  `zones46`; `wip/plants46` shows how the conflicts were solved, but it stands on an older `zones46` and was never built.
- **How:** entry 46 of `docs/next-cook.md` on `zones46` has every command, what goes in and the checks for each zone. Pine Hollow's
  cook takes 4 minutes, its small file, shade and world 20 more, on a busy Mac.
- **Proven:** on the cook's branch before the merge 98 of its 99 library tests; the last one is mended, but hasn't run since. A
  world file of ten zones cooks. **Not tested:** `zones46` as a whole. It was never built, and nothing has been cooked from it. An earlier
  trial of Pine Hollow without the clefts has no black shards and sun on its river bank.
- **Waits for:** Cratefall for nothing, so it goes first. Pine Hollow for the clefts, or cook it without them. Driftwood goes
  online only with 46's page.
- **Before the far plants go in:** the broad blades come too early, at about 20 m, and look coarse there. Try `SOONEST` in
  `crates/cook/src/fields.rs` at about 1.8 instead of 1.25. In the shade of trees the far grass is nearly black. Their price is
  missing too: at most 0.2 M in Pine Hollow and Cratefall, 0.3 M in the Village.
- **Also in it, without a cook:** what stands far away for a zone that isn't loaded is one closed hill, not triangles in the air
  (entry 47). It needs its price, a film over three borders and one line in the page.
- **First:** `git switch -c cook origin/wip/zones46 && cargo test --release -p format -p cook`
- **Trap:** freeze the source before the first cook. A change of the cook after that means all three again.

### 3.4 Pine Hollow's wood under 8.3 ms

- **Why:** it is too slow for 120 pictures a second, and the ten-minute flight waits for it.
- **Branches:** the cut needles are in `wip/zones46` and need the zone's cook (3.3). Far trees as pictures: `wip/fartrees-one`,
  for the page.
- **On `main` already:** cheaper texts for ground and rock. 0.7 M less on the forest floor, 0.9 to 1.5 M at the cliff, the same
  picture, measured on one busy Mac. They come with the zone's next file.
- **Proven, at one place:** needles 12.86 to 12.33 M; far trees 12.78 to 12.08 M, three pairs.
- **Tests of the far trees:** 598 of `gpu`, `client` and `stream` pass. The last few of `stream`, the page's and the cook's haven't
  run since `main` was merged in.
- **Missing:** both together. Measured once on a busy Mac: today 13.22 and 13.57 M, needles 12.59, 13.27 and 12.49, both
  12.53. So both are cheaper than today, but nobody knows yet whether 12.4 is reached. Then films from the side at 20 and
  100 m/s, views from above, and two more places in the wood.
- **First, after the zone's cook,** and again after every later one:

  ```sh
  cargo run --release -p cook -- trees out/world/pine-hollow.wshard out/world/pine-hollow.trees
  cargo run --release -p client --bin tables -- out/world/world.wsworld
  cargo run --release -p client --bin tables -- check out/world/world.wsworld
  web/build.sh
  node tools/treefilm/film.ts dist out/world out/treefilm/with            # has never run
  node tools/treefilm/film.ts dist out/world out/treefilm/without '&trees=0'
  python3 tools/treefilm/jumps.py out/treefilm/without/film out/treefilm/with/film out/treefilm/jumps.png
  ```

  An older form showed yellow dots on far trees; no film has shown yet that they are gone. Measure the price with
  `wip/still-tools`: `tools/still/price.ts`, place `wood`.
- **Trap:** never add two savings up; measure today, one and both in one turn on a quiet Mac. Two things were tried and are
  out: leaving needles away (the trunks stand bare), and near boughs that hide what is behind (0.2 M dearer).

### 3.5 Driftwood's sea, Cratefall's edge, and nobody caught

- **Why:** every tab has waves of its own; a diver can get caught under the shore; Cratefall's rocks at the edge are torn, and
  people walk into them; some ladders hold on to people.
- **Branches:** the sea and the rocks are in `wip/zones46`, ducking and ladders in `wip/ducking-46`.
- **Proven for the sea** (`wip/end46`): 586 Rust tests and the kit's 148 pass. The cook leaves no crack in eight of ten zones;
  Cratefall keeps 9, up to 0.08 mm, Sky Reach 451, up to 1.1 mm. On 45's file 7 of 6,000 divers get caught by the Trench. **Not
  proven:** that nobody does on the new land. The test is there, `dives` in `crates/physics/examples`, but wasn't finished.
- **Proven for walking.** Ducking: 600 walks in each of ten zones, nobody goes through anything. Ladders and walls: on all 28
  nobody hangs or goes round and round any more, before it was 274 and 843 tries. Rocks: on the zone without a cook 1,440
  walks at each of the two bad places, nobody through anything and nobody inside a rock.
- **Missing:** `ducking-46` passes the 264 tests of `physics` and `format`, but page and server weren't built with it.
  Cratefall's cook, and then all of it again on the cooked file, with a film along the north edge near (-235, 30), where rocks lie
  less than 1 mm apart. The 28 ladders and walls filmed on the page. Two tabs with the same wave.
- **First:** merge `ducking-46`, then `cargo test --release --workspace`. Then Cratefall's cook, as entry 46 says.
- **Pine Hollow's clefts, not finished** (`wip/zones46-clefts`): between and under the cliffs one can slip into gaps and not get
  out. Stone that isn't drawn closes them. At 290 places 78 of 1,602 people are held instead of about 660 of 1,770, but that is
  one order of the triangles, and the bar asks for three. Three places got worse, and the walker's price isn't measured.
  The worst spot is a cave at (-168.2, 32.3, -87.3): 23 of 26 never got out. Idea, not tried: one solid, drawn rock in its mouth.
  Next: `python3 zones/pine-hollow/tools/clefts/count.py ONLINE.wshard NEW places --orders 3`, then the same with `traps`, then
  `steps` on a quiet Mac. The script has never run from end to end. Until it says yes, Pine Hollow is cooked without the clefts.
- **The way out of the Deep, half proven** (`wip/deep-way-out`, on release 41's code): under Driftwood's sea one can fall into
  the Deep, and only F leads out. On this branch risers and the root lift carry people up, and a hollow without a way out lets go after 4 s.
  All of 675 people came up. The other half of the count and its counter-check haven't run.
- **Trap:** ducking goes in only together with Cratefall's new file: people walk through its torn rock while they duck. And a
  zone built without a cook has no road round it, so walkers fall at its edge: the example `roadside` in `crates/physics`, on
  `ducking-46`, puts the road there.

### 3.6 The Village like its trailer

- **Why:** the Village has to look like the trailer, and its new flowers and leaves make its file 8 to 11 MB larger.
- **Branch:** `wip/village-46`, `2f327694f1a5c5465b6962cf3608b6f2f99a9357`. For 46 only `01d7982a` of it: the clouds' shade, earth
  between the blades of thin lawns, paler straw, waves of wind in grass and corn, fuller tufts, dark soil in the beds, and a
  firm edge to the gravel.
- **What still differs, in the order one sees it:** the tall meadow, the grass from 15 m on, thin lawns and the path's edge,
  leaves, wheat, beds, shade by the fences, birds and smoke. Each stands in 46's list, "The Village beside the trailer".
- **Proven:** it merges cleanly. Only the clouds' shade was ever drawn by the page.
- **Missing:** how `01d7982a` looks and flickers, and its price, at most 0.3 M for all that is new. Flowers and leaves wait for
  something that saves at least 8 MB in this zone's download.
- **First:** a trial of `01d7982a` lies cooked on Jake's Mac only, in `out/village-trailer/world-n5`. Elsewhere cook the zone
  from that commit first. Then, from the root of the repository:

  ```sh
  O=$PWD/out/village-trailer; export CARD_LINE=$PWD/out/flight/running
  git worktree add --detach ../engine2-village origin/wip/village-46 && cd ../engine2-village
  node tools/flight/trailer.ts page $O/page-44.1 $O/world-n5 n5 $O    # films it; has never run to its end
  node tools/flight/trailer.ts sheet $O film 45 n5                    # lays it beside the trailer
  ```
- **Trap:** don't merge the tip of the branch. Our tall meadow ends in an edge at 35 m; its cure is `wip/blades46`, because
  the page's own way costs 0.8 M.

### 3.7 Light in the other zones

- **Why:** Nalati's light is ready and only came too late for 45, and at night the neighbours of Glowfen are as bright as at noon.
- **Branch:** `wip/nalati45`, `82e2eaa543d1f88fb719baad3de02522473e40b5`. A zone gets the light by `zone.look({ ... })` in
  its own `zone.ts`; what stands in `zone.tryLook({ ... })` only shows with `?looks=1`, on a page that is built here. Then `wshard traits`
  and `tables`: no zone has to be cooked or loaded again for it.
- **Proven:** Nalati on 45's files: 0.17 M more at the start, 0.29 M in the west (0.3 are allowed), no more late pictures.
- **Missing:** the same on 46's page. Brasscap and Driftwood look right with it, but on foot too many pictures come late.
- **First:** `git cherry-pick eefa28757b39c480e644221ef0f3b8dd9abb4af8`
- **Trap:** make the moving shadows cheaper before the next zone gets them: read them less far when one goes fast.

### 3.8 The proofs that only need a quiet Mac

| Proof | With | Takes |
|---|---|---|
| The slowest corner | `wip/still-tools` | nobody knows |
| Memory over two hours | `wip/memory-run` | 2 h 5 min |
| 32 kinds of zones | `wip/kinds46` | about 40 min |
| No jumps, ten zones | `tools/flight` | five turns of 5 min |
| 100 kinds of zones | `wip/hundred-kinds` | not known |

- **The slowest corner,** cell (34,35), has to come down to 7.0 ms on two quiet runs. It took 9.96 ms with release 40 and wasn't
  measured since, so the first run only says how much is missing.
- **Memory:** `node tools/memory/two-hours.ts <built page> <world> <folder>`, then `node tools/memory/judge.ts <folder>`. First
  once with `TRIAL=1`: it has never run through. It passes if the line through minutes 40 to 120 rises by at most 0.1 MB a
  minute in the Village and in Sky Reach, and if a leak of 0.3 put in on purpose is found.
- **32 kinds:** `node tools/zonegen/kinds.ts --kinds 9,32`, then `node flight.ts kinds <built page> --only 9,32` in
  `tools/flight`. Red on 44's page: 32 MB came from outside before one could fly. The graphics card's memory differed by 16 %
  between two flights over the same world, so it needs a quiet Mac and says nothing yet. Fly it on `next46`.
- **First visits, two pages side by side:** `tools/flight/first.ts` on `wip/kinds46`. Its rule is tested, but in software drawing the
  real world never got ready in 15 minutes on a busy Mac. So nobody has seen it work.
- **100 kinds:** `wip/hundred-kinds` keeps the memory the same whatever the number of kinds, 933 tests on an older `main`. Merging it
  gives conflicts in ten files. Two need thought: the sea's clock and its sea of cloud use the same free numbers of the frame,
  and both sides load winds and lifts in their own way. If today's page doesn't go over its memory with 100 kinds, the
  branch isn't needed.
- **Trap:** the `tables` program has to come from the same commit as the page.

### 3.9 People meet on the public page

- **Decided by Jake on 26 December:** GitHub's page stays without people and gets a clear button, "Play with others", that
  leads to <https://rust-engine-test.wildshard.io>. The server keeps letting in only its own page and the Mac app.
- **Built,** and tried in Chrome and in Safari's engine at a computer's and a phone's size: the button in the menu, on GitHub's
  page only. It comes with release 46.
- **Seen on 26 December** at that address, from one Mac: tabs and the Mac app have each other (DONE.md, "Online for everyone").
  Missing: two people on two networks.
- **Trap:** each release has to go to both pages, for the server only lets in a page built from the same source.

### 3.10 A smaller world

- **Decided by Jake on 26 December:** the size is "enough for now". No zone changes its look to get smaller. What stays open is
  what nobody can see: about 360 MB is possible that way.
- **First:** find out what takes the room in the four largest files: Sky Reach 70 MB, Cratefall 63, Brasscap 47, Signal Dunes 42.
- **Trap:** if the 240 MB come back one day, every pair of pictures goes to Jake before the file goes in.

### 3.11 Windows PCs and Intel Macs

They read BC7 and not ASTC. The loaders now make BC7 from the same files, so the download stays the same
(`crates/format/src/coder/bc7.rs`). On such cards the canvas also follows the speed (`crates/client/src/canvas.rs`),
and the Mac app has a part for Intel. It should work, but it was only tried on an Apple chip that did as if
(`?lacks=`). Missing: the first real try, see [docs/try-on-a-pc.md](docs/try-on-a-pc.md), and then the prices.
A second hurdle is memory, see 3.12.

### 3.12 Five gigabytes

Release 45 in Chrome on an M5 Max, 3456 x 2234, a minute after all had loaded: 3.8 GB in Chrome's graphics process,
and the page takes about 1.3 GB beside it. The goal of 22 December was 1.5 GB for all.

- **Our fixed buffers: 1,375 MB** (MIDDLE 964, SMALL 692): shapes 805, textures 268, triangle list 164, tables 138.
- **About 1.2 GB** is very likely the corners of the triangles: each hands 144 bytes from the vertex to the pixel step
  (`Varying` in `entry.wgsl`), and Apple's chips keep them until the picture is done. Handing on two numbers would take
  about a tenth by calculation. An early try with 48 to 50 bytes took 113 to 868 MB less in five of six places.
- **Not split up yet:** 1.0 GB of other graphics memory, and the page's own 1.3 GB.
- Until 53 no release was ever stopped for its weight. Each was weighed, and each time a new limit let it through. Now
  `publish.sh` says no by itself if a release is worse than the one online in memory, download or cost of a picture, at three
  places; a missing number is a no too. Only Jake's own sentence opens it (`--jake`, `--notes`), and it goes into the notes.

### 3.13 Pictures that hold numbers

**A rule for all zones,** since release 48. The cook follows each picture through the shaders. It names every one whose texels are
multiplied into metres, compared or subtracted, and that isn't marked `exact`. Brasscap's street had such a picture: a photo's
packing blurred the road's height, and dark bands lay on it. Brasscap's river bed, Cratefall, Driftwood, Nalati and Signal Dunes
still have some; there they do no harm that we have seen. The kit refuses whole numbers over 2,048 at the corners of triangles,
since the file stores half floats, which skip some from there on.

### 3.14 After release 49

- **An Android phone.** Low graphics are in, and nobody has seen them on one. [docs/low.md](docs/low.md) says what we would like to know
- **Something far rests in two states.** The page of 48, on the same files with clock and wind held, now and then draws one far piece
  differently though everything is loaded: a far rock seen from Sky Reach (0.45 % of the dots), far trees and red leaves seen from the
  Village (1.45 %). Each time its other picture is the same as 49's. With middle pools flat ovals on the ground of Signal Dunes
  sometimes have another tone: a dozen once in 48 (4.39 %), two once in 49 (1.41 %), and none in ten other pictures of both. The Mac was
  busy. Nobody has looked for the cause
- **Shadow edges in Signal Dunes don't rest on a busy Mac.** The same page drawn twice differed there by up to 0.02 %, once 49 and 48 by
  0.03 %, and the picture gate allows 0.01 %. By eye nothing is seen of it
- **Three single places in Pine Hollow hold whoever gets there,** in 48 as in 49: one gets on and not off by walking or jumping, and
  mostly the game puts one back by itself. 110.61, 100.46, 18.58; -26.84, 223.85, 3.06; -11.21, -63.60, -145.29. F isn't tried
- **A change of graphics on iPhones without stopping the engine first.** Today the old page stops its engine before it goes, and Safari
  once ended it meanwhile. Straight to `fresh.html` it took 10 to 15 s from the click to the picture on an iPhone 13 when somebody changed
  early, so it isn't in. The new page did get a process of its own, but the old one drew on for 8 to 12 s after the click while its
  loaders went on. Which of the two holds the change up isn't known. To try: the loaders stop at the click, `fresh.html` may be kept for
  a minute, and the shaders' helper ends itself first. Branch `noleave49`
- **The page that grows without end on an iPhone, and then High back there.** In High it came once in ten late visits, 33 MB a second until
  iOS ended the page, so 49 doesn't offer High on iPhones and iPads. Low showed it once in 166 visits, 16 MB a second for at least 20 s.
  The cause isn't known. The numbers would fit if about every second picture of the canvas were kept. Seven other visits in High took
  896 to 934 MB of the 1,536 a page may have
- **One report "stuck" from each visit in High on an iPhone.** Questions to the loader stay open for 3 s and more. Nothing of it was seen
  in the picture, and nobody knows yet why
- **A first visit on the real line.** The new way to load has its numbers from a simulated one only
- **The Mac app compiles by itself,** outside the workspace. No test of the workspace sees when a change breaks it, so `tools/app/builds.sh` does, and `publish.sh` runs it

## 4. Open branches

**Since 29 December the repository has only `main`.** Every old branch named in this file (`wip/…` and the others) lies in one git
bundle on the Mac where Engine 2 is made, `all.bundle`, with the list of its names beside it; it is not on GitHub.

Their names there begin with `wip/`. [docs/release-46-list.md](docs/release-46-list.md) has the details of most.

**Merge, in this order**

| Branch | What | Still needs |
|---|---|---|
| `next46` | sharp land, giving up, nothing from outside | 3.1 |
| `hero-ahead` | nobody waits for a hero's body | flights at the card |
| `frametable` | the page's record takes 1.4 MB, not 26 | the page on the card |
| `fits46` | test servers stop if world and zones differ | its tests |
| `newcomer46` | the kit's README; last commit after `whole46` | a reader |
| `fartrees-one` | far trees as pictures | films, 3.4 |
| `pipes46` | tries every pipeline without a card | after `fartrees-one` |
| `zones46` | cook, sea, Cratefall's edge, Pine Hollow | 3.3 |
| `blades46` | far tufts end in broad blades | into `zones46`, look, price |
| `whole46` | a zone says how far a field stands whole | the same |
| `zones46-clefts` | the same with Pine Hollow's clefts closed | counts, 3.5 |
| `ducking-46` | ducking, ladders | Cratefall's new file |
| `mac-app` | app of 45: internet, freeze cured | late pictures, section 2 |
| `nalati45` | Nalati's light | price on 46 |
| `nalati-placed` | its targets, flags and sheep | price, cook |
| `nalati-cure` | its cliffs are rock from both sides | cook |
| `rail-cure` | Mossgate's root-lift: no standing outside | cook, a ride |
| `hides-tool` | finds what a shader hides by distance | after the cook |
| `app-script` | one script makes a release's app | pass on `PEOPLE_SERVER` |

Of `nalati-cure`, `rail-cure` and `hides-tool` take only the last commit, with `git cherry-pick`. One cure has no branch: in
`zones/nalati/zone.ts` the eagle crag's third strip gets the width .8 in place of 1.2, so its climbing wall ends before the
ledge beside it. Count that wall again with the example `circles` in `crates/physics`.

**Tools, whenever you need them:** `memory-run`, `kinds46`, `still-tools`, `crowd-cost` (what 200 other players cost).

**Finish first**

| Branch | What | Still needs |
|---|---|---|
| `hundred-kinds` | the same memory with any number of kinds | merge, 3.8 |
| `deep-way-out` | people come up out of the Deep | onto main, 3.5 |
| `village-46` | the trailer's flowers and leaves | 8 MB, 3.6 |
| `cracks45` | far rock keeps its cracks | 0.87 M at the pool |
| `stillmap` | the small map rests | does it save a picture? |
| `sky-noise` | noise in shaders stops at its last layer | pictures, price |
| `small-sky` | the smooth sky from a small picture | onto main, price |
| `meadows` | how far two meadows stand whole | its numbers into `whole46` |

**Already in others, only for looking things up:** `let46`, `giveup46` (in `next46`); `cook46`, `sun46`, `sea46`, `end46`,
`crate-squeeze`, `far-hill` (in `zones46`); `cards46` (in `blades46`); `plants46`,
`sprays-final`, `pinesun46`, `pine46`, `exact46`, `village-46-leaves-by-the-way`.

**Drop:** `hiders-trial`. `trace46` is a trial too: entry 48 on `zones46` says what it is for. The other branches at origin are
older copies, named after the folder they came from. Nobody has gone through them one by one, so look before you delete any.

## 5. What Jake decided, and what waits

Decided on 26 December, midday:

- **The ten pairs of pictures,** zone beside original: all ten pass.
- **The download's size** is enough for now (3.10). Its speed isn't (3.2).
- **Nine Dragon** comes from its V2, not from the nine stacked levels of V1, as one file under 150 MB.
- **The ten-minute flight at 120 FPS** in a visible Chrome window: yes, once Pine Hollow's wood is fast enough (3.4), and announced
  before the window opens. Nothing else may run on the Mac then.
- **A real iPhone:** not needed for a release. Trials of the low graphics flew on an iPhone 13. No release was tried on one, and
  nobody may say so.
- **The Mac app** is for Jake alone, so it needs no signing key.
- **Older pictures of the original rooms and of the trailer:** taken out of the repo. The history isn't rewritten.
- **GitHub's page** gets a button to the page with people (3.9).

Nothing waits for Jake now but the yes that comes with the window.

## 6. Rules learned the hard way

- **One commit for all.** Page, `tables`, app and server come from the same commit. Mixed ones refuse each other, or worse,
  nearly work.
- **Never a mixed world folder.** Files of two releases in one folder, or names with `-45` beside plain ones, open wrong
  zones without an error. A new folder for each world.
- **A build folder for each copy of the source.** Two that share a `CARGO_TARGET_DIR` get each other's old parts.
- **Prices in clocks, not milliseconds.** The card slows down when it has little to do, so milliseconds lie. Measure old, new,
  new, old in turns, with the same detail on both sides, and say how busy the Mac was.
- **One at a time at the graphics card.** Every tool that draws waits for its turn through `takeTurn` in
  `tools/flight/src/steps.ts`. Going past the line spoils somebody else's numbers without a sign.
- **Every check has to have been red once.** Put the fault in on purpose, see it red, then believe the green.
- **Say how many you looked at:** places, zones, and whether a visit was really a first one. Most wrong yeses came from too
  few looks.
- **Our own tools change what they measure.** A script that asks the page for numbers twice a second made most of the
  memory that we took for a leak.
- **What came right in a test of the source can be wrong in the cooked file.** Look at the file that goes online.
- **After the last hour things are only taken out of a release,** never put in.
- **The repository is public.** What stays out: Pine Hollow's room pictures and models, new pictures of the original rooms and
  of the trailer, and sound files. Older ones that are there already: see 5.
- **Test in browsers without a window and muted.**
