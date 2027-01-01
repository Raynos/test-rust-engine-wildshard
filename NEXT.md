# Next: how to go on with Engine 2

> Written by: Claude, 30 December 2026, in the afternoon, when the work was stopped on purpose at a good point. For somebody who
> knows nothing of the work so far: a person, or a new Claude. The older form of this file, for release 46, is in git's history.

Engine 2 is a game engine in Rust that runs in the browser: 27 kinds of zones from the Wildshard trailer in one world of 81 x 81
cells, where one flies, walks, rides, swims and meets others. The [README](README.md) says what it is for, and
[docs/architecture.md](docs/architecture.md) how it works.

**There is only `main`.** No other branches, no worktrees, no open pull requests. What is half done lies on `main` behind a switch that
is off. What is open stands in section 5.

## 1. Where it stands

| What | State |
|---|---|
| Page | release 62.1, the city's railings on phones. With people `8ce9d28b`, at GitHub `3fc4d032`: only documents lie between them |
| With people | <https://rust-engine-test.wildshard.io> |
| Without | <https://raynos.github.io/test-rust-engine-wildshard/> |
| Engine 2.6 | 47 of 54 rows done, [docs/engine-2.6.md](docs/engine-2.6.md) |
| Engine 2.7 | 27 of 44 rows done, [docs/engine-2.7.md](docs/engine-2.7.md) |
| Known faults | [docs/release-62.1.md](docs/release-62.1.md), [docs/release-62.md](docs/release-62.md) |

**Not reached, plainly:** 1,450 MB of graphics memory (online takes 3,262 in the Village and 3,502 on the way to the market), 120 FPS
at the Night Market (about 56), and the full city on computers with less than 8 GB.

## 2. What comes first, in this order

### 2.1 The loading screen tells the truth: online with 61.3

Jake asked for it on 30 December. All 27 zones stand there with their sizes, in two groups: needed before one can play, and what comes when one
goes there. In a first visit with an empty store it said 526.4 MB on a computer and 529.1 came; on a phone 517.6 and 518.8.

- **Still to do:** the total starts with a "+" and grows a little while it loads, because what the picture wants of the city is only known on the way.
- **Mended with 62:** two small faults that an iPhone 13 showed with 61.3. The number stopped at 486 of 490 MB, because it counted three files
  that only a page without the people's server loads; and the list had shorter names than the menu. On the
  iPhone it now reaches its end, 437.9 of 437.9 MB.
- **Where:** `web/loading.js`, `crates/client/src/order.rs`, `crates/client/src/tally.rs`.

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

- **The railings are online:** drawn and solid, in the one file that all phones load, for 0.94 MB more to download. No second file is
  needed for them. How: `zones/nine-dragon-v2/tools/phones`. Online since 62.1.
- **Open, what is left of them:** 315 parapets and 10 railings aren't drawn, 160 m of barriers hold only in part, and there are some 16 km of unseen
  walls. **Done when** all that is drawn holds and `cook holds` names no unseen wall on a way, in the same 44,870,000 bytes.
- **Open, seen on an iPhone 13 with 62.1, cause unknown:** the picture's size sometimes falls at once to about half (0.96 to 0.53 on a walk of 5 minutes).
  62 did the same in the Village. **Done when** the cause is known and five minutes on foot stay at 30 FPS or more without such a fall.

What follows is about windows and colours: a new file for phones. The first try was held back: bare walls where there are windows today, and 209 MB at the highest against 198.

- **The cause:** plain stand-ins of the houses, meant for far away, stood close by too. For 201 fronts the real house is in the phone's file,
  the other 5,021 have to keep their stand-in, or there are holes.
- **State:** a file was cooked on 30 December, **only for measuring**. In 31 fronts one can look through the house at 231 points, so it must not
  go out. The next one keeps the stand-in on those fronts; its list and tools are in `zones/nine-dragon-v2/tools/phones`.
- **Red:** the south gate is reckoned at 435,000 triangles, not 396,000. Idea: the plain blocks coarser from afar, they are the largest group there.
  Windows, signs and lamps stay as they are.
- **The bar:** whatever has windows, light or a sign today has them in the new file too. At rest at most 160 MB, at the highest 198, and
  the south gate no heavier than today (396,000 triangles). Measured on a real iPhone 13, the south gate first.
- **The loading screen knows them** since 30 December (`web/loading.js`, on `main`, not online yet): on an iPhone it adds up the `phone_` files if the
  release has a world file for them. A computer with little graphics memory loads the plainer city, and the engine tells the page so with the word
  `plainer` (`params::taken`), so its number is right there too. On `main`, not online yet.
- **It takes the place of today's file.** The 48 MB that stood here were a second whole city beside the first, not the railings. The
  1.4 MB were a longer download, not memory.

### 2.8 The next cook of Sky Reach

- **Done on 30 December, in the evening:** 31 islands keep a body on phones (`bodies=`, `zones/sky-reach/bodies-phones.txt`), at least 61 % of
  their outline from each side, and the file didn't grow. The solids come out of the zone's own pack now, so nothing outside the repository goes in.
- **Still open:** the deep islands on computers from about 4.5 km on; a bridge that reaches the road; a lighter land in the west. Six large rocks
  of `keep-phones.txt` hang together with a gate or a neighbour now, so the list no longer finds them: the cook says what stands there.
- **After any cook, of any zone:** look at the far land again. The cook works in a chain, so a small change near by can change the land far away.

### 2.9 The next cook of the city on computers

- **Cooked from `main` on 30 December, in the evening**, with everything the city online had and the cheaper paint. The far shapes that stand
  30 to 82 % outside their things stayed out.
- **Open:** those 16 shapes need finer cells. The city's east edge has a slit of 4 m in one spot. Then count the 977 street places again, for what
  vanishes against what is online.
- **A hole without a railing:** near x -7, z 105 one steps up the low ledge round the market's opening, walks off it and falls 24 m. Seen on a phone.
  The city's source has no railing there, so computers probably have it too; not tried. The owner hasn't decided if one is to be added. **Done when**
  that is decided and, if yes, one walks at the ledge from all sides and stays up, on computers and phones.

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
4. The world online as a base: `get-world.ts`, then `node tools/world/base.ts make <fetched> <base>`. Without it the zones' winds, water and lifts are missing.
   Then `web/build.sh`, and the programs `cook`, `tables` and `ways` of the same commit. `node tools/world/next.ts <world online> <new world> --programs <folder>
   <zone>=<its folder>` lays the new world with its tables, grain and ways. Then `tools/pages/publish.sh dist <new world> world --try`. It runs its checks and uploads nothing.
5. The same without `--try`. It fills the release `online-demo` and starts the workflow that puts the page online. The people's server goes up right
   before it: it lets in only pages with the same `crates/net` and `crates/physics` ([docs/people.md](docs/people.md)).
6. Put what is online now into a release of its own, `online-NN`. Without that copy there is no quick way back.
7. `node tools/world/base.ts keep <new world>`, and commit `tools/world/sides`. Players never load these files, so nobody gets them back from online.

**The way back:** `GH_REPO=Raynos/test-rust-engine-wildshard tools/pages/go-back.sh online-62 --try`, then without `--try`. The people's server keeps its
last three releases, 62.1, 62 and 61.3: point `current` at the one before and start the service again. **For the smoke test from now on:** keep the text of every report whole,
and start our own address's page with its own world.

## 4. Rules that hold

- A thing may get coarser, it never gets holes. Nothing gets plainer than online. Jake sees a pair of pictures first.
- PLAY waits until all around the start is here. No early way in.
- No release takes more memory or download than the one online, unless Jake says yes.
- Red is red. A test that skips itself is red. Rather no number than a wrong one.
- Five minutes of smoke test before a release, until 2.7 is done.
- Not wanted: Android, Firefox, enemies, quests, shops, more than one version of a zone.

## 5. What is still open

**There is no other place any more.** Until 30 December source, patches and old packs lay in folders outside this repository. What was good is
on `main`; the rest is gone. So whatever isn't here has to be written anew.

**On main behind a switch that is off:** parts=1 gives each shader only the parts that it uses, so later releases renew fewer of them on phones.
To switch it on renews 55 once, 104 s on an iPhone 13: do it in a release that renews them anyway. The program shaders of crates/client says how
many a release renews.

**The zones.** All of them were built and cooked anew from `main` on 30 December, but Signal Dunes and the 17 small ones. How each is cooked stands in
its README. What that left open:

1. **Sky Reach:** the original starts at the west gate, which is too heavy for phones today. On its largest lift 46 of the test rides still slip off.
2. **Brasscap:** 54 of the test rides on its trains end beside them.
3. **Signal Dunes:** a neighbour's towers darken the place of arrival. The cure is on main behind own_sun=1, which is off: the
   tests are green, Chrome shows the hard shadow gone from the cliffs, and it costs nothing that can be measured at three places. Missing: a
   look at the other borders, then switch it on.
4. **Six zones:** ground as steep as in the originals should be walkable. The engine can do it; the zones don't say it yet, and walks are missing.
5. **The 17 small zones** have no residents and no voices yet.
6. **Village:** in the Mac app its trees stand as green boxes, also when all is loaded. In Chrome they are right, in high and in low graphics.
   Cause not known.

The smaller things that go along with each zone's next cook stand in [docs/zones-next.md](docs/zones-next.md).

**Tried and out for good:** near things first with a second look at every step (things went missing on foot), a smaller canvas (plainer), every second
picture drawn anew (jumps), far things painted into pictures of their own nearer than 40 m, and more memory for the store of corners by steps.

## 6. Questions that only Jake can answer

1. Light worked out beforehand at the Night Market, and a smaller picture there: section 2.10.
2. The phones' city, once it is proven: section 2.7.
3. May Sky Reach's south bridge be lifted by 12 cm, against the original?
4. May the big voice model run on the Mac although the memory check says no? About 440 lines for the zones' residents wait for it.
5. Should the market's opening in the city get a railing that the original doesn't have? Section 2.9.
