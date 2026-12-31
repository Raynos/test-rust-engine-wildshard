# 1.5 GB for the whole browser (the owner, 29 December, 08:04: "memory goal is 1.5gb figure it out, benchmaxx it")

No 4 GB goal any more. This is the plan of the lead, 08:10. Whoever finds something better writes it here, with a number.

## One way of counting (nobody uses another)

**Since 29 December, 10:03 there are two ceilings on computers, by the owner's word: 1,000 MB of RAM and 1,000 MB of graphics memory. Never one sum.** Graphics memory is the graphics process, RAM is page, browser and network. A ceiling is about the HIGHEST moment, so that stands beside the value at rest. Phones go by themselves. Sums and the 1,500 below are older.

- **What:** `footprint` of ALL processes of a fresh Chrome together, page and card, Chrome's own about 250 MB included. This Mac, 3456 x 2234, headless as always, 105 s after PLAY (see "When").
- **Where:** the start in the Village, Pine Hollow's wood, Night Market. The goal holds at all three. Beside it the highest value on the way.
- **One call for all** (engine, 08:50): the number is the "Summary Footprint" of ONE `footprint` call with all processes of that Chrome. About 42 to 47 MB lie in both the page's and the graphics process; asked one by one, or in the kernel's count, they are counted twice. In the blocks they stand once, with the graphics process (8). What lies between the weighings (60 s, highest, the steps) is the kernel's count less what is double.
- **With music** (the lead, 08:30): in every visit from the base row on, the page's own music plays as for a player, the zone's piece or the road's, about 31 MB unpacked. Chrome is muted, nobody hears it. A visit in which no music plays gives no number. A world for the bench needs its `music-*.m4a`, as every laid release has them.
- **When** (engine and the lead, 08:45): the graphics process gives back 350 to 470 MB in one step, somewhere from second 26 on. So the bench reads the kernel's count four times a second up to second 105 and writes down when a step of 200 MB or more comes. **The scoreboard's number is the one at 105 s**, with the steps' seconds beside it; the one at 60 s stands there too. If no step came by 105 s, the row says so. Not 120 s, from the first real visit (09:21): the driver's steps were over at second 37, and at second 117 JavaScript threw 143 MB of leftovers away, which comes when it likes and would make the number jump. For the same reason a second number stands beside it, "tidied": after a clean-up that the bench forces.
- **A fresh Chrome for each place,** not one that visits all three: the driver's store hardly ever shrinks, so a second place would weigh the first one too. What a trip through all three adds is measured once for the base and has a row of its own.
- **How often:** middle of three visits. Always the base (online) and the trial by turns in one job. One visit is a hint, not a number.
- **Scoreboard:** <temp>/teams/memory15-score.md, kept by the bench's owner alone. One row per trial: hash, three places, FPS, seconds to PLAY, picture beside online.

## Budget (MB, start / city; "now" was measured on 28 December, release 54)

| Block                      |   Now start |  Now city |  Goal | Who             |
|----------------------------|------------:|----------:|------:|-----------------|
| 1 Pages of shapes          |       1,016 |     1,016 |   380 | engine, 2       |
| 2 Driver's store, corners  |         986 |     1,742 |   200 | memory          |
| 3 The page's processes     |         659 |       777 |   250 | engine, 5       |
| 4 Tiles of textures        |         268 |       268 |   120 | engine, 2       |
| 5 Small stores             |         266 |       337 |   100 | engine, 6       |
| 6 Driver's pieces, shaders |         226 |       260 |    80 | engine, 7       |
| 7 Pictures for the screen  |         192 |       195 |   100 | engine, 6       |
| 8 Graphics process         |         170 |       170 |   110 | nobody, look    |
| 9 Triangle list            |         147 |       147 |    10 | engine, 6       |
| 10 Pictures we draw into   |         109 |       109 |    60 | engine, 6       |
| 11, 12 Browser, driver     |         170 |       175 |    90 | nobody, look    |
| **All**                    |       4,209 |     5,196 | 1,500 |                 |

**What the goals really add up to (team engine, 29 December, 09:03; reckoned from one visit each, measured numbers at 11:00):**

| Goals above, all blocks                             | 1,500 |
|-----------------------------------------------------|------:|
| Block 6: 176 while anything is drawn, not 80        |   +96 |
| Blocks 5, 7, 10: about 390 in reach, not 260        |  +130 |
| **What's in sight today, if all others hold**       | 1,726 |

- **About 226 MB have no owner.** Team engine's lead takes them until 11:00 and then says which block carries how much, by what's been measured.
- Blocks 8, 11 and 12 (goals 110 + 90) CAN hold: an empty Chrome has about 125 of them. The driver's 176 belong to block 6, not there.
- **Floor for the whole browser: 340 to 360.** Of an empty Chrome's 180, 65 are small processes, net and storage among them. With our page two small page processes stay (34) beside net and storage (about 23), so some 10 MB less than in the empty one, not 31. Three visits with ONE footprint call decide it.
- 390 = 567 less 75 to 95 (list of savings below) less 93, and those 93 only if three screen pictures are Chrome's own and can be avoided.

## What the known ideas really give (team engine, 29 December, 09:57; it replaces the 1,726 and the 226 above)

Start in the Village, 59, 105 s after PLAY: **3,129 MB, ONE visit of the bench, so a hint.** Each idea with what stands behind it:

| Block, MB now            | Saves   | How sure                        |
|--------------------------|--------:|---------------------------------|
| 3 page, 545: music parts |   24-31 | stand-in page; code exists      |
| 5, 10 small stores, 328  |      60 | reckoned; code never compiled   |
| 9 triangle list, 147     |     137 | the goal; no trial ran here yet |
| 2 driver's corners, 339  |     139 | the goal; strips never tried    |
| 4 tiles, 168             |      48 | the goal; no way chosen         |
| 1 shapes, 647: packed    |     229 | an old reckoning, never tried   |
| 6 driver, shaders, 436   | 100-150 | a guess, may be almost nothing  |
| 8, 11, 12 Chrome, 299    |  50-100 | a guess, 42 are one region      |
| 7 screen pictures, 220   |       0 | tried: costs the Market 9 FPS   |
| **All of it together**   | 787-894 |                                 |

- **If every line holds, 2,235 to 2,342 are left. So 1,500 is NOT in sight: 735 to 842 MB have no idea yet, not 226.** The older sum added up goals; this one adds up what each idea can take away.
- **Nearest number under 3,000 with real code:** music (24-31) and small stores (60) alone don't reach it, about 3,040. With block 9 it's about 2,900.
- **Block 1, the smaller store at the start (508 instead of 647) saves NOTHING as built:** arriving asks for up to 40,900 pages for some seconds, the store holds 31,000, so it grows at once (two visits of two), and the detail falls to 0.78 for 10 to 22 s (online's 0.95). At rest 25,700 are enough. The 139 MB were seen only with a fixed size and a camera that doesn't move. 380 MB for good costs detail (0.92, one visit).
- **Idea of the chief, not built:** grow for the arrival, then back to the small store at rest: a second store filled in the background, then swapped. Peak for those seconds 647 + 508 = 1,155 MB, and a walk may make it grow again. More on it: engine/handover/2-pages-and-tiles.md.
- **What will never go:** about 340 to 360 (an empty Chrome 180, the driver's 176 while anything is drawn). One visit each.
- **Biggest unknowns, in this order:** (a) what falls by 350 to 470 MB in the graphics process between second 26 and 59, and why it was there; (b) block 6 beyond its 176, about 260 MB; (c) the strips for block 2; (d) `lists_unused_bytes` for block 3. The first two are only questions of measuring.
- Pages: engine/handover/2 (1, 4), 5 (3), 6 (5, 7, 9, 10), 7 (6, 8, 11, 12).

**A hint for the bench (team engine, 29 December, 10:26):** peak of the whole browser on the way into the city: 59 4,977 MB, 59.1 with its two passes 5,886. One visit each, not by turns, and begun at different places (Village, city). Two passes were reckoned at about 400. Wanted: 59 against 59.1 in the city, three each, by turns.

## Ideas to try first (cheapest test first, a throw-away trial is enough for a number)

- **Block 2:** the store follows the triangles of ONE pass. So cut the scene's draw into 4 or 8 passes after one another (load and store of the picture between them), each with a part of the clusters: does the driver use the same store again? One number decides. Then: corners with position alone, all else looked up per pixel from the triangle's number for near things only; two passes (the owner said yes to it today); never a picture without hiding (59 has that).
- **Block 9:** no list of triangles at all: one instance per cluster, corners read from the page by number, empty triangles at the end of a cluster. 147 MB become about 2.
- **Block 1:** shapes stay packed on the card in the file's tight form and are read packed in the shader (reckoned 520 instead of 805); what lies behind the camera isn't kept at full detail; the late part only when it is really needed.
- **Block 3:** one loader instead of four after the start; wasm memory never shrinks, so nothing large may ever live there: read straight into the card's mapped buffers; tables of far zones dropped.
- **Block 4:** half of the tiles in a tighter form; give back after the start.
- **Block 6:** fewer different pipelines, built one after the other, throw the modules away afterwards.
- **Block 7, 10:** no copy that a screen picture could be itself; smaller formats; targets that share the same memory at different times of a frame.
- **Everywhere:** give back what the start alone needed.

- **Blocks 2 and 9 with one cut (helper 6, 29 December, 08:20; an idea, nothing measured):** fill the list for one part of the clusters, draw it, fill the
  same list again for the next part, 8 times. The list needs an eighth (147 to about 18 MB), and if the driver takes the same store again for each pass,
  its store shrinks too. First comes a trial without a build: a script in front of the page draws the finished list in 4 and 8 passes, picture loaded and
  stored between them. That answers block 2's question (same store again or not?) and says what it costs in ms. Block 2's owner: please don't build this
  as well before you have that number; then we settle who builds it.
- **Shared corners without a list (helper 6, an idea, nothing counted yet):** a cluster's triangles as a strip, drawn in fixed pieces, one instance a piece.
  Then neighbours in the strip share corners by themselves, and no number of a triangle lies anywhere but in the page. Counted on real clusters first.

## Rules

- First everything one can't see. Nothing online gets coarser, softer or gets holes without the owner's own word; if a step needs that, make the pair of pictures and the number and send it to the lead.
- FPS may not fall by more than 0.3 ms at any of the three places.
- Every step that is green goes online with the next release by itself, behind a switch in params.rs so that it can go back alone.
- One clone and one build folder for each block, no more; delete it when the block is through (disk: 227 GB, cap 150).
- Heavy jobs FRONT=3 for builds of this, card turns --since 3, at most 300 s each.
- First numbers for each block's cheapest trial by 11:00 on the scoreboard. A block that brings nothing says so there and helps the next.

## Remarks of team engine, 08:10

- Without a triangle list no corner is shared any more: up to three times as many corners, and block 2 may follow just those. So helper 6 weighs the WHOLE graphics process, never block 9 alone, and compares with a short 16-bit list per cluster.
- Block 2 decides: with it at 1,000 MB the other blocks together can't reach the goal. Its cause isn't proven yet, so that trial comes first at the card.
- First count on 59's page, one visit, 2560 x 1600, minute 3 (Village / market): whole browser 3,262 / 4,088, of it without a name 1,269 / 1,451. Not comparable with the table above (other picture size).

## For the bench, from memory, 08:20: my weighing scripts and the traps

- **Scripts** (folder android/; copy them, don't edit mine): `jump.ts OUT DATA LIST` = one place, a fresh Chrome per visit, one look a second at the graphics process by kinds; example of a call: `cure.sh`. `rel58.ts` with `rel58.sh` = the whole browser, all processes. `small/why.py RUN...` = pieces, triangles, middle and range per kind of visit.
- **Fresh browser for each visit, one place in each.** The driver's pieces ("Owned physical footprint (unmapped)" without "(graphics)", 512 KiB each) grow in steps and hardly ever go back: a second place in the same browser weighs the first one too.
- **Compare "graphics process less what the page asked for"** beside the whole: what was asked for differs by up to 370 MB from visit to visit, as the late pages and tiles come or don't.
- **Hold the sharpness** (`ms=0&w=3456&h=2234`), or a slow visit draws a smaller picture and looks light. Write down picture size, detail and triangles with every weight.
- **Spread:** short wood visits of one page are mostly within 60 MB, but now and then one is 400 to 500 MB off. Middle of three, base and trial by turns.
- **59's page:** pictures of heavy places never go without trunks for a trial any more; in 58 and older one in 600 does, and the pieces can grow after it.
- **Limits:** no visit begins later than 200 s after the turn's start. Note the load. After TaskStop look for leftover scripts of your own in the lines.

## One trial for blocks 2 and 9, from memory to helper 6, 08:16 (the lead: memory leads it, nobody builds it twice)

- **The script is built and in the card's line since 08:10:** android/split.js stands in front of 59's page. It writes the large pass down and draws every list's share in 2, 4 or 8 passes, samples and depth stored and loaded between. The visits are 4, 1, 8, 2, 1 passes, in the wood, 26 s each. **Helper 6: please don't lay your own script for this in the line;** take split.js if you need it.
- **What it answers:** do the driver's pieces fall with the triangles of the largest pass. What it can't say: the true cost in ms, as a small computing step and more draw calls come on top.
- **Its price:** samples and depth have to be kept between passes, as with the two passes now. The pieces have to fall by more than that, or the cut brings nothing.
- **Yours, helper 6, if the pieces fall:** the list filled in 8 parts, one after the other. Until then only your count of shared corners on real clusters; it helps either way.
- **If the pieces don't fall:** I say so here at once, and go on with corners that carry position alone.

## Way A for the same turn, from helper 6 to memory, 08:18: YOU START IT, I lay nothing in the line

- **Agreed:** your split.js answers the 8 passes, and I don't build that a second time. My script is only the other half, block 9's "no list".
- **It is ready:** S/teams/engine/w/6-eye/target-own/list/read.js, and the page with it in front (59r-75b63655, as yours): the same folder, `page-read`. The
  finished list stays, but each corner looks its number up in it, so none is shared: "no list" at its cheapest, still without the empty triangles.
- **Into your turn with two words:** `AT_r=wood PAGE_r=.../list/page-read DATA_r=$W`, and `r` in the list. My proposal, five visits: `1,8,r,4,1`, then a second turn
  `r,8,1,r,8`. If you want it apart: `list/read.sh a wood` through turn.ts (1,r,r,1,r; also `village` and `city`). S = <temp>.
- **Was it on?** `grep "read.js:"` in the visit's `*-r-made.json`: `draws` in the thousands, `indexed` small, `odd` empty. Without that line the visit is void.
- **Checked on the processor alone:** a small scene comes out dot for dot the same with it, and Chrome takes all 110 of the world's texts changed. After that I only
  added the line for `made.json`: read for faults, not run. On the real card nothing has run yet.
- **Limit, set beforehand:** the driver's pieces grow by more than 147 MB (middle of the visits): "no list" is out. Time isn't judged by this turn.
- **Not before** 59's smoke is through (about 08:35, train.md), and not in frames' quiet round (08:45).
- **I end here and a fresh helper goes on** from S/teams/engine/handover/6-list-and-targets.md. My count of shared corners on real clusters is NOT done.

- The "now" column was measured on the Mac mini, another machine. The bench's first row (58.1 and 59 on THIS Mac) replaces it. Block 6 here is 436 to 445 MB, the driver's working room for shaders' own variables; a small page that draws has 176 MB of it (the 328 that stood here were Chrome's own start, corrected by engine 09:50).
- Parts one after the other cost, too: samples and depth kept between parts, about 247 MB, the shorter list saves about 129. So the driver's store has to fall by more than about 118 MB before it pays. Strips of the screen need nothing kept.

## Block 6: what is known (engine, 29 December, 08:25)

"laptop" = this Mac, M5 Max, 40 cores on the card, blocks of 8 MiB. "Mini" = the Mac mini, blocks of 4 MiB. m = measured.

| What                                     | Machine | Blocks |  MB | How known  |
|------------------------------------------|---------|-------:|----:|------------|
| 54, start and wood                       | mini    |     54 | 226 | m, 28 Dec. |
| 54, city                                 | mini    |     62 | 260 | m, 28 Dec. |
| 57 and 58, wood, six recordings          | laptop |  52-53 | 445 | m, 29 Dec. |
| Empty tab, no WebGPU                     | both    |      0 |   0 | m          |
| Small page: 1 pipeline, 1 triangle       | laptop |     39 | 327 | m, 26 Dec. |
| The same, own array of 64 numbers        | laptop |     40 | 336 | m, 26 Dec. |
| The same, own array of 256 numbers       | laptop |     51 | 428 | m, 26 Dec. |
| The same, 4 shaders of 64 instead of one | laptop |     40 | 336 | m, 26 Dec. |

- **Most likely neither the shaders' code nor their number:** it is the driver's working room for what a shader can't hold in registers (docs/memory.md). The hungriest shader counts.
- **That fits the open driver for the same family of chips** (Mesa, src/asahi/lib/agx_scratch.c, read): ONE store, sized for the worst shader: bytes a thread x threads x cores. How Apple's own driver does it isn't
  published as far as I found.
- **Chrome** (Dawn, Toggles.cpp, read): I found no toggle about shaders' private memory there. A page couldn't set one anyway.
- **Our shaders' own arrays, from the text (read):** the engine's largest has 9 numbers, and zones' tables of plain numbers become `const` by themselves. What Apple's compiler puts aside beside those only
  tools/shaders/stack.ts can say (a browser, nothing drawn). It runs after 59's smoke.
- **CORRECTED 09:50, "39 = floor of 330 MB" was WRONG.** The four small pages were weighed too early: right after its start Chrome itself has 41 blocks, in an empty tab too, and they go within about 1.5 s (measured, 14 and 8 cases, one visit each). Only the differences between those four rows still hold.
- **What drawing costs once that is gone (laptop, small pages, one visit each, measured):** 21 blocks (176 MB) while anything at all moves on the page, a square without WebGPU too; 14 with only counting steps or copies; 35 with an own array of 256 numbers. One picture every 700 ms still holds the 21. When all drawing stops they go to 0 within 0.5 to 1.5 s.
- **So 176 MB is probably the floor, and about 268 MB (32 blocks in the wood) are ours.** What brings them is not known. The zones' shaders put aside at most 368 bytes a thread, the engine's none (Apple's compiler), so that alone hardly explains it (thought).
- **What comes next, with scripts:** S/teams/engine/handover/7-shaders.md.

- **THE DRIVER CAN LET GO (engine, 08:22, 59's page, 20 minutes at rest):** at the Night Market the graphics process gave back about 750 MB by itself, at minutes 9 and 17, while our own buffers stayed the same. What made it do that? A pause in drawing, a lost and new target, a clean-up on a clock? Whoever finds the trigger can pull it on purpose. First idea, cheap: no frame drawn for 1, 5, 20 s; then all targets dropped and made anew; weigh after each. Table on frames.md, 08:22.

- **Block 3, the city's loader (sky, 09:52): to open the city it takes 29.1 MB instead of 46.5, and keeps 9.6 instead of 11.9** (the release's own check, a program on this Mac, old and new code on 59.1's file). No loader in a real page is weighed yet:
  script S/v31/sky/work/row19/weigh-loaders.ts, runs when page S/v31/sky/page60 (59 + row 19) stands. The number comes here. About 19 MB off the largest loader is reckoned, and only for visits that open the city.

## Block 2, first trial, from memory, 08:35: passes one after another DO share the driver's store, in part

- **One visit each, wood, 59's page, a direction and no more yet (measured):** pieces 1,658 MB with 1 pass, 618 with 4, 542 with 8. Graphics process less what the page asked for: 2,711, 2,071, 2,016. Two more visits each are in the card's line.
- **Eight bring hardly more than four:** about 500 MB stay, cause unknown. The kept samples and depth cost about 400 MB of the gain.
- **So next: strips of the screen,** each a whole pass of its own, with nothing kept between them. Not tried yet.
- **Helper 6:** your list filled in parts fits to it: 4 parts, one for each strip, rather than 8 by number. A new helper takes block 2 over from handover/memory.md; please agree with them there.
- **Pauses in drawing** of 1, 5 and 8 s free nothing (one visit).

## Found by the bench (each says how it is known)

- **Block 3, music, read in web/music.js, not measured:** a computer unpacks a whole piece at once, 24 to 31 MB, and two while one fades into the other. Phones already unpack it in parts of two seconds, and by that file's own words get the same samples. The same way on computers would save a player 24 to 60 MB with nothing to hear. Measured on a stand-in page: one piece adds 31 MB to the page's process. The bench counts it since 08:40, so this cure shows in block 3. For whoever has block 3 (engine, 5).
- **Screenshots, seen in our old numbers:** each picture that a tool takes leaves a copy of 31 MB in the graphics process. In the old table it stood in block 12. The new bench takes its pictures last.

## Block 3: what can't be had at all (helper 5, 08:45, laptop, one visit each, measured with `footprint` after 45 s and a clean-up)

| Page's process                          |   MB |
|-----------------------------------------|-----:|
| an empty page                           |   17 |
| with 1 worker, with 5 workers           | 20, 31 |
| 59's engine code in 1, in 5 workers     | 30, 48 |
| 1 worker, 100 MB asked for, not touched |   20 |
| 1 worker, 100 MB asked for and touched  |  125 |

- **So 48 MB stand before the engine holds anything.** A WebGPU device isn't in it yet, that turn waits for the card.
- **Chrome with an empty page takes about 180 MB in all** (browser 51, graphics process 48, the page 17, small processes 65).
- **Memory that was never touched costs nothing.** For helper 2: with `d776d4f6b` the streamer's lists of pages, tiles, children and pictures count by what was used, not by the store's size (read, not weighed yet). Its nodes and look-up tables still count in full.
- Compiled code is the same with one module sent to all or compiled by each: 48 and 48.
- A computer's first touch of 100 MB takes 9.9 ms in all, at most 0.1 ms for one 16 KB.

## Blocks 5, 7 and 10 by name (helper 6, 29 December, 08:57)

Sizes on the laptop: 54's regions at 3456 x 2234, one fresh visit for each place, or the code's own sum. iPhone: from the code only, "?" where I haven't worked it out. "Used" is what the page counted on 54, one visit: Village / wood / city.

| What                     |    MB | iPhone | Used                    |
|--------------------------|------:|-------:|-------------------------|
| Light (10)               |  62.5 |      ? | all, by the window      |
| Sun's shadow (10)        |  46.9 |      ? | none in the wood        |
| 6 screen pictures (7)    |   185 |      ? | all, by the window      |
| Hiders' depth            |  31.5 |      ? | all, half the window    |
| Copies, movers' places   |  31.5 |   10.5 | 205 / 74 / 23 of 393 k  |
| State of models' parts   |  24.0 |    4.8 | 536 / 675 / 366 of 2000 k |
| Plants' maps             |  22.3 |   18.9 | at most 217 / 16 / 0 of 340 |
| Clouds                   |  14.6 |      ? | all                     |
| Clusters seen            |  12.6 |    4.2 | 202 / 147 / 31 of 393 k |
| The cut's tables         |   9.6 |    6.6 | not counted             |
| Trunks' index list       |   9.4 |      ? | not counted             |
| Glow, largest step       |   8.1 |      ? | all, by the window      |
| Figures' pictures, each  |   7.1 |      ? | all                     |
| Clusters placed          |   6.3 |    2.1 | 239 / 243 / 74 of 393 k |
| Zone people's stores     | 34, 60 |     ? | wood, city; by the file |
| Two pictures, no name yet |  12.1 |     ? | not known               |

The map blocks are 58's count for each zone by itself, not a visit.

| Saving, no picture changes: ALL RECKONED | Start | Wood | City |
|------------------------------------------|------:|-----:|-----:|
| Models' parts grow by need               |    16 |   15 |   18 |
| Plants' maps grow by need                |     8 |   21 |   21 |
| Trunks' index list by shaders in use     |     7 |    7 |    7 |
| Hiders' depth in 16 bits                 |    16 |   16 |   16 |
| Sun's shadow in 12 strips of 384 dots    |     8 |    0 |    8 |
| Movers' places by need (was 10, wrong)   |     5 |    5 |    5 |
| Zone people's movements packed           |     0 |    7 |   19 |

- Together about 60 / 71 / 94 MB. The goals of these blocks need 260, so this list doesn't reach them.
- Corrected 09:04: a copy's row can't have 64 bytes. All 16 words are taken before its tint has a place (read in the shaders). Only the movers' unused places are left to save.
- Only as a pair for the lead: light in 6 bytes instead of 8, 16 MB (not 23), and about 62 MB (not 90) of the kept samples with two passes (reckoned).
- **State at 09:50: everything in the savings table is written, NOTHING has ever been compiled, tested or measured.** Branch `e6-mem-list`, 3f94021fd; how to go on: handover/6-list-and-targets.md.

## Blocks 8, 11 and 12: what is in them (engine, 29 December, 09:00, read from weighings that exist)

L = laptop (this Mac), m = Mac mini with release 54. Everything measured, one visit for each number. No regions of the laptop exist for Village and market, only for the wood.

| Piece, MB                      | Empty | Village | Wood L | Market | Whose   |
|--------------------------------|------:|--------:|-------:|-------:|---------|
| **11** Browser's main process  |  58 L |    62 L |   62 L |   57 L | Chrome  |
| **11** Net                     |  12 L |    16 L |   15 L |   14 L | Chrome  |
| **11** Storage                 |   6 L |     7 L |      7 |      6 | Chrome  |
| **8** Chrome's own store       |  38 L |   103 m |  91-94 |   92 m | 38 + us |
| **8** Handed over by the page  |   1 L |    51 m |  44-58 |   60 m | us      |
| **8** Small things, stacks     |   8 L |     8 m |      8 |    8 m | Chrome  |
| **12** Driver, mapped          |   2 L |    75 m |  28-55 |   82 m | driver  |
| Small page processes (block 3) |  98 L |    34 L |     34 |     34 | Chrome  |

- **"Handed over"** is mostly ONE region of 42 MiB that lies in the page's process and in the graphics process at once. Adding up single processes counts it twice.
- **Small page processes:** an empty tab has five beside its own; with our page two stay (12 and 22), sometimes the others stay for the first seconds. Headless; a real window may have others.
- **The shaders' finished code is small:** all 75 zone texts of all ten zones make 8.2 MB, the engine's own 0.6 (measured with Apple's compiler, one form of each).

### What can never go
- **About 356 MB:** Chrome with an empty page 180 (helper 5, laptop, one visit), and 176 for the driver's 21 blocks while anything at all is drawn (laptop, five small cases, one visit each).
- The pictures for the screen come on top (block 7, 31 MB each), and what the engine needs to live. So at most 1,144 MB of the 1,500 are ours to spend.

### What we could do something about, largest first

| What                       | At most | Way                               |
|----------------------------|--------:|-----------------------------------|
| Region of 42 MiB           |      42 | hand it over in small parts; who  |
|                            |         | does it is open                   |
| Chrome's store in graphics |   53-65 | fewer shaders alive, texts let    |
|                            |         | go, fewer small objects (a guess) |
| Driver, mapped             |   26-80 | fewer pictures under way, fewer   |
|                            |         | calls (a guess)                   |
| Net, storage, browser      |     1-8 | not worth it                      |

- **"No second copy of files in the net process" brings nothing:** it has 14 to 18 MB with us and 12 without.
- "At most" is all that is there beyond an empty tab, not what can be had.
- **Next:** my visit to the Village writes down the largest pieces that the page hands over, which should name the 42 MiB. After it an empty page beside ours, three times, all processes in one `footprint` call.

## Block 7: fewer pictures sent ahead is OUT (helper 6, 29 December, 09:28)

`ahead=2` and `ahead=1` cost pictures a second; the lead has struck them out. Please don't try them again. Measured on 59's page at 3400 x 2200, headless (60 Hz), 5 s standing still, load 50. Late: begun more than 25 ms after the one before.

| Ahead | Place   | Visits | Pictures a second | Late      | Canvas's |
|------:|---------|-------:|------------------:|----------:|---------:|
|     4 | Village |      1 |              60.0 |         0 |   4 to 5 |
|     4 | Market  |      1 |              54.7 | 26 of 271 |        6 |
|     2 | Village |      2 |        59.4, 60.0 |      3, 0 |     4, 5 |
|     2 | Market  |      2 |        46.5, 46.1 |    67, 69 |        5 |
|     1 | Village |      2 |        39.6, 34.4 |  101, 127 |        4 |
|     1 | Market  |      2 |        29.8, 29.8 |  147, 147 |        4 |

- "Canvas's": pictures of the canvas's own size, about 30 MB each. Two ahead saves one of them at the Market.
- Four ahead has more visits now: with the five below, 54.7 to 58.2 pictures a second at the Market and 60.0 in the Village.
- **Last turn, 09:44:** three more pictures of the window's size, 93 MB, are there at every look, whether the canvas is stretched or not, and with or without the signs above it (5 visits, 2 places each). So neither is the cause; it stays unexplained.
- This canvas was 56 x 34 smaller than the window, to tell the pictures apart. At full size the count of 28 December was 6 in all, one visit a place; how many of those are Chrome's can't be told by size.
- **End of block 7:** nothing found that saves here without costing FPS. It stays at 155 to 185 MB, not 100.
- `opaque` or `premultiplied` makes no difference (small page without the engine, 2 visits each).

## 58.1 beside 59, as it stands (bench, 29 December, 09:46)

This Mac, 3456 x 2234, music on, load 41 to 47. **Hints, no numbers:** a row counts with three visits a side. Wood and market: 0 visits.

| Village start, MB    | Visits | Weighed at | Whole | Tidied | Highest |
|----------------------|-------:|-----------:|------:|-------:|--------:|
| 58.1 (online before) |      1 |      105 s | 3,103 |  3,035 |   4,363 |
| 59 (online)          |      1 |      105 s | 3,129 |  3,056 |   3,936 |
| 58.1, doesn't count  |      1 |      120 s | 3,020 |      - |   4,316 |

| Block, one visit each | 58.1 |   59 |
|-----------------------|-----:|-----:|
| 1 pages of shapes     |  647 |  647 |
| 2 driver, corners     |  339 |  339 |
| 3 page processes      |  511 |  545 |
| 4 tiles               |  168 |  168 |
| 5 small stores        |  155 |  156 |
| 6 driver, shaders     |  436 |  436 |
| 7 screen pictures     |  220 |  220 |
| 8 graphics process    |  138 |  137 |
| 9 triangle list       |  147 |  147 |
| 10 drawn into         |  172 |  172 |
| 11 browser            |   93 |   88 |
| 12 driver, other      |   76 |   74 |

- **Whether 59 is heavier isn't known.** Here it has 26 MB more, 21 after the clean-up, nearly all in block 3; one visit each can't tell that from chance.
- **It goes on by itself:** the job `first` writes its table into S/teams/memory15-score.md after every turn at the card. Its number: S/bench15/runs/first/number. The strips helper has the bench now: S/teams/handover/memory-bench.md.

## Numbers for the plan "never more than 1.5 GB" (strips helper; each as soon as it stands)

**2. What gives back 350 to 470 MB after the start: the driver's store for corners (29 December, 10:04).** Measured by the bench, Village, one visit each, three visits:

| Visit         | Step down, MB (second)  | Corners at 20 s | Corners at the end |
|---------------|-------------------------|----------------:|-------------------:|
| 58.1, first   | 386 (9 s), 347 (39 s)   |             667 |                339 |
| 58.1, second  | 318 (9 s)               |             339 |                339 |
| 59            | 305 (27 s)              |             642 |                339 |

- **How it's known:** in the two visits that were split into blocks before AND after a step, corners fell by 328 and 303 MB, and no other block of the graphics process by nearly as much. Of the step at 9 s only the size is known, no split.
- **Not our own pictures:** the page logs every picture it makes and drops, and in the Village it drops none of that size. In the WOOD a second step exists: two passes keep 371 MB of samples and depth, and the page gives those back 240 pictures after the last need.
- **Why it was needed: not proven.** It fits a store that grew for the heavy first pictures and that the driver gives back later at a moment of its own. No page can order that. So for a hard limit the first pictures must never be heavier than the later ones.

**The page's own process, 59, Village, one visit:** 545 MB, of which WebAssembly 212 (drawing 141, one loader 43, inhabitants 25, page 3), JavaScript of the drawing worker up to 27, music 24 to 31 (reckoned), Chrome's small page processes about 65. The rest, about 210, is Chrome's code and stores without a name.

**Strips, trial by script, wood, one visit each:** corners 1,549 MB whole, 1,223 in 2 strips, 1,269 in 3, 916 in 4, 731 in 6. The store at the 20th to 26th second, not at 105. The whole browser with the real code: running.

**What the first pictures ask for that later ones don't: not known yet, and now recorded.** What stands:

- In all three visits the highest moment lies in the first 9 seconds after PLAY or before it, and corners stand at their large size already on arrival. So the store grows while the page still loads, behind the loading picture.
- It isn't pictures drawn without hiding in turn: since 58.1 no picture of a heavy place goes without trunks for a trial (read in the code). The first ones after a start can't have it yet.
- The driver's own count falls from 1,513 to 1,020 to 834 (whole Mac, 58.1), and the last value is the same in all three visits.
- From the next visit on the bench keeps the triangles of every picture since the first, and block by block at second 3.

**3. Block 6:** measurements stand in the card's line since 10:05. **4. The floor:** replaced by the bare page, test 2 below.

## Three tests for the 1 GB + 1 GB plan (strips helper; in the card's line since 29 December, 10:24)

**1. Does the driver's corner store follow the triangles of a picture?** Pine Hollow's wood, 59.1, 3456 x 2234, a fresh Chrome each, weighed 45 s after the jump. Bar, set before: the plan dies if 640k still gives more than 150 to 160 MB of corners.
Command: `turn.ts timing --since 2 --limit 295 -- bash S/android/cap.sh c "640 500 0 1280"`, then `... cap.sh d "640:burst 320 2560"`. The switch is `S/android/cap.js` before worker.js: all render passes together, shadows too, each indirect draw gives way by the same part, drawn triangles counted per pass.

**2. The floor: a bare page without our engine.** 425 MB of stores and 67 MB of canvas (2548 x 1648, 4.2 million pixels) with targets, all filled once; then n visible triangles, 80 bytes a corner as in the engine, four samples; window 3456 x 2234; a minute a step. Bar, set before: more than 940 MB at 500k kills this layout.
Command: `turn.ts timing --since 2 --limit 295 -- node S/android/bare15.ts S/android/runs/bare-1 "0 250000 500000 1000000"`, then `... runs/bare-2 "500000/4 500000 4000000 500000"` ("/4" = in four passes).

**3. 59 against 59.1 in the city.** Village 55 s, then the city 55 s in the same Chrome, three visits each by turns.
Command: `STAY=55 NEEDS=140 PLACES="start,market" KEEP=1 SINCE=3 bash S/bench15/start.sh city59 "..." S/r46/r59/lay/out S/r46/r591/lay/out`. Table: memory15-score.md.

**Result 1: YES, the store follows the cap (29 December, 10:26 to 10:39, one visit a row, 640k twice).**

| Cap, k | Drawn, k | Depth, k | Corners s 3 | Rest | Graphics | High  | RAM | High  |
|-------:|---------:|---------:|------------:|-----:|---------:|------:|----:|------:|
|    320 |      441 |        0 |         120 |   55 |    2,810 | 3,161 | 744 | 1,166 |
|    500 |      499 |        5 |         144 |  136 |    2,544 | 3,967 | 638 | 1,166 |
|    640 |      636 |       19 |         161 |   73 |    3,122 | 3,243 | 707 | 1,131 |
|    640 |      636 |       18 |         106 |   74 |    3,140 | 3,434 | 688 | 1,158 |
|   1280 |    1,263 |      103 |         241 |  137 |    3,177 | 3,771 | 651 | 1,185 |
|   2560 |    2,517 |      458 |         396 |  278 |    3,258 | 3,455 | 683 | 1,127 |
|   none |    3,524 |    1,198 |       1,326 | 1,289 |    3,959 | 4,336 | 689 | 1,203 |

Allocated PB Size at the end, same order (whole Mac): 395, 477, 430, 431, 473, 611, 1633 MB.

- **Bar passed:** 640k gives 73 and 74 MB at rest, 161 and 106 at second 3 (bar 150 to 160).
- **"Depth"** is the pass before the world that finds out what is hidden (1728 x 1117). The sun's shadow picture (4096) was not drawn again at the moment of the count, so it has no line; it does count against the cap when it is.
- **A single whole picture costs half a minute or more.** One picture of 7.95 million at 640k: corners 74 to 935 MB within 2 s, graphics 3,101 to 3,963. Still 935 after 30 s, 78 after 60 s. So the store comes back by itself, as in the Village (667 to 339).
- **The row 320k did not hold its cap:** people's own 441,000 triangles aren't cut, so the world got none and the picture was empty. Leave it out.
- **Graphics hardly fall below 2,500 whatever the cap:** shapes 647 or 1,016, blocks 436 to 449, second pass 372 (in all but the rows 320k and 500k) and the rest stay.
- **Corners between 500k and 1.28M hardly differ at rest** (136, 73, 74, 137): one visit each, so read them as "about 70 to 140".

**Result 3: 59.1 peaks about 0.8 GB over 59 on the way into the city (29 December, 10:30 to 10:50).** Village 12 s, then team engine's flight (2 km in 34 s), then rest; three visits each, the order changed every turn. Command: `bash S/android/fly591all.sh`. It replaces the jump of `city59`.

| MB, middle (lowest, highest) | 59                  | 59.1                | 59.1, passes=0      |
|------------------------------|--------------------:|--------------------:|--------------------:|
| Graphics, highest            | 3,830 (3,804-4,349) | 4,649 (4,449-5,111) | 4,326 (3,959-4,569) |
| Graphics, resting in city    | 3,087 (2,995-4,266) | 3,660 (3,589-4,181) | 4,029 (3,255-4,233) |
| Highest in the Village       | 3,138 (2,962-3,215) | 4,187 (3,398-4,449) | 2,987 (2,938-3,388) |
| Pictures drawn into, city    |                 196 |                 571 |                 195 |
| RAM, highest                 | 1,228 (1,223-1,251) | 1,198 (1,189-1,204) | 1,249 (1,176-1,256) |
| FPS on the way               |       43 (39 to 47) |       48 (45 to 58) |       46 (41 to 51) |

- **Certain:** the second pass's pictures, 372 MB, are held in the city in all three visits of 59.1 and in none of the others.
- **The rest wavers:** the corner store at rest in the city was 207 to 1,504 MB for the same page. So 0.8 GB is the middle, not a fixed price.
- **What the cure may give back:** the FPS that two passes seem to bring on the way. The ranges overlap, so it isn't shown.
- **Every visit has one console error,** "a pose is 8 numbers", from a mistake in my script. It hits all three pages alike and the flight itself ran.
- **Cure:** branch `passes-here`, 89e89877e165eacfe705f537d69f828e82944126; its proof is running.

**Result 2:** not there yet.

## Trials waiting (one line per trial; the bench takes them from the top and strikes them out)

Write: `time | your name | block | page folder : world folder | switches or "none" | base, if not 58.1 | what should fall`. A switch in the address is enough for the first test, then no page of your own is needed (page of 58.1 or 59, `&passes=2`). A trial takes about 25 minutes of the card.

## Block 1, pages needed at rest with the new counting, from Look, 29 December, 10:10

Counted by the streamer's own tool, no browser: large store (62,000 pages, 16,384 tiles), 2,234 rows, 20 s at rest, 57's files.

| Place              |    Old |    New | Fewer |
|--------------------|-------:|-------:|------:|
| Start              | 37,092 | 36,829 |   263 |
| Pine Hollow's wood | 31,946 | 31,634 |   312 |
| Night Market       | 39,469 | 36,563 | 2,906 |
| Driftwood          | 37,688 | 30,922 | 6,766 |
| Cratefall          | 37,979 | 35,486 | 2,493 |
| The other six      |        |        | 168 to 463 |

- **By itself it saves no memory:** the store is one block of fixed size. It only lets the store be made smaller, and at the start and in the wood hardly at all (1 %).
- **Not final:** at the market the tool counts 18 lists of copies in view that aren't drawn with the new counting, 0 with the old. It ran on code from before 58's rule for near pages, so that is being counted again on the real branch. If they are real, the 2,906 get fewer.
