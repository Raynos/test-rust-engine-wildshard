# Block 6: the driver's pieces and shaders, with blocks 8, 11 and 12 (hand-over, 29 December, 10:00)

S = <temp>, W7 = S/teams/engine/w/7-walks, M = W7/target-own/mem, B = W7/target-own/walks/blocks

## In short
- **Block 6 is the driver's working room, not our shaders' code.** It is 436 to 445 MB in the wood on this Mac (52 to 53 blocks of 8 MiB). About 176 MB of it probably stay as long as anything is drawn. The other 268 MB or so are ours, and **what brings them is not known.**
- **No engine code is changed and no cure is built.** Everything below is measuring.
- **Next step:** our own page in the Village, second by second (first call in the list below).

## First turn: our own page in the Village
**NOT RUN.** It waited an hour in the card's line behind other turns and was taken out at 10:16. There is no result and no B/out/page1. So it is still unknown which kind of piece falls by 350 to 470 MB in the Village.

## What is known
All on the laptop (M5 Max, 40 cores on the card), headless, 3456 x 2234, unless it says something else. "Visits" = how often measured.

| Measured                                      | Blocks |  MB | Visits |
|-----------------------------------------------|-------:|----:|-------:|
| 57 and 58, wood                               |  52-53 | 445 |      6 |
| Any page right after Chrome's start, empty too|     41 | 344 |     14 |
| The same about 3 s later, at rest             |      0 |   0 |     14 |
| A moving square, no WebGPU                    |     21 | 176 |      1 |
| Screen only cleared, 60 a second              |     21 | 176 |      1 |
| One triangle, full or 64 x 64 pixels          |     21 | 176 | 1 each |
| One triangle every 700 ms                     |     21 | 176 |      1 |
| Only counting steps, or only copies           |     14 | 117 | 1 each |
| Triangle with an own array of 256 numbers     |     35 | 294 |      1 |
| The first second of a triangle                |     35 | 294 |      2 |
| The first second of the triangle with array   |     49 | 411 |      1 |

- **They go by themselves:** on a small page all blocks are gone 0.5 to 1.5 s after the last picture (8 cases, one visit each). A gap of 700 ms frees nothing.
- **On our own page that is NOT shown.** Memory's one visit with pauses of 1, 5 and 8 s freed nothing (memory15.md, block 2). 59's page at rest gave back about 750 MB at minutes 9 and 17, one visit, cause unknown.
- **The fall of 350 to 470 MB:** in three Village visits of the pages helper the graphics process fell by 351, 461 and 442 MB in one step, at seconds 28, 28 and 56 (S/teams/engine/w/2-neighbours/fr/mem/runs/a1). Nothing was loading and no shader was being made. The files hold only the process's sum, so nobody knows which kind of piece it was.
- **More own room for one shader costs more blocks:** arrays of 64, 128, 256, 512 numbers brought 1, 5, 12, 11 blocks more than none (26 December, one visit each, only the differences count). Four shaders of 64 cost the same as one.
- **Our shaders put little aside** (Apple's compiler, tools/shaders/stack.ts, counted): of 75 zone texts the most is 368 bytes a thread (nine-dragon-v2, stuff with lantern), then 304 and 288, the middle about 80. The engine's 76 pipelines: 0. Two of its shaders, body and spirit, the checker could not make.
- **The finished code is small** (counted): zones 8.2 MB, engine 0.6 MB.
- **Known cures from 26 to 28 December** (docs/memory.md, docs/memory-plan.md section 4): a `let` table of 56 colours cost 17 blocks, `ws_slot` instead of `m.tex[slot]` saved 15, the pyramid step saved 9 (aa3718326).
- **The Mac mini** has blocks of 4 MiB: 54 at start and wood (226 MB), 62 in the city (260), release 54. Never compare the two machines.

**Only thought:** 176 MB is the driver's price for any drawing. 368 bytes a thread explains a few blocks, not 32. More likely causes of the 32: counting steps and drawing at the same time, several pictures under way, very many triangles. Blocks always come in sevens (14, 21, 35, 49), I don't know why.

**Withdrawn:** "an empty WebGPU page has 39, so block 6 can't go under 330 MB". That was Chrome's own start.

## Blocks 8, 11 and 12
Table in S/teams/memory15.md, one visit for each number. In short:
- **One region of 42 MiB** is handed over by the page and lies in two processes at once. Its maker is unknown; the first turn lists the largest pieces handed over.
- **Chrome's store in the graphics process:** 38 MB empty, 91 to 103 with us. Fewer live shaders and small objects might help (a guess).
- **Driver, mapped:** 2 empty, 28 to 55 with us (mini 75 to 82).
- **Browser, net, storage:** 1 to 8 MB of it are ours, not worth work. "No second copy of files in the net process" brings nothing.
- **Can never go: about 356 MB** = Chrome with an empty page 180 (helper 5, one visit) + the 176 (thought).

## Trials not run, in the order I would do them
Each line is one turn at the card. None of these scripts has ever run, except live.ts, floor.ts and stack.ts; expect small faults. Results go to B/out/NAME.

1. **Our page in the Village, three times** (what falls, when, which kind; do gaps free it):
   `LIMIT=230 GAPS=250,1000,2500,5000 bash B/turn.sh page1 pause.ts page`, then page2, page3
2. **Kinds of work,** about 35 on a small page, each from 0 blocks (which kind brings more than 21):
   `bash B/turn.sh many1 many.ts`
3. **Our passes left out in groups** (only if 1 shows that a hold frees the blocks on our page):
   `bash B/turn.sh passes1 passes.ts village`, then `passes2 passes.ts city`
4. **Chrome's composing,** canvas in a worker, with and without moving signs above (are the 21 a floor):
   `bash B/turn.sh compose1 compose.ts`
5. **Gaps on a small page,** 250 to 4000 ms (from which gap on do blocks go):
   `bash B/turn.sh small1 pause.ts small`
6. **An empty page beside ours,** three times, all processes in one `footprint` call (blocks 8, 11, 12):
   `bash B/turn.sh empty1 empty.ts`
7. **Shaders counted by name, and `own=40`** against none (probably little, since the number of shaders didn't matter):
   `bash B/visit.sh visit1 b,o`
8. **58's pipelines let in one by one** (last way out, slow):
   `bash B/steps.sh steps1 '{}'` (give the `'{}'`, the default's quoting is unchecked)

- **What to do with the answer:** a kind of work or a pass that brings 7 or 14 blocks gets a switch in params.rs, then three visits with and without it at the three places, then the pair of pictures.
- **A pause is only allowed before PLAY,** behind the loading picture (order of the lead). It helps only if the blocks don't come back with the first picture.

## Traps
- **Wait 3 s at rest before weighing a small page.** Before that you weigh Chrome's 41 blocks. floor.ts parts a, b, c have this fault: don't run them.
- **Remove the date rule in B/mayi.py** if anything is to run on 29 December after 10:16: turn.sh then ends with 9. On other days it does nothing. mayi.py also keeps off frames' quiet round (frames.md).
- **What counts as a block:** regions "Owned physical footprint (unmapped) (graphics)" of 512 pages. Without "(graphics)" and 32 pages long it is the corners' store (block 2).
- **`ioreg` counts the whole Mac,** other people's browsers too. For one page only `footprint`.
- **`footprint` with several `-p` in one call** counts shared pieces once. Sums of single processes count the 42 MiB twice.
- **Headless only.** A real window may keep other numbers.
- **One visit wavers** by up to 1 GB as a whole. Look at the kinds of pieces, and build on nothing with fewer than three visits.
- **Page for trials:** engine2's target-loading/dist58r-2c56cf99 (58, plain names). COPY it before changing it; the server answers 404 to linked files. World: S/teams/zones/world581v.
- **Command guard:** no `>` to a variable path, no git with variables, no scripts with backticks inside a heredoc. Write a file with the Write tool and run it.
- **`testMode` in page.rs** hands on only some switches: check that "off" differs from "on".
- **No `| head` behind a browser script:** it dies and leaves its profile.

## Where the code is (read)
- crates/gpu/src/pipelines.rs `PipelineManager`, scheduler.rs `Limits` (4 at once, 192 live), renderer.rs `Engine::new` (the list), gently.rs, device.rs `world_module`.
- crates/client/src/world/seated.rs: `request`, `forget_shaders`. On a computer a left zone's shaders stay until 192 are live, unless `own` is set, which only iPhones have (40). `own` also lowers how many zones may sit (needs.rs), so look at far zones in pictures.

## Paused: walks and gullies
- Branch e7-walks-59, cb4b8330e, in S/teams/engine/feet/repo/.git. Never compiled, no test run. It has the gullies' cure and the hole count.
- 600 walks with 57's walker (on foot the same as 58's): Village and Brasscap done, nobody stuck. Pine Hollow and Driftwood only with walker 53.4. Mossgate, Nalati, Signal Dunes, Cratefall: grid. Sky Reach: zones. City: none.
- Start: first lay two worktrees again, W7/target-own/gullies on e7-walks-59 and W7/target-own/cmp-new on e7-walk-new (the script copies stroll.rs from it). Then `python3 -I S/teams/engine/two.py W7 bash W7/target-own/walks/build59.sh`, then after59.sh gullies, counts, rest. "rest" needs no build.

## Paused: the eye (helper 6 builds the cure)
- In W7/target-own/walks/eye: recordings out/pine-door2, pine-heart, pine-way (pine-door is void); goal.py, rules.py, rest-swing.py reckon rules on them; run.sh and eye.ts take new ones.
- As it is: NO for Pine Hollow. Standing at the big tree it swings by 2 to 17 %, period 4 s.
- The cured page first, only at the tree door: 16 s standing (`run.sh pictures pine-hollow tree-heart`, must stand still), 36 m out and the pair (`tree-door`, no step over 1 %, reckoned 1.40 to 1.15). The city must come out unchanged. Then the other places; crown, mine, Cratefall and the rest are unmeasured.

## Folders
- M: the worktree was already gone at 10:16 (removed by somebody else, after it was offered). Nothing is lost: it was clean, and branch e7-mem-pipelines stands at c8bb5f528 without a commit of mine. Whoever changes the engine lays a new worktree.
- B: KEEP, all scripts and results of block 6. Older runs: S/android/runs and S/memory/runs.
- Deleted 08:10: release, gullies, cmp-new (branches stay). No running job needs them.
- W7/target-own/walks (1.9 GB listed, most of it links): KEEP eye/out, eye/judge, eye/keys, bin (stroll-cmp-new: grid's waiting walks may use it), out, gullies, holes, lists. May go: eye/world-crate at once, eye/world-pine after "rest" (lay.py makes both again).
- W7 itself: branch e7-holes, 5cfaeb0a1, clean, unfinished, never compiled.
