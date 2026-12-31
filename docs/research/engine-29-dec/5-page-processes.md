# Hand-over: the page's processes (block 3 of teams/memory15.md)

S = <temp>, W = S/teams/engine/w/5-memory, F = W/target-own/floor, R = <temp>/shelf/rest

**The job:** the page's process from 444 MB (Village) and 543 (market) to 250. Stopped on 29 December by the owner's two hours. **No trial on the bench, no whole-game number for any of my changes.**

## Branches
Worktree W/target-own/mem, base main c8bb5f528. Nothing pushed: the branches are only in the clone S/teams/engine/feet/repo. Main has not touched the music's three files since c8bb5f528 (looked at 09:57).

| Commit    | What                                       | State              |
|-----------|--------------------------------------------|--------------------|
| 330abae0a | music in parts on computers too, `music=0` | use `e5-music`     |
|           |                                            | instead, see below |
| 41844da95 | inhabitants' worker reads the world file   | not finished,      |
|           | from outside its own memory                | not tested         |
| d776d4f6b | streamer's lists take no memory before     | not finished,      |
|           | use, `writelists=1`                        | not tested         |
| a1945fd2b | switch `wholeplan=1` for 41844da95, tests  | not finished,      |
|           |                                            | not tested         |
| 97b900802 | the nodes by use, `lists_unused_bytes`     | not finished,      |
|           |                                            | not tested         |

All on `e5-mem-page`. The Rust of the last four was never compiled to the end: the only build (09:28) stopped at two mistakes in `brain.rs` and `yards.rs`; both are changed in 97b900802, no compiler has seen that. Only `tools/pages/lost.test.ts` ran (7 of 7).

## Music
**READY: branch `e5-music`, `4044024df`** (330abae0a and the fade's fix on c8bb5f528; only web/music.js, tools/pages/music.ts, web/README.md; no Rust, no new build needed). `music=0` gives computers the whole piece back. It is NOT on e5-mem-page, which has the older fade and a README row of its own for `music`.

- Test `tools/pages/music.ts`, 09:50 to 09:57, silent, one run each: all right in Safari's engine (webkit-2388) and in the installed Chrome. Not run: Firefox's engine, a real phone, the test inside the whole game.
- Against the piece written out without a loop, at 44100 and 48000: joins 0, loop's end 0, elsewhere at most 0.0000015. The looped whole piece, as 59 plays it on computers, is off by 0.016 to 0.019 at the loop's end in Safari's engine.
- The red check (0.00004) had this cause: the browser reads one sample on behind a part's last one, in a straight line through the last two. Reckoned from the piece for three fades, it fits the measured values at the same factor (1.5, my reckoning went only 2/3 of a sample on). My first cure was wrong and made it 0.00025; two zeros at the end are right. The limit stayed 0.00003.
- Unpacked music held, reckoned from the seconds the test saw: at most 20.2 s = 5.2 MB on a computer during two changes, a phone 12.1 s = 3.1 MB. A whole piece is 24 to 31 MB. **What the page's process saves is not measured:** `bash F/turn.sh run-music.sh 1 a,b` never got the card. F/page59m in it still has the older fade.

## Next step
1. `python3 -I S/teams/engine/two.py W/target-own/mem bash F/build.sh`: stream tests (`lists` flies the same way with and without the switch), page into W/target-own/page, server and format tests. It asks F/quiet.py first, which reads frames.md for a quiet round.
2. Read `lists_unused_bytes` (in `engine2.results`, stream) in Village, wood and market. That is what is really never used. The 46 MB often named is only what the change covers, not what it saves.
3. The longest picture when a list is first used: `F/hitch.ts OUT old,new` in a timing turn, `Q_old='&writelists=1'`. Small pages say 100 MB is touched in 9.9 ms in all, at most 0.095 ms for 16 KB.
4. A line under "Trials waiting" in S/teams/memory15.md; the bench does the whole-game number.
5. Names for 59's page: `bash F/turn.sh run-names.sh 1`. Never got the card (70 minutes in the line, taken out 09:43).

## Numbers (this laptop)
**Small pages**, page's process, measured, ONE visit each, 45 s and a clean-up, without WebGPU: empty 17 MB; 1 worker 20; 5 workers 31; 59's engine code in 1 / 5 workers 30 / 48; 100 MB asked for and never touched 20; touched 125. A whole Chrome with an empty page about 180 (browser 51, graphics process 48, page 17, small ones 65).
So 250 leaves about 200 for all that is ours. Today WebAssembly alone is 221 / 309 (Village / market, one visit) and about 180 has no name. **Whether 250 is possible is not answered:** it needs the names.

**By owner**, OLDER page of 28 December, Village, 19 s after the start, counted, one visit: drawing worker 145 MB, 144 in use: pages and tiles 31.7, nodes 14.3, children 13.0, other lists 18.7, zones' costs 13.8, zones' tables 13.1, rest of the opening 8.0, people 8.1, far ground kept for a lost card 6.9, texture runs 6.7. Costs and tables of far zones together about 27: only once it is known what flying into a zone needs without a wait.

**World file** out of the inhabitants' worker: about 2 MB (reckoned), not the 12 I said first.

## The loaders
Decision of the lead: build neither way for now.
- Same older page, counted, one visit: four loaders hold 194 MB, 113 in use (36.5/21.9, 42.5/34, 37.6/21.6, 77.5/35.9), 81 free inside. They reach their size within about 5 s. All but one end after 10 quiet seconds.
- The last one after 8 minutes at rest: 49 MB, 37 in use, 12 free. **While walking: not known.** It needs the counting build (W/target-own/ledger-src, crates/client/src/alloc.rs, web/ledger.js).
- 59's page: the last loader is 53 (Village) / 88 MB (market), one visit.
- sky's row 19: the city opens with 29.2 MB and keeps 9.7 (was 46.7 / 12.0). About 19 MB off the largest loader is reckoned, not measured. Weigh again after it.
- A worker's start time in the engine: not measured.

## The 42 MB block
- Measured, 57's page in the wood, two weighings of ONE visit: one block without a tag, 44 MB long, 42.0 dirty, is in the page's AND the graphics process, with the same object number. It is shared memory. The bench asks each process alone and so counts it twice.
- **What makes it 42 is not known.** Guess: writes to the card pile up while opening (`open_bytes` is 8 MB a picture, about five deep). The engine reads nothing large back outside tests.
- To prove it: `bash F/turn.sh run-floor.sh NAME wr1,wr16,wr1024,wrslow` (40 MB written in several ways) and the counter of writes in names.ts. None of these ran.
- Then the trial: hold writes back above two pictures under way, behind a switch, with a sabotage test that nothing is lost. The price to watch is seconds to PLAY.

## Traps
- WebAssembly memory never shrinks, only a worker's end gives it back. Untouched pages in it cost nothing, so `with_capacity` and push is enough; `resize` and `vec![x; n]` touch everything.
- A fresh Chrome has six page processes, and the largest is not always the game's. names.ts finds it by letting it grow by 96 MB after the weighing.
- `footprint` with several `-p` in ONE call counts shared blocks once; one call for each process counts them twice.
- Between two clean-ups of JavaScript's heap the page's process holds 50 to 70 MB more than right after one (box 18's proof): compare only like with like.
- Playwright's own Chromium is not installed here: the music test uses the installed Chrome, and Safari's engine through `WEBKIT=…/webkit-2388/pw_run.sh`.
- The command guard refuses variables behind `>`, in rm and in git, and Rust generics inside a heredoc. Write tool, then a short command.
- No zone's name in crates/ or web/. The stash in this repository belongs to others.

## From before, still open
Smoke branch e5-smoke-59 (6914d6a5c); `cook long` f8c995c49 on e5-cook-59, never compiled there; border light 323e9c517 on train-57-soft-rim; split by place 1ab85aafb on e5-cook-59, off by default. The proof of box 18 is closed (S/teams/status/frames.md, 08:20).

## Folders
F (216 MB, scripts and small pages; F/runs has floor-0 and floor-2), W/target-own/mem (1.8 GB). W/target-own/cook-main belongs to helper 3: leave it.
