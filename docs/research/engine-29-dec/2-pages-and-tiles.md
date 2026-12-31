# Pages of shapes and tiles: blocks 1 and 4 of the 1.5 GB goal (helper 2, 29 December, 11:15)

S = `<temp>`, W = `S/teams/engine/w/2-neighbours`, M = `W/fr/mem`, T = `W/target-own/mem` (worktree, its build folder is deleted). (m) measured, (c) counted or computed, (t) only thought. All numbers: ONE visit each unless it says otherwise.

**NOT FINISHED, no READY.** The store of shapes begins at 508 MB in place of 647 and grows to 647, then 1,016.
**Final hash: 46435bca9**, branch `e2-mem-ready591`, joined with 59.1 (cdb7dc2e7). Its page: `M/page3` (13 MB, plain world files). Tests of gpu, stream and client on it: 768 green. The whole-workspace check ran while files changed, so it has to run again.
**NEVER USE 4bcd4dc18 and aaf2457b8** (nor any page made of them; I deleted both). From the small step to the large one they lose the pages of the small one: its buffer lacked COPY_SRC. 34 card errors in one visit (m). 768 tests were green on aaf2457b8 all the same. What finds it: a growth in both steps on a real card, with the card's errors counted (`city.sh`, below). Mended in 46435bca9: both steps seen, 0 errors (m).

**Does it help a player? Open, and it looks weak**
- Standing in the Village, 4bcd4dc18, 3 visits: all 3 grew on arrival, one of them to 1,016 MB. Nothing won. So 46435bca9 waits: at rest 15 s of missing detail, in motion 0.5 s, never while an arrival settles. That it then stays small at rest: not measured.
- Flying from the Village: the small step came 0.7 s after the start (m). In flight nothing stays small.
- **The player's minute (PLAY, 20 s standing, 30 s walking with a full turn, 20 s standing): NOT MEASURED.** Its script broke off once (menu hidden from tools, mended with `?menu=1`), and has never run through. Call:
  `node --no-warnings <repo>/tools/flight/turn.ts timing --since 3 --limit 300 -- bash M/curve.sh v3 village-o,village-f`
  Bars: still 508 MB after the walk; detail at no second more than 0.03 below online's; card errors 0.

**Village into the city, 59.1's world, two passes on (m), `M/runs/y3`**

| What                              | 46435bca9 | 59.1  |
|-----------------------------------|----------:|------:|
| Longest gap, small step, ms       |      16.7 |     - |
| Longest gap, large step, ms       |      33.3 |  33.3 |
| Browser's peak at the large step  |     5,564 | 5,757 |
| Browser's peak, whole visit, MB   |     5,718 | 5,958 |
| Pictures over 25 ms               |       122 |    55 |
| The same, starting in the city    |       121 |    74 |

- Gap: from 2 s before to 1 s after. Gaps of 117 to 133 ms come at the same three points of the way on both pages, also without a growth.
- **About twice as many late pictures, in 2 of 2 pairs, cause OPEN.** First suspect (t): `arrayLength` in every read of a page, `in_two(.., grows)` in `gpu/src/wgsl.rs`. In the pair that began in the city both stores were large from the first look, so growing isn't it.
- Village at rest, 58.1, fixed stores: 647 MB detail 1.00, browser 3,759 MB; 508 MB 1.00, 3,418; 380 MB 0.92, 3,471 and fewer flowers, so not releasable.
- Online's own detail on arrival varies: 0.88 for good, 0.98 for good, or back to 1.00 (59, 3 visits). One pair proves nothing about detail.

**Idea, not built: shrink at rest.** It needs no second store (t): the 31,000 pages of `ws_pages_2` stay, only what lies in the late buffer moves over, then that buffer goes. The peak would be today's 647 or 1,016, not 1,155.
- To move (c, if pages lie evenly): of 25,700 needed at rest 22 % from 647 MB = 5,500 pages, 90 MB, 11 pictures at 8 MB; from 1,016 half = 12,900 pages, 211 MB, 26 pictures.
- In the way: "no page moves" is a rule of `late.rs`. A page's slot and its place are apart (`blocks.rs`, `Lie::at`), which helps; who on the card keeps the place, and pictures under way that read the old one, I haven't followed. Spare pages have to go first.
- A walk right after may ask for more and grow it again (t), so it needs a long wait before it shrinks.

**Next step:** the player's minute. If the walk makes it grow, drop the growing store or build the shrinking. If it holds: late pictures first (same page with `?grows=0`, by turns), then whole workspace, `crates/app`, smoke tests (`M/smoke.sh visit|meet|ten`, never run, still names a deleted page: set PAGE to `M/page3`).
**Not measured:** turning on the spot, flights to the wood and Mossgate (`M/move.sh m1 village-f,village-o`), wood and city at rest (`M/curve.sh r1 wood-o,wood-f,city-f`), a card that refuses the large step (`?grows=2`, only its logic is tested), tiles 10,240 and 7,320 (variants t10, t7).
**Tighter pages:** `crates/format/examples/tight.rs`, last commit of `e2-mem-steps`, never compiled. Call in M/count.sh. To get 31,000 pages into 380 MB they'd have to shrink to about 0.75 (c). A tight card form exists: `format/src/group.rs`, `write_card`; no renderer reads it.

**Traps**
- A freshly built page wants the world under plain names (`S/train/world591/data`); a release's `data` has hashed names that only its own page knows.
- `curve.sh` with MOVE poses at PLACE first: `city-x` begins in the city with the large store. Say `village-x` for a way into it.
- With `pages=` the page asks for less detail: add `detail=` (values in curve.sh). Compare no browser MB before the graphics process has fallen by 350 to 700 MB, 16 to 59 s after the start; in 2 of 6 visits on 59 it never fell.
- My worktree was slimmed down; client's tests need the whole `zones` folder (it's there now).
- Changed scripts: bash reads a running script as it goes. Never edit one that runs.
- Switch: `?grows=0` is online's store, 1 the default, 2 a card that refuses. Phones, low graphics and smaller pools stay as they were (tested).

**Folders:** `T/../popin` (1.3 GB): films of flying's "before", `films/air-57` and `air-58-60` are wanted; the lead decides. `T/../both`, `fly58`, `fly59` belong to flying (paused; repo `S/teams/engine/feet/repo`, 44d25c398 and 9d8b561a0, never compiled; engine.md, 07:57).
