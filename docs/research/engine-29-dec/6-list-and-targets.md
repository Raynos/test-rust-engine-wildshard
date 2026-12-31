# Triangle list, targets, small stores: blocks 9, 7, 10, 5 (helper 6, 29 December, 09:50)

S = `<temp>`, T = `S/teams/engine/w/6-eye/target-own`, H = `<temp>`, G = `crates/gpu/src`. (r) = only reckoned. Table by name and savings: `S/teams/memory15.md`, "Blocks 5, 7 and 10 by name".

**State: NOT finished, NOT tested. No compiler has ever seen this branch.** `e6-mem-list`, 3f94021fd, worktree `T/mem`, on c8bb5f528 (58.1), clean, not pushed.

| Commit    | What                                  | Off with       | MB start/wood/city (r) |
|-----------|---------------------------------------|----------------|-----------------------:|
| ac99fa4e2 | models' parts, plants' maps, trunks' list grow | `grow=0` | 31 / 43 / 46 |
| 656708125 | copies begin behind the movers there are | `grow=0`    |                  5 / 5 / 5 |
| 99044d518 | hiders' depth in 16 bits              | `shortdepth=0` |               16 / 16 / 16 |
| 85f298f73 | sun: 12 strips of 384, not 11 of 418  | none           |                  8 / 0 / 8 |
| 6504e0b46 | zone people's movements, 4 words a bone | `shortmoves=0` |               0 / 7 / 19 |
| 6073704a3 | TRIAL, never for main: imitates a light of 11/11/10 bits; saves nothing itself | on: `shortlight=1`, `2` with a pattern | 16 later |

967335e4a and 8521b2e77 are tests only. All together about 60 / 71 / 94 MB (r).

**Next step**
1. `python3 S/teams/engine/two.py T/mem bash H/build.sh one`: checks all, tests, builds the page `H/pages/one` (58.1's web files, this program). Expect faults from the compiler. It also prints which real files of people come short; those that don't fall back to floats by themselves.
2. Pairs: `H/go.sh pair NAME LIST "old=&grow=0&shortdepth=0&shortmoves=0;new="`, lists in `H/pair`. The strips have no switch: for them "old" is the page `target-loading/dist58.1r-47980f63`.
3. Memory: `turn.ts timing --since 3 --limit 295 -- bash H/weigh.sh a wood`, also `village`, `city`. Never run yet; weigh the whole graphics process.
4. FPS: at most 0.3 ms over all. Nothing measured.

**Which pair each needs, and where it could show**
- **Growing:** list `grow` (two zones at once, a flight up), and once more with `lose=SECONDS`, the card lost in between. Could show as a gap or a late picture in the moment of growing: every group is made anew then. For that moment both stores exist.
- **Hiders' depth:** lists `near` (0.4 m: door, cabin, house's foot, dark market; nothing may vanish) and `far` with triangles counted; up to 1 % more is fine without asking. It begins at 0.4 m and hides a little less far away (r): 1,000 m counts as up to 1,070 m, past about 17 km nothing hides.
- **Strips:** list `sun`, a low sun with long thin shadows, and a village at noon. Dots lie up to 4 cm elsewhere (r). Also in motion, for flicker at the shadow's edge; `pair.ts` only stands still, so that part has to be written.
- **Light:** list `light`. Bands would show in a bright smooth sky rather than in the dark. The lead looks first, then the owner; no painter is touched before. The fourth channel needs 16 bits (look codes that survive averaging), so 6 bytes a pixel, not 5.
- **People's movements:** the same to the bit by its own test, if that passes; one picture of people in a city is enough.

**Block 7 is over: 155 to 185 MB, not 100.** `ahead=` is OUT. 59's page, 3400 x 2200, headless at 60 Hz, 5 s standing, load 50. Late = more than 25 ms after the one before.

| Ahead | Place   | Visits | Pictures a second | Late       | Canvas's |
|------:|---------|-------:|------------------:|-----------:|---------:|
|     4 | Village |      6 |              60.0 | 0 in each | 4 to 5 |
|     4 | Market  |      6 |      54.7 to 58.2 | 9 to 26 | 5 to 6 |
|     2 | Village |      2 |        59.4, 60.0 |       3, 0 |     4, 5 |
|     2 | Market  |      2 |        46.5, 46.1 |     67, 69 |        5 |
|     1 | Village |      2 |        39.6, 34.4 |   101, 127 |        4 |
|     1 | Market  |      2 |        29.8, 29.8 |   147, 147 |        4 |

- **The way:** a canvas a little smaller than the window (`w=3400&h=2200`), then a picture's size says whose it is: `H/screens/game.ts`, runs in `H/out/game-a`, `game-one`.
- **Unexplained:** three more of the window's size (93 MB) in every visit, stretched or not, with signs or without. A small page without the engine has none (`H/screens/screens.ts`). At full size there were 6 in all on 28 December. Turning, flying and a real window were not measured; `move.ts` and `busy.ts` never ran.
- The canvas shrinks below the window only on cards that aren't Apple's or below the largest memory size (`draw.rs` `resize`). Then those three may come on top (thought).

**Block 9, triangle list, 147 MB: no result on the board yet.** Memory leads the trial (`S/android/split.js`). My half is way A, no corner shared: `T/list/read.sh a wood` through turn.ts; void without a `read.js:` line in `*-r-made.json`. Pieces grow by more than 147 MB: "no list" is out. Else build it (draws in `wgsl/share.wgsl`, corners `ws_corner` in `wgsl/entry.wgsl`). If neither: 16-bit numbers in pieces of 1,024 clusters, 147 to 74 (r).

**Traps**
- A store of `grows.rs` is bound with `first()` through `Ground::bind` only, written or drawn with `now()`. Room is asked for before anything of the picture is recorded.
- A card that refuses the larger store in mid-game isn't caught: the browser says so only later.
- A copy's row has no room to shrink: all 16 words are taken. `MARKS` in rows.rs counts the full stores, not what is there at first.
- The driver's pieces hardly ever shrink: a fresh browser for each way.

**Older, paused, only on the lead's word:** `e6-trial-58` 5d4b1c2bf (worktree `T/trial-58`, `H/trial.sh`), beams and dark lines `e6-depth-59` 3da24b6c0, small pictures `e6-small-59` 4c4c538b0, eye `e6-eye-59` 96ad3140b (needs a pair in a hall's mouth), near triangles `e6-near-count` 53a7a15ba, floor `T/floor/run.sh`. Pictures of beams, lines or eye from a page before 17f71815e are void. The whole depth and more memory need the owner's yes.
**Folders:** `T/mem` 1.0 GB. To delete: `T/floor/texts`, `T/list/page-read` after block 9's trial. The board points to `T/proof/out`, `T/standing`, `T/price-elk`. Nothing of mine runs or waits.
