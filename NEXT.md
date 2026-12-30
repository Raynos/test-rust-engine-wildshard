# Next: how to go on with Engine 2

> Written by: Claude, 30 December 2026, in the afternoon, when the work was stopped on purpose at a good point. For somebody who
> knows nothing of the work so far: a person, or a new Claude. The older form of this file, for release 46, is in git's history.

Engine 2 is a game engine in Rust that runs in the browser: 27 kinds of zones from the Wildshard trailer in one world of 81 x 81
cells, where one flies, walks, rides, swims and meets others. The [README](README.md) says what it is for, and
[docs/architecture.md](docs/architecture.md) how it works.

**There is only `main`.** No other branches, no worktrees, no open pull requests. What is half done lies on `main` behind a switch that
is off. What could not lie there stands in section 5, in words.

## 1. Where it stands

| What | State |
|---|---|
| Page | release 61.3, `6a6c0c0d`, with a loading screen that tells the truth |
| With people | <https://rust-engine-test.wildshard.io> |
| Without | <https://raynos.github.io/test-rust-engine-wildshard/> |
| Engine 2.6 | 47 of 54 rows done, [docs/engine-2.6.md](docs/engine-2.6.md) |
| Engine 2.7 | 27 of 44 rows done, [docs/engine-2.7.md](docs/engine-2.7.md) |
| Known faults | [docs/release-61.3.md](docs/release-61.3.md) |

**Not reached, plainly:** 1,450 MB of graphics memory (online takes 3,262 in the Village and 3,502 on the way to the market), 120 FPS
at the Night Market (about 56), and the full city on computers with less than 8 GB.

## 2. What comes first, in this order

### 2.1 The loading screen tells the truth: online with 61.3

Jake asked for it on 30 December. All 27 zones stand there with their sizes, in two groups: needed before one can play, and what comes when one
goes there. In a first visit with an empty store it said 526.4 MB on a computer and 529.1 came; on a phone 517.6 and 518.8.

- **Still to do:** the total starts with a "+" and grows a little while it loads, because what the picture wants of the city is only known on the way.
- **On `main`, not online yet:** two small faults that an iPhone 13 showed with 61.3. The number stopped at 486 of 490 MB, because it counted three files
  that only a page without the people's server loads; and the list had shorter names than the menu. It goes out with the next page. Then one more look
  on the iPhone: the number has to reach its end.
- **Where:** `web/loading.js`, `crates/client/src/order.rs`, `crates/client/src/tally.rs`.
- **Found on 30 December, open:** in a run of all page tests at once, one test of `tools/pages/inside.test.ts` (Reddit on Android) ran into its 63 s, and then the file never
  ended, so the whole run stood still. Alone it is green, 49 of 49. Done when a test that runs out of time closes its browser and the file ends red.

### 2.2 A zone that isn't loaded yet is beamed into the world

Jake's decision of 30 December, a new row of Engine 2.6: "This stuff is fundamentally core to the experience." All of Jake's words, and our
proposal beside them, stand in [docs/engine-2.6.md](docs/engine-2.6.md), "The barrier". In short:

- **Nobody gets into a zone that isn't completely downloaded and loaded.** A full barrier stands at its edge, on foot, on the board and flying.
- **Behind it the zone is beamed into the world, from 0 to 100 %,** on the zone's cheap far view. It must be magical, never an error or a grey box.
- **The plan is written:** [docs/barrier-plan.md](docs/barrier-plan.md), eight steps and before them an audit of all that loads. Jake has
  answered all five questions (chapter B10): none of the looks; phones load nothing ahead, the city neither; no "Go in as it is" button, it keeps trying by itself and says so;
  only the Village is a fractured original for now; a jump lands on the road in front of the zone.
- **Three findings of the audit, read in the code, that hurt today:** a jump by the map lets go after 10 s once the nearest 30 m stand; the city only starts to load
  1.1 km before it; and "N MB to come" counts all the zones around, and its bar can jump back.
- **The first three looks are refused.** Jake saw them on 30 December, a model of light, broken panes of glass and a curtain of light: "all three are bad". Don't build
  them and don't polish them.
- **What Jake wants instead:** an animation that builds the zone, from its four corners to its centre, with a hologram or a loading animation in the centre until the
  real zone gets there. All of Jake's words stand in [docs/engine-2.6.md](docs/engine-2.6.md).
- **First step, when Jake wants to go on:** interactive three.js prototypes, clean room, in which a whole zone is beamed into existence from one far-view file under 1 MB, Brasscap first. No more pictures, Jake
  called them slop. Jake tries the prototypes and picks, then it is built into the engine. Besides that, the jump into the city on a real iPhone with nothing stored (2.3).
- **Look first at:** `crates/client/src/order.rs` (what is still to come of the zones around), the ground that is still loading in the walker, the
  map's jump, and how a zone is drawn from afar.
- **Done when** a test on foot, by board, flying and by jump into each of the 27 kinds, on a line made slow on purpose, never stands in a zone with
  a piece missing, and gets in by itself as soon as all is there; and when flying past costs no memory and no FPS, on phones too.

### 2.3 The way into Nine Dragon City on a phone

Jake on 30 December, after going there on a phone: "when i went there on the phone i had a really bad download/loading experience".

- **Known:** the phones' city is a file of about 44 MB that only starts to load when one comes near or jumps there. One stands before a still
  picture meanwhile, and the page says too little about it.
- **Measured once, the good case** (61.2, a real iPhone 13, Wi-Fi, a jump by the map, the city already stored on the phone): the city's first picture after
  3.5 s, sharp after 5.4 s. Only 2.3 of the 388 MB of files around that place came over the line. 18 FPS in the first second, then 48 to 55.
  8 shaders were made meanwhile, and the page says nothing about them.
- **Not measured, and probably what Jake met:** the same with nothing stored, or over mobile data. Then all of it has to come first.
- **Also seen:** the still picture shows the lively market, but somebody who flies is set down in the air above the tapped point, that time 39 m up over bare
  blocks without people. A jump into the city should end where its picture was taken.
- **First measure the bad case** on a real iPhone, over ordinary mobile data and over Wi-Fi, from the jump until the city stands sharp: seconds, MB, what
  one sees at each moment, how many shaders wait, and what the page says.
- **Then mend it:** a clear progress with MB as on the first loading screen; what stands around the arrival first; the shaders made ahead.
- **Done when** the page says at every moment what it waits for and how much is left, and the way in is measurably shorter than before.

### 2.4 Whoever hangs on the hoverboard gets free: online with 61.3

Beside Sky Reach's floating rocks one could hang, on the board and on foot. Counted 20 s after the last key: of 352 rides 4 still stay down, before it
was 86; of 352 people on foot 20, before 68. For those the map (M) is the way out. The next cook of Sky Reach (2.8) closes more of the places.

### 2.5 The lean page: less memory on computers

One build with a fixed budget, behind the switch `lean`, **off**. It is on `main`, and with the switch off all of the engine's shaders and settings are the same as before.

| Place, highest moment (one flight each) | Online | Lean |
|---|---:|---:|
| Village | 3,262 MB | 2,407 MB |
| Market, with the way there | 3,502 MB | 2,586 MB |

- **What is good:** nothing is missing at any of seven places, at rest and after three half turns in a row. Firs have their branches, the
  paving is as sharp as online.
- **The accepted exception:** 2 s after a jump from the Village 634 things are missing, 588 online.
- **What it still needs before it goes online, in this order:**
  1. It starts too slowly: 59 s to PLAY in one visit, given up after 61 s in another, 22 s with the build before. The likely cause is the longer
     list of 2.7 million triangles: PLAY came 28 and 37 s after everything was loaded, with 2.2 million mostly 7 to 13 s. No trial has proven it.
  2. The straw on far roofs is fainter than online, and a few small firs far off are plates. The rule is: never plainer than today.
  3. One look each at the paving, the path, the railway, Driftwood and the wood. Then the smoke test.
  4. Its work on the processor for each picture was 6 to 7 ms, 2.5 to 3 online. Part of that is that the trial pages were quick builds.
     The count of missing things and the search for finer detail run far too often at rest.
- **A number only counts with its whole picture beside it.** One flight can be off by 100 to 275 MB. The high number is the one to name.

### 2.6 Its next big step: corners of our own

The graphics driver keeps up to 676 MB for the corners of the triangles. In the new form it only keeps a place and the number of the
triangle. Each corner is worked out once into a store of our own, and each dot reads its three from there.

- **Tried by a script in the Village, two pairs:** 145 MB less on average (2,246 and 2,295 against 2,384 and 2,447), for 1.4 to 1.5 ms more on the card.
  With the corners packed it might be about 220. The wood and the market weren't flown.
- **So it misses its bar today:** up to 1.5 ms was allowed for 400 MB, and never slower than online in the Village, the wood and at the market. First find out
  at the market, where the driver's store is fullest, whether it gives more. If not, drop it.
- Only 7 % of the shaded dots were holes in leaves, so testing the holes first helps little.
- **How:** the script in `tools/still` says how it is laid and started. The plan stands in [docs/memory-1gb-plan.md](docs/memory-1gb-plan.md).
- **Trap:** each dot must not run the whole corner's sums again. That cost 19 ms.

### 2.7 The city on iPhones, with solid railings

A new file for iPhones only. The first try was held back: bare walls where there are windows today, and 209 MB at the highest against 198.

- **The cause:** plain stand-ins of the houses, meant for far away, stood close by too. For 201 fronts the real house is in the phone's file,
  the other 5,021 have to keep their stand-in, or there are holes.
- **State:** a file was cooked on 30 December, **only for measuring**. In 31 fronts one can look through the house at 231 points, so it must not
  go out. The next one keeps the stand-in on those fronts; its list and tools are in `zones/nine-dragon-v2/tools/phones`.
- **Red:** the south gate is reckoned at 435,000 triangles, not 396,000. Idea: the plain blocks coarser from afar, they are the largest group there.
  Windows, signs and lamps stay as they are.
- **The bar:** whatever has windows, light or a sign today has them in the new file too. At rest at most 160 MB, at the highest 198, and
  the south gate no heavier than today (396,000 triangles). Measured on a real iPhone 13, the south gate first.
- **The loading screen knows them** since 30 December (`web/loading.js`, on `main`, not online yet): on an iPhone it adds up the `phone_` files if the
  release has a world file for them. Still wrong on a computer with little graphics memory: it loads the plainer city, and the page adds up the full
  one. The page already listens to a word of the engine, `plainer`; the engine doesn't say it yet. Its few lines were written but never compiled,
  so they aren't in `main`: `params.rs`, next to `is_plain`, and `draw.rs`, right after `files_for`.
- **Then a question to Jake:** about 1.4 MB more memory on an iPhone, and 48 MB more on the site.

### 2.8 The next cook of Sky Reach

In this order: the seven islands that lose rock from about 750 m on, on phones; the deep islands; a bridge that reaches the road, a lighter
land in the west. The cook can keep the islands' rock (off, named with `bodies=`). On a phone the file may grow by at most 1 MB.

- **Ready for it:** the script, its pack and its program are kept outside this repository, with sums. It has never run in full.
- **Goes in with this cook if it is built by then:** small pieces push no island out of the last step. Written, kept as a patch, not on `main`.
- **Done when** each of the seven islands keeps 60 % of its outline, with a picture beside the old one, and somebody has walked it on the final file.
- **After any cook, of any zone:** look at the far land again. The cook works in a chain, so a small change near by can change the land far away.

### 2.9 The next cook of the city on computers

The way buildings appear out of nothing gets better with 20 bundles and longer distances for 20 kinds of things. Both are on `main`.

- **The new file was refused by our own check** on 30 December: 16 far shapes stand 30 to 82 % outside the things they stand for. Near by each would
  show as a lump. They need finer cells, or have to come off the list.
- **DON'T cook the city from `main` yet.** The far shapes that are online now came from work that is not on `main`. A cook from here would lose
  them. First that work has to be joined by hand, in nine files of the city (section 5).
- **Look there first:** the branch `in59-city`, kept outside this repository, holds the city as it was cooked for release 59, with plain far shapes
  of its houses. It may be part of the missing work; nobody has compared it with what is online.
- **Goes in with this cook:** paint and metal look up only the scans that they show (`shaders/things.ts`). Written, kept outside this repository.
  At the market about 0.25 of 17.9 ms, and no dot of the picture changed.
- **Then count** the 977 street places again, for what vanishes against what is online.

### 2.10 120 FPS at the Night Market

All small ways that keep the picture were tried and bring nothing over 0.5 ms of about 18. What is left are two questions to Jake, both
reckoned and not measured: light worked out beforehand (about 72 FPS, 10 MB more for the market), and a picture of two thirds of
the width and height on top of that (about 120).

## 3. Build, test, run

You need a Mac with an Apple chip, Node 24.18, pnpm 10.21, Chrome, Rust 1.100.1 through rustup, `wasm-bindgen` 0.2.130 and
`wasm-opt` (`brew install binaryen`).

```sh
git clone https://github.com/Raynos/test-rust-engine-wildshard engine2 && cd engine2
pnpm install
```

| What | Command |
|---|---|
| Get the world | `node tools/pages/get-world.ts out/world` |
| Build the page | `web/build.sh` |
| Run it | `web/run.sh --data out/world` |
| Rust's tests | `HEROES=$PWD/out/world cargo test --workspace` |
| Kit and zones | `pnpm -r --workspace-concurrency=1 test` |
| The page's tools | `node --test 'tools/pages/*.test.ts'` |

The world's files aren't in git. `get-world.ts` takes what is online out of this repository's releases. How to cook a zone:
[tools/world/README.md](tools/world/README.md) and [docs/next-cook.md](docs/next-cook.md).

### A release

1. Everything is committed. Page, tables and people's server come from that one commit.
2. `node tools/pages/names.ts note <data online now> <its release> <its page's commit>` gives the names of the world's files. After a change in
   `web/loading.js` also run `cargo test --release -p client --lib`: the client's tests read that file.
3. Write `docs/release-NN.md`. Its numbers are measured on the final files.
4. `web/build.sh`, make the tables with that build, then `tools/pages/publish.sh dist out/world world --try`. It runs its checks and uploads nothing.
5. The same without `--try`. It fills the release `online-demo` and starts the workflow that puts the page online. The people's server goes up right
   before it: it lets in only pages with the same `crates/net` and `crates/physics` ([docs/people.md](docs/people.md)).
6. Put what is online now into a release of its own, `online-NN`. Without that copy there is no quick way back.

**The way back:** `tools/pages/go-back.sh online-61.2 --try`, then without `--try`. **For the smoke test from now on:** keep the text of every report whole,
and start our own address's page with its own world.

## 4. Rules that hold

- A thing may get coarser, it never gets holes. Nothing gets plainer than online. Jake sees a pair of pictures first.
- PLAY waits until all around the start is here. No early way in.
- No release takes more memory or download than the one online, unless Jake says yes.
- Red is red. A test that skips itself is red. Rather no number than a wrong one.
- Five minutes of smoke test before a release, until 2.7 is done.
- Not wanted: Android, Firefox, enemies, quests, shops, more than one version of a zone.

## 5. What isn't on `main`, and how to do it again

Everything here is kept as source outside this repository, on Jake's Mac, with the commit it stands on. Nothing of it is needed to build
what is online.

| What | What is missing |
|---|---|
| The city's far shapes, as online | join by hand, nine files |
| More far shapes for large buildings | 16 stand out of their things, see 2.9 |
| The city's east edge, 4 m | one spot still red, test not compiled |
| Fewer new shaders on phones | renews 55 once, 104 s on an iPhone 13 |
| Flames, beams, waterfall on phones | never seen on a real phone |
| Smaller store for plants' pictures, 21 MB | check of the tables, one look |
| The board starts with the deck's speed | never joined to `main` |

**The zones, in this order.** "Written" means that the source exists and is in no file that's online.

1. **Mossgate:** rims so that nobody walks off eight decks of the Canopy Walk, and a longer wait of the root lift at its open shaft; people fall 11 to 17 m
   there, and 86 m in the shaft. Written. Missing: a new finished file and a walk through both places.
2. **Pine Hollow:** the mines keep their rock on phones, and the giant tree looks like a tree from afar. Written. The last build had five heaps of wood that
   were too coarse; the cure in the cook is one line, and its test still has to run.
3. **Cratefall:** the fourth version of its original, with rails and walls that hold people. Partly built. Missing: a new finished file and a walk through
   it; the mast and the cranes need a plainer form for far away.
4. **Sky Reach:** the original starts at the west gate, which is too heavy for phones today. At the north gate, on computers, an island throws a jagged
   shadow on the Village's half of the road.
5. **Brasscap:** the trim along both platforms no longer holds anybody, and the train is solid where one sees it. Written. Missing: a build and a count of rides.
6. **Village:** the far meadows are still too yellow. The cure is written and needs a new build.
7. **Driftwood:** the hut's cloth loses its dark patches, boulders keep their cracks on phones, the sea bed gets cheaper. Partly unfinished.
8. **Nalati:** wet river stones, mist at the waterfall, things to find. Written. Missing: a build whose far view has nothing hanging in the air.
9. **Signal Dunes:** a neighbour's towers darken the place of arrival. A cure in the engine is written. Missing: tests, pictures and what it costs.
10. **Six zones:** ground as steep as in the originals should be walkable. The engine can do it; the zones don't say it yet, and walks are missing.
11. **The 17 small zones** have no residents and no voices yet.
12. **Roads** have no painted lines on phones. Written; one test is red.

The smaller things that go along with each zone's next cook stand in the zones' own list, `next-cooks.md`. It is kept outside this repository
with the zones' hand-over, their patches and the last built packs of the large zones.

**Tried and out for good:** near things first with a second look at every step (things went missing on foot), a smaller canvas (plainer), every second
picture drawn anew (jumps), far things painted into pictures of their own nearer than 40 m, and more memory for the store of corners by steps.

## 6. Questions that only Jake can answer

1. Light worked out beforehand at the Night Market, and a smaller picture there: section 2.10.
2. The phones' city, once it is proven: section 2.7.
3. May the zones' old copies of the project and their old measuring files on the Mac go, about 9.5 GB? What was finished in them is on `main`.
   Listed by name in the zones' hand-over. Until a yes they stay. *Done when* answered, and then cleared.
4. May Sky Reach's south bridge be lifted by 12 cm, against the original?
5. May the big voice model run on the Mac although the memory check says no? About 440 lines for the zones' residents wait for it.
