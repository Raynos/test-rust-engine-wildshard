# Hand-over of helper 3: thin parts, and the city's counts (29 December, closed at about 10:10)

**THIN PARTS, 6ceb41d46: NOT READY FOR MAIN. Tested: tests/slim.rs 3 of 3, lists 9 of 9, one zone cooked (Cratefall, `slim=wide`). NOT tested: same bytes without the word, the cook's other tests, page.**

S = <temp>, L = <temp>/last, J = S/teams/engine/w/5-memory/target-own

## 1. Thin parts

### Result: the mast stands, and it costs too much

Mast's legs, m² of 64.8 in the source, by metres of error:

| File                   | 0.5 m | 1.0 m | 2.0 m | 4.0 m |
|------------------------|------:|------:|------:|------:|
| online 6b155479        |  62.8 |  52.7 |   3.4 |   4.4 |
| new, without, 361821f3 |  31.5 |  22.3 |  10.0 |   9.8 |
| trial `wide`, 7ae7b94c |  61.8 |  57.3 |  53.3 |   8.5 |

Price at the arrival, full detail, the zone's own land:

| What                       |  Online | 361821f3 |   Trial | To online |
|----------------------------|--------:|---------:|--------:|----------:|
| Finished file, MB          |   67.39 |    67.10 |   74.50 |     +7.11 |
| Pages, phone 327.68 rows   |   3,196 |    3,247 |   3,973 |     +24 % |
| Pages, smallest 163.84     |   2,150 |    2,132 |   2,677 |     +25 % |
| Pages, computer 1,964      |   7,729 |    7,771 |   8,775 |     +14 % |
| Triangles, phone           | 442,477 |  447,769 | 490,427 |     +11 % |
| Triangles, smallest        | 235,543 |  217,291 | 269,658 |     +14 % |

- **Zones' bar against online: OVER on all three.** MB (at most +1), pages on the phone, pages on the smallest store (none more).
- **Open, how much of it the word itself costs.** 361821f3 was cooked by an older program, and there is no cook without the word by this one. On the computer the trial draws no more triangles, yet asks for 14 % more pages, so part of the price may come from the program. The same content as 361821f3, taken back and renewed by my program, also came out at 69.40 instead of 67.10 MB. `go` in J/cook-thin-3.sh answers it.
- **How the pages were counted:** geometry pages of the land that are asked for, reckoned from the group table, each once, without near pages, lists and textures. Not what a real phone holds.

- **On by itself it is never.** `slim=wide` is a word that a zone's cook call asks for. Whether Cratefall takes it is up to zones and, being over the bar, up to the owner. Nothing gets heavier without the owner's yes.
- **The cook still warns 14 times** of long slim parts elsewhere in the zone that are gone or half as wide: 6 from 500 m on, 8 from 1,000 m on (J/split-logs/cratefall-wide.txt).
- **Files:** f4ef749b (raw), 7ae7b94c (finished) deleted at 10:03, zones has decided: Cratefall stays as online. Made from pack S/teams/zones/dunes/final583/cratefall/cratefall.wspack, source 0025a3077.

### What it is

- **Cause:** from 0.5 m of error on only what is 2 pixels wide keeps its width, past 2.0 m nothing slim is looked after (`FAR_CARE`, `OLD_RULES` in crates/cook/src/dag.rs). Reckoned for 1,964 rows (500 m); a phone's Low shows that step from 84 m, the smallest store from 42 m.
- **Rule:** `fn care` in dag.rs, up to 6 m of error. `slim=wide`: half a pixel wide or more keeps its width. `slim=stay`: under a pixel it may get slimmer, not vanish. Without the word nothing should change, not proven.
- **Hash:** 6ceb41d46988e7b94c9ecbbfb86d7349bc6b639e, branch e5-cook-59, checked out in J/cook-59, local only. The program J/split-logs/cook-59 was built from ed2fcef4e; since then only tests/slim.rs has changed.
- **Test:** a mast's surface left without the word, with `stay`, with `wide`: lattice at 1.0 m 0.37, 0.93, 0.94; twice as thick at 2.0 m 0.38, 0.87, 0.87; four legs among boxes at 4.0 m 0.43, 0.83, 0.93. A lone post shows no harm, an older rule keeps it. L/lab.py tries samples with the built program, no compiler needed (`lab.py legs g3`, `lab.py whole one a90`).

### Next steps, in this order

1. **Same bytes without the word** (two small packs, program before and after), then the cook's other tests, page and workspace: `python3 -I S/teams/engine/two.py J/cook-main bash J/cook-thin-3.sh > S-of-your-own/out.txt`. That script also cooks Cratefall twice more (`go`, `stay`); take those lines out if only the bytes count.
2. **The word for one thing instead of the whole zone**, which probably takes most of the price away. Not tried. Read today at crates/cook/src/dag.rs:2815, `care(self.options.slim, ...)`, one setting for all. Missing:
   - a field `slim` in `Builder` beside `few` (dag.rs:379), read at 2815 instead of the option;
   - filled at cook.rs:413 for the land (the option, as now) and at cook.rs:1775 for a model (the thing's own word);
   - the word in the pack: `Instances` beside `rounder` (wspack.rs:165), its check (wspack.rs:691), `None` in `PackBuilder::place` (wspack.rs:1010);
   - `Set` beside `rounder` (scene.rs:116), filled at scene.rs:244, and in the key at scene.rs:235. That key has its twelve parts already, so it has to go into the inner tuple with `rounder`;
   - the key by which things that leave become one block (cook.rs:1392), or a neighbour without the word gets it too;
   - in the zones' tools packages/sdk/src/lower.ts:128 (key) and 234 (output).
   - **The catch:** a thing that is part of the land is no `Set` of its own any more when `care` is asked. So the mast has to be its own thing, as with `gone`. With `gone` and `rounder: 8`, both there today, its coarser steps come eight times later without any new word. Zones should try that first.
3. **On to main.** The branch stands on an older main and carries 33 commits. **Merged whole it brings all of them,** also the look of what one sees through (14a5b8886), `cook long` (f8c995c49) and the warnings (c8914f75e). The word alone needs these eight, in this order, and they apply to main 41cb8d2fc without a clash. **Tried with git only, never compiled in this mix:**

   861ee4cdb, 9e4139e3d, fdf7de4d0, c42189794, 7bc7681b8, bb20d5d7b, 1ab85aafb (`ball=`), 6ceb41d46

   6ceb41d46 alone clashes in dag.rs and main.rs, only because the same lines list the call's other words. Writing the word by hand onto main is the smaller way: 41 lines in dag.rs, 16 in main.rs, one new test. All my numbers were measured with all 33, so with 5dbb773fe (posts stay under the roof they carry), which isn't among the eight: measure again. Checked with L/apply.py.

### To judge a cooked file

- `J/split-logs/cook-59 levels FILE.wshard OUT.lvl` (15 s), then `python3 -I L/price.py NAME=OUT.lvl`: the mast's m2, triangles and groups at four places.
- MB: `cook-59 renew RAW OUT PACK` (one thread: 9 minutes). Pages: `cook-59 back FINISHED OUT` (no pack in this call), then `python3 -I L/pages.py NAME=OUT`. Only compare files in the same form.
- All thin surface: S/teams/zones/dunes/thinloss/run.sh.

## 2. `cook far` (paused)

It never asks whether the last group is over 72 m wrong. Mending: `python3 -I L/fix.py WORKTREE` (applies, not compiled). Missing: a sample that has to be refused; cut one from nine-near's 40 m district (S/nine2/joinproof/city-old.log). No hash to main before that test is green. The counter of last forms isn't committed yet: S/teams/engine/w/3-blocks/crates/cook/examples/lastforms.rs, built as S/teams/engine/cook-tests/lastforms2 FILE. Its last line has never been GREEN on a real file, because of thin strips of land (2 in the finished city, 4 online).

## 3. The city's counts (online against 792e3062; lists and tables are those of 7109d2d2)

- **THE WAY FROM NOW ON: L/foundry-sight.py.** What stands nearest in every direction in both files, real shapes, no matching of copies.
  - **Call:** write the eyes into L/eyes-f.txt ("x,y,z x,y,z"), then `nice -n 5 python3 -I -W ignore L/foundry-sight.py`. Two minutes at most for one eye, one core, some 3 GB.
  - **It says** how many square degrees (of 41,253) are further away or gone, how many of them are sky now, how many are nearer or new, and in which directions.
  - **Variants:** L/far-sight.py leaves out everything within 2.5 m of the eye. L/control-sight.py and L/far-control-sight.py take the copies round one place out of the new file by hand: run one of them each time, a count that finds no loss there is worth nothing. The place is written in the script.
  - **Limits:** 1,964 rows, full detail. Cells of 1 degree (C and N in the script; 0.3 degrees hadn't finished one file after 2 minutes). A difference counts from 0.5 m or 5 % of the distance on. No colours, no light, no glass.
- **The old one, L/exact.py EYES.txt: exaggerates, only for searching.** At Foundry Homes it said 7,101 missing where nothing is missing. By place, all copies: L/lost.py. All main ways, only which lists are drawn: L/ways.py. Land: L/allland.py, L/cmp.py.
- **Data: deleted; made again for any two files like this:** `cook levels FILE L/cityV.lvl`; `python3 -I L/heads.py L/cityV.lvl L/hV.npy`; `python3 -I L/places.py FILE L/plV.npz`. FILE is the cook's own form (S/nine2/work/city57a-way.wshard and city58-way.wshard), V is "57a" for the old and "58" for the new one in the scripts. L/exact.py also needs L/lost.npz from L/lost.py.
- **Only High loads 792e3062.** Phones and low graphics load the lean city. So the rows that count are 1,964 (`ROWS=1964`); 327.68 and 163.84 say nothing about this file.
- **Rings: done.** At full detail 0 of 64 are open; at less detail the page closes them (`whole_to` in crates/stream/src/fulls.rs), all 64 pairs recognised.
- **22 worst places at 1,964 rows (L/exact5.txt):** 21 harmless, at most 63 square degrees of 41,253 at full detail and 317 at detail 0.1. **Foundry Homes to Foundry Stair: no hole.** The new count finds 0 square degrees of difference, and 184 in its control.
- **Towers: closed by the lead.** Nine in the west end at 222 m instead of 260 to 265. The city's helper has the 14 far shapes back in the source (bcbfb9df4). L/towers.py and L/sight.py prove nothing about holes.
- **For the next one:** the lean city's rings at 327.68 rows, on the file that phones load. The 81 ways aren't needed any more.
- **Other results** are on city.md and with the lead.

## 4. Traps

- Sight checked in blocks of 1 m hides far too much: a control showed 150 m of free view in 0 to 11 % of directions. Take real shapes and cells of angle.
- A count of a picture that drops triangles to save time makes holes of its own.
- Distances count from the EDGE of a ball (land) or of the box round it (lists), never from a thing's middle.
- One in 500 copies rounds to another half metre in the other file: pair them by nearness, not by a rounded key.
- Pictures or timings never through the heavy line; everything over 20 s on many cores only through it (FRONT=4 for /w/3-blocks).
- The guard refused dropping my git stash "WIP on fb0bea1d6": it stays.
- **`cook back` takes no pack,** though `renew` does. With one it says "not a shard file".

## 5. Cleared up

| Gone                                             | Size, some |
|--------------------------------------------------|-----------:|
| L: the city's and Cratefall's dumps, places,     |     4.5 GB |
| copies by place, samples of the laboratory       |            |
| L: Cratefall's three files in the back form      |     0.3 GB |
| J/store59, the trial cook's store                |     0.3 GB |
| J/thin59/cratefall.again.wshard                  |    0.07 GB |
| w/3-lamps/target-own: two old pages, small tools |    0.04 GB |
| cook-tests/a47db88e9 and lastforms, an old cook  |    0.01 GB |
| w/3-blocks/target-own, builds (at 08:00 already) |     2.9 GB |

- **Kept, mine:** all scripts and result texts in L, the two trial files in J/thin59, J/split-logs with the program, S/teams/engine/cook-tests/lastforms2, and the worktrees 3-blocks (with lastforms.rs, not committed), 3-lamps and 3-far.
- **Kept, not mine alone:** J/cook-main/target-own, 6.0 GB. Helper 5 built in it before me, and J/cook-thin-3.sh is quick only with it. If nobody goes on, it can go.
- `/w/3-blocks` is out of S/teams/engine/w/slots/four.
