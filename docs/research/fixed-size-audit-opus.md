# Why things grow with the number of zones

The rule: a world of 9, 32, 100 or 1,000 different zones takes the same memory, disk and
time. This says where today's page breaks it, from the code of commit fa49d89, followed
from the page's start to a drawn frame. A *kind* is a different zone file, a *cell* is a
place in the grid.

**M** = measured, **R** = reckoned from code and measured counts, **G** = guess. No browser
was used. "Real" are the nine demo zones, "test" are the five sources of the worlds of 9 to
1,000 kinds (`tools/zonegen/kinds.ts`). To go past nine or five kinds, I repeat them in
their order. Files are in `crates/client/src` unless another folder is named.

## 1. The answer

**The page holds every kind of zone from the first frame to the last.** It downloads all
files, keeps all tables in memory and on the card, and builds all shaders before you fly.
Nothing ever leaves, because nothing was built to leave.

- With zones like the nine real ones, the page refuses to start at **14 kinds** (R). With
  the test zones it refuses at **31** (R). So 32, 128, 1,000 and 6,561 kinds all fail.
- Pages, tiles and the card's total are truly fixed. The streaming of shapes and pictures
  works as it should. What was never streamed is everything else a zone has.
- Seats (commit b1d3aed) are a decision in the streamer. The page doesn't switch them on,
  and has no code that lets go of a kind's tables.

## 2. What one kind takes

| Mean of one kind | Real | Test | |
| --- | ---: | ---: | --- |
| File, downloaded whole | 70.7 MB | 16.4 MB | M |
| Loader worker: front of the file, links | 3.48 MB | 0.56 MB | M |
| Draw worker: facts | 4.78 MB | 0.24 MB | M |
| Draw worker: shader text | 0.50 MB | 0.40 MB | M |
| Loader worker, once visited: segments | to 4.19 MB | to 4.19 MB | R |
| Pipelines, its sky included | 11.4 | 9.2 | M |
| Page slots it never gives back | 4.8 | 3.4 | M |

Shader text is counted at one byte a letter. The heaviest facts are field maps: Nalati has
16.1 MB of them, the village 9.1 MB, Mossgate 8.0 MB (M).

What that makes of a world, all R from the table:

| Kinds, real zones | 9 | 32 | 128 | 1,000 | 6,561 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Download and disk, GB | 0.6 | 2.3 | 9.0 | 71 | 464 |
| Four loader workers, MB | 31 | 111 | 445 | 3,476 | 22,805 |
| Draw worker, MB | 48 | 169 | 676 | 5,279 | 34,637 |
| Segments, all visited, MB | 38 | 134 | 537 | 4,194 | 27,517 |

| Kinds, test zones | 9 | 32 | 128 | 1,000 | 6,561 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Download and disk, GB | 0.1 | 0.5 | 2.1 | 16 | 108 |
| Four loader workers, MB | 5 | 18 | 72 | 560 | 3,671 |
| Draw worker, MB | 6 | 20 | 82 | 639 | 4,192 |
| Segments, all visited, MB | 38 | 134 | 537 | 4,194 | 27,517 |

One wasm memory ends at 4 GB. The page never gets that far: section 3 stops it first.

## 3. Fixed limits that fail

Each table on the card has a fixed size, and the kinds are laid into it one after another
(`world.rs:651-723`, sizes in `crates/gpu/src/rows.rs:412-435`). When one is full, the page
shows an error and doesn't start. "Fails at" is the first kind that no longer fits (R from M).

| Limit | Room | Real fails at | Test fails at |
| --- | ---: | ---: | ---: |
| Words of field maps | 12.6 M | 14 | 443 |
| Pipelines kept for land and models | 192 | 19 | 24 |
| Words about textures | 65,536 | 24 | 62 |
| Draw lists, 246 left for zones | 256 | 24 | 31 |
| Models | 16,384 | 28 | 942 |
| The shader queue's table | 512 | 45 | 57 |
| Fields of plants | 128 | 50 | 215 |
| Lamps | 4,096 | 62 | 153 |
| Shapes of plants | 2,048 | 92 | 570 |
| Materials | 8,192 | 134 | 114 |
| Spaces | 1,024 | 921 | 428 |

All of them refuse to start, except the pipelines, which fail quietly:

- **Pipelines** (`crates/gpu/src/scheduler.rs:61-70`, `next_start`). Every frame draws every
  list of every kind (`crates/gpu/src/renderer.rs:749-761`), and that marks its pipeline as
  just used. So none can make way for another. Past 192 the rest never compile, and
  `World::settled` (`world.rs:1056`) stays false for ever. zonegen's README saw this twice
  at 32 kinds, with an older page.
- **Skies.** A sky is only marked as used while it is seen, so skies are what makes way.
  They are asked for once, at the start (`world.rs:587`), and never again. From 17 real or
  22 test kinds on, a zone can lose its own sky and wear the engine's until the page is
  loaded again (R). No error is shown. This one is a plain bug.

At nine real kinds the field maps are already 72% full (M).

## 4. Grows with the number of kinds, without a limit

**Download, disk and start**

| What | Where |
| --- | --- |
| Every file is fetched whole, one by one in each loader | `loader.rs:210-257` |
| Nothing is drawn before all four loaders are done | `world.rs:325-354` |
| All files stay in the browser's storage, no limit | `store.rs` |
| Other worlds' files go only after all is down | `store.rs:143` |
| One open file handle for each kind, for ever | `store.rs:43-55` |
| Storage refused or full: the whole file as a Blob | `store.rs:163-253` |
| Perhaps a second copy in the browser's cache (R) | fetch of `.wshard` |
| Cache check trusts a list of 250 entries | `steps.rs:110-125` |

**Memory**

| What | Where |
| --- | --- |
| Front of each file, leaked on purpose, and links | `zone.rs:315-342` |
| All facts, poses, spaces and shader text | `world.rs:119-134` |
| Costs, held three times: loader, facts, streamer | `world.rs:1567-1570` |
| Without a `.tables` file: the whole file, once | `zone.rs:351-359` |
| Unpacker's scratch, 0.3 MB for each kind * | `format/src/codec.rs:183` |
| Row, menu card and shader names for each kind | `web/loading.js`, `menu.js` |

Wasm memory never shrinks, so "once" counts for good: 157 MB for Sky Reach (M). The worlds
of 9 to 1,000 kinds have no `.tables` files at all.

**On the card.** The pools' total is fixed, but part of the page pool is taken for good: one
record for each kind, one page for each block of zones, and all pages of all plants
(`world.rs:1490-1493`). That is 14 MB with 9 kinds, 69 to 92 MB with 1,000 and 379 to 527 MB
with 6,561, out of 805 MB (R). Detail pays for it.

**Work in every frame, over all kinds** (R; not timed):

| What | Where |
| --- | --- |
| Poses all movers, writes all carried lamps | `world.rs:1459-1474` |
| Looks up ground pictures and plants' pictures | `world.rs:1160-1183` |
| Asks each pipeline whether it is ready | `world.rs:1060` |
| One indirect draw for each list, empty ones too * | `renderer.rs:749-761` |

Truly fixed on the card: pages, tiles, the 16 places for final colours, bind groups, and
the list of copies. Fixed in memory: rings of frames and jobs (18 MB), solid shapes (32 MB
for 9 kinds, `crates/touch/src/pool.rs`), tickets, and logs, except the one in section 6.

## 5. Grows with the number of cells

| What | Size | |
| --- | --- | --- |
| World file, 81 x 81 | 9.8 MB | M |
| Fetched and parsed by all four loaders | 39 MB | R |
| Block pages kept after they are on the card | 13.3 MB | R |
| Each loader also builds those pages itself | 53 MB | R |

Places: `loader.rs:186-193`, `layout.rs:21-34` and `96-146`. Only the first loader's copy is
used. The menu reads the file's front part once more (`web/menu.js`, `learnWorld`).

- **A hard limit:** 7,680 zones and blocks together. 81 x 81 needs 7,371 (R). 100 x 100
  refuses to start. The streamer itself allows 50,000 (`crates/stream/src/brain.rs:622`).
- **Loops over all cells:** entries and rooms (`world.rs:1350`), plants (1223), parts that
  move (1477), a linear search up to five times a frame for the sky (917), and final colours on each
  change of cell (592). All cheap at 6,561, none of them fixed.

## 6. Grows with time and distance

1. **Unpacked segments** (`zone.rs:37`, `516-535`): each visited kind keeps its last 16, up
   to 4 MiB, until the page closes. Four loaders hold up to 4.2 GB after 1,000 kinds (R).
2. **The page's list of card errors** (`page.rs:794-796`): one text for each frame with a new
   error, without end. The engine's own log keeps eight.

3. **Lists of calls and warnings that wait** have no end either (`page.rs:61-117`, `795-818`).
   Late answers of the loaders have no limit in bytes. *

I found no other leak. There is no service worker, IndexedDB or Cache API in use.

\* Found by the second auditor, Astra, who worked apart from me (`fixed-size-audit-astra.md`).
Our counts of the test zones agree. Astra sees 32 kinds fail on the draw lists, as I do.

## 7. The fixes, smallest first

"Covered" is what I could find in the docs and commits on 22 December.

| # | Fix | Covered |
| ---: | --- | --- |
| 1 | Keep only the last few card errors | nobody |
| 2 | Ask again for a sky that was thrown out | nobody |
| 3 | One small store of segments for each loader | loaders |
| 4 | One loader reads the world file | loaders |
| 5 | Move and light only kinds that are drawn | nobody |
| 6 | Touch and check only pipelines that are drawn | nobody |
| 7 | Files on demand, under a disk limit | loaders |
| 8 | Fly before everything is down | loaders |
| 9 | Seats in the page, for all a kind holds | decision only |
| 10 | Pipelines and draw lists by seat | plan, step 7 |
| 11 | Loops over cells in reach, not all cells | nobody |
| 12 | World file in parts, menu too | plan, step 5 |

"Loaders" is the rebuild of the loaders, which started today. "Plan" is
`big-streaming-opus.md`, section 6.

**What the seats leave out.** Far records, plants' pages, skies, shader lists, names and the
fronts of the files are not in the seats of b1d3aed. A count of seats is also not enough:
24 zones like Nalati would need 96 M words of field maps, and there is room for 12.6 M (R).
So each table needs a budget in words as well, and one rule for who leaves.

## 8. Why we missed it for so long

1. Every world we flew had 9 or 10 kinds, copied over 6,561 cells. "A big world" was always
   tested with cells, never with kinds.
2. The page's type is a list of kinds, filled once at the start. Holding everything is what
   that type does by itself; nobody had to decide it.
3. The limits are sums checked when the page starts, with a warning at 70%. They tell you
   that a world is too big, not that the design is wrong.
4. architecture.md section 7 said it openly: "impossible for thousands, so it will go". It
   was written down as later work, with no test and no date.
5. The one test of the pools checks their total on the card, which really is fixed.
6. The gate `flight kinds` exists, but I found no record of a flight, and it looks only at
   memory. `Brain::bytes` (`crates/stream/src/brain.rs:923`) leaves out the costs' contents.

## 9. One check for each

Native tests run without a browser, so they can stop a build. The flown ones need a page.

| Item | Check that fails the day it grows |
| --- | --- |
| Models, lamps, fields | Fill seats with 9, then 1,000 kinds: same bytes |
| Budgets | Seat the heaviest zones: nothing over, none refused |
| Pipelines, draw lists | 1,000 kinds requested: at most the budget live |
| Skies | Throw a sky out, come back: it is there again |
| Facts, shader text | Allocator count after 1,000 kinds in and out |
| Segments | Loader visits 1,000 kinds: same bytes as after 9 |
| Disk | Store with a small limit: never over, old files go |
| Download before flying | Bytes at the first frame, 9 against 1,000 kinds |
| Work each frame | Count kinds and cells looked at, not time |
| Cells | The same flight over 33 x 33 and 81 x 81 |
| World file | Count of requests for it: one |
| Error list | 10,000 errors in: at most eight kept |
| Whole page | `flight kinds`, with disk, bytes and start added |

The type that would have made it impossible: a table that is made with a number of seats and
can only be written through a seat, so that no code can hold a list by kind.

## 10. The streamer's replay, and what is not measured

| Native, long flight (M) | 9 | 32 | 128 | 1,000 | Boxes | Small | Seats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Page slots wanted, of allowed | 31% | 56% | 94% | 119% | 116% | 118% | 127% |
| Pages that came too late, thousands | 0 | 0 | 1 | 32 | 38 | 56 | 53 |
| Lowest detail | 53% | 53% | 53% | 47% | 51% | 30% | 34% |

*Boxes, Small, Seats:* 1,000 kinds with the boxes of 31874a7, then also 26,000 slots (22,100
allowed), then also seats. Else 41,779 are allowed. All fail, and the first four also run out of
room for triangles.
Memory stays the same, but different zones share no pages, so detail pays. Boxes save little.
- Nothing was seen in a browser: cache, real memory and times need the flown gate.
- The mean of nine or five kinds, repeated, stands for all others; heavier zones get less far.
