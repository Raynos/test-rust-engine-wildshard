# The 1 GB plan: an engine that never uses more than 1 GB of RAM and 1 GB of video memory

> Written by: Claude, 29 December 2026, for Jake. Part of [Engine 2.6](engine-2.6.md), objective 5. It replaces the marks and the
> order of [memory-plan.md](memory-plan.md); what was measured there and in [memory.md](memory.md) stays valid.

Jake, 29 December, word for word:

- "it just has to use less memory"
- "of course it will never achieve the goal if its removing 1mb at a time lol"
- "it has to come up with a mega plan of how to make the engine never use more then 1.5gb statically", "by whatever means that is"
- "and then fit all the zones inside of it", "by hot loading / swapping them from disk to RAM/VRAM as needed"
- "if that means deleting a lot of textures and doing procedural graphics do that"
- "if you come back and say "hey we need 1GB of RAM & 1GB of VRAM to run this" then sure i'll accept that"
- "obvousily on phones its completely different."
- On 1.3 to 1.45 GB of video memory: "breath of the wild was done iwht 1GB make it look even better then it looks today on 1GB"

**The picture has to get better than today, not plainer. Since 30 December the limit for video memory is 1,450 MB: chapter 1a.**

## How to use this file

- **Builders:** read chapters 1 to 4, then your own piece in chapter 9. Chapter 10 says in which order and who owns which file.
- **Where chapters differ, chapter 10 counts.** It was written last, by somebody who read all four designs against the code.
- **The lead:** chapters 3, 10 and 12. Tick a piece off in chapter 3 when its number is measured, with release and date.
- **Marks of the numbers:** measured, read, reckoned, guess. A reckoned number never closes a piece.

## 1. The goal

| On a computer                     |    Limit | Today, highest moment weighed |
|-----------------------------------|---------:|------------------------------:|
| RAM: all Chrome processes but the | 1,000 MB |                      1,256 MB |
| graphics one                      |          |                               |
| VRAM: Chrome's graphics process,  | 1,000 MB |                      5,111 MB |
| driver in it                      |          |                               |

- **Place:** Apple M5 Max, window 3456 x 2234, a fresh headless Chrome. Both on the flight into the city, 29 December. The highest of nine
  visits with 59, 59.1 and 59.1 without its second pass; 59.1 as it is online reached 1,204 MB of RAM.
- **At every moment:** loading, arriving, a far jump, fast flight, the border of the two heaviest zones, the market, one hour of play.
- **Phones have their own limit,** 850 MB in all on an iPhone 13 (chapter 8).
- **Done when:** ten places, a jump between all of them, a flight across three borders and one hour of play stay under both limits in
  three visits each, and Jake has seen the picture and said yes.

## 1a. The limit since 30 December 2026: 1,450 MB of graphics memory

Jake, 30 December, on the 1.3 to 1.45 GB these pieces were reckoned to end at: "ok well 1.3 to 1.45gb on paper is fine", "thats a good enough progress".

- **Graphics memory: at most 1,450 MB** at the highest moment, measured from outside and not reckoned. RAM stays at 1,000 MB. The picture stays at least as good
  as today, and gets better where light and air can do it. Phones keep their own limits.
- **It replaces the 1,000 MB of graphics memory** wherever this file still names them. Nobody has to look for the 300 to 450 MB that had no name.
- **The first trial is Nine Dragon City,** everything together and off by default: the cap from the first frame on, stores made once, packed shapes, a coarse form
  that never leaves the card. The full city has to run on a computer with 8 GB too.

**Fixed shares, MB, first version.** A store may use its share and no more. Whoever needs more names the store that gives it.

| Store                             | Share | Today, seen     |
|-----------------------------------|------:|-----------------|
| Driver's working blocks           |   340 | 436 to 524      |
| Chrome's graphics process         |   140 | 137 to 148      |
| Driver, mapped                    |    70 | 62 to 74        |
| Window pictures                   |   160 | 192 to 220      |
| Scene, history, glow, clouds      |    95 | 134, two passes |
|                                   |       | 533             |
| Sun's shadow                      |    38 | 38              |
| Corners, cap .6 M a pass, .85 M   |   105 | 339 to 1,021    |
| in all                            |       |                 |
| Triangle list                     |    16 | 147             |
| Fine shapes, packed               |   160 | 404 to 635      |
| Coarse form, always there         |    20 | 0               |
| Picture tiles                     |   110 | 168 to 268      |
| Small stores and people           |   130 | 156 to 221      |
| Upload                            |    20 | in others       |
| Reserve, never lent               |    46 | 0               |
| **Sum**                           | 1,450 |                 |

- **Not ours to hold:** the first four rows, 710 MB, are Chrome's and the driver's. The blocks have never been seen under 294, and the real page stands about
  100 over its share. If they stay there, the reserve is gone and 50 to 140 are missing.
- **Ours by construction:** the other 694, and the reserve.

## 2. What is known since this morning

| Test, Pine Hollow's wood, 59.1, one visit each | Driver's store for corners |
|------------------------------------------------|---------------------------:|
| no cap (3.5 million triangles drawn)           |                   1,289 MB |
| 1,280,000                                      |                     137 MB |
| 640,000, two visits                            |                73 and 74 MB|
| 500,000                                        |                     136 MB |

- **The cap works.** Read the capped rows as "about 70 to 140 MB".
- **One heavy picture is enough to break it:** one picture of 7.9 million triangles took the store from 74 to 935 MB. It still stood there
  after 30 seconds and was back at 78 after 60. So the cap holds for EVERY picture, from the first one on.
- **The cap alone isn't enough.** The graphics process hardly falls below 2,500 MB, because our own stores and the driver's working memory
  don't follow the triangles.
- **The driver's working memory has a floor of 294 MB, not 176** (measured, small page, three visits each, no spread). Drawing alone
  holds 21 blocks of 8 MiB, one counting step a picture 14 more, in whatever order and also when one waits for the other. The engine
  can't do without counting steps. It holds 52 to 54 blocks itself, so about 150 MB are still unexplained.

### What that means for the limit

| VRAM in Pine Hollow, highest moment, reckoned   |       MB |
|-------------------------------------------------|---------:|
| Today, resting at 3456 x 2234, no cap (measured)|    3,959 |
| After wave 2                                    | 2,120 to 2,270 |
| After wave 3, the unexplained 150 MB cured      |    1,300 |
| After wave 3, they stay                         |    1,440 |

- **1,000 MB of VRAM is not reached by these fourteen pieces.** The honest reckoning is 1,300 to 1,450, without a reserve. Jake was
  asked and keeps the 1,000. So 300 to 450 MB more have to be found; chapter 10 has the sum line by line and counts wherever
  chapter 5 says something else.
- **1,000 MB of RAM is possible.** It hangs on about 275 MB without a name that exist only while loading (commit 8, small, early).
- **Where the next 300 MB of VRAM could come from,** none of it designed yet: three window-size pictures nobody has explained (93), the
  unexplained driver blocks (150), Chrome's own part (137, of which 42 is one block handed over by the page), and a smaller canvas.
- **Waves 1 and 2 are worth building whatever number Jake chooses.**

## 3. The fourteen pieces

| #  | Piece                           | Wave | Picture changes  | State       |
|----|---------------------------------|-----:|------------------|-------------|
| 1  | The kept second pass let go,    |    1 | no               | in work     |
|    | 372 MB in the city              |      |                  |             |
| 2  | Loaders: fewer, with a limit on |    1 | no               | not started |
|    | what's under way                |      |                  |             |
| 3  | People nobody sees aren't drawn |    1 | no               | not started |
| 4  | Every store made once, at the   |    1 | no               | not started |
|    | size it needs                   |      |                  |             |
| 5  | Shapes at 14 bytes a triangle,  |    2 | no               | not started |
|    | was 71                          |      |                  |             |
| 6  | The corner at 48 or 40 bytes,   |    2 | no               | not started |
|    | was 80                          |      |                  |             |
| 7  | Load only what really shows     |    2 | no               | not started |
| 8  | The cap, by choosing coarser    |    2 | no, at 2 million | not started |
|    | pieces                          |      |                  |             |
| 9  | A smaller scene, sharpened from |    3 | yes              | not started |
|    | earlier pictures                |      |                  |             |
| 10 | Budgets for grass, trees and    |    3 | yes              | not started |
|    | people                          |      |                  |             |
| 11 | A coarse form of all 27 zones,  |    3 | after a jump     | not started |
|    | always loaded                   |      |                  |             |
| 12 | The tool refuses a zone over    |    3 | no               | not started |
|    | its budget                      |      |                  |             |
| 13 | All zones inside their budget   |    3 | yes              | not started |
| 14 | The city's house fronts, one of |    3 | yes              | not started |
|    | a kind                          |      |                  |             |

- **Waves 1 and 2 may start now.** Each new part sits behind a switch that is off until its number stands.
- **Wave 3 as written here is void** (Jake, 29 December): a softer scene, thinner grass and plainer trees are not wanted. Nobody builds
  pieces 9, 10, 13 and 14 from this text. Wave 3 is thought out anew: the looks are to come from light, air, colour, outlines and wind,
  which cost little memory. What chapters 7, 9 and 10 say on wave 3 stays as research. Pieces 11 and 12 change no picture at rest.
- No zone is changed or cooked for this plan before Jake has said yes to the new wave 3. Until then the cap stays at 2 million.

## 4. The rules of the design

1. Every store is made once, at full size, before PLAY. Nothing is made or enlarged after it.
2. Full means coarser. One number raises the allowed error everywhere, from 5 % free on. Never a hole, never more memory.
3. The cap counts every triangle, people and shadows included. In wave 2 it is 2 million, so that the picture stays as it is. In wave 3
   it is 0.6 million in one pass and 0.85 million in all. It goes up only with a measured number.
4. A coarse form of the whole world never leaves the card.
5. Disk holds what was visited, RAM what comes next, the card only what the view needs.
6. Every trial is judged by its highest moment, RAM and VRAM apart, in three visits.
7. Everything new can be switched off, and the zone files that are online keep working.

## 5. The fixed budget

**This is the target.** It was written before the code was read closely; the sum in chapter 10 is the newer one. Its line for the driver, 176 MB, is ruled out since then: the floor is 294.

Marks: **m** measured, **s** read in source or on the web, **r** reckoned, **g** guess.

**VRAM, MB.** V = Village at rest, release 59, 105 s. C = city at rest after the flight in, release 59.1. Both 3456 x 2234, one visit each. The city visit failed the bench's own check because of a script error, so take it as a hint.

| Store                        |    V |     C | Fixed | Fixed known by   |
|------------------------------|-----:|------:|------:|------------------|
| Chrome's graphics process    |  137 |   148 |    95 | r, 1             |
| Driver's working blocks      |  436 |   524 |   176 | m bare page, 2   |
| Driver, mapped               |   74 |    62 |    40 | m, range 28-55   |
| Driver's store of corners    |  339 | 1,021 |    90 | r, 3             |
| Window pictures              |  220 |   192 |   160 | r 67 + m 93, 4   |
| Scene, history, glow, clouds |  134 |   533 |   100 | r, 5             |
| Sun's shadow                 |   38 |    38 |    28 | r, 8 strips      |
| Triangle list                |  147 |   147 |    16 | r, 6             |
| Coarse world, always         |   in |    in |    20 | r, 7             |
| Fine shapes                  |  647 | 1,016 |    72 | r, 8             |
| Picture tiles                |  168 |   268 |    88 | choice, 9        |
| Small stores                 |  156 |   221 |    48 | r                |
| People                       |   in |    in |    26 | r, range 24-45   |
| Upload                       |   in |    in |    12 | s, own ring      |
| Reserve, never lent          |    - |     - |    29 |                  |
| **Sum**                      | 2,496| 4,170 | 1,000 |                  |

"in" = counted in another line of the same column.

- **1:** 137 less one block of 42 MB that the page hands over. Its maker is unknown.
- **2:** 176 was seen only on small pages. **This line is the open question of the whole plan.**
- **3:**
  - At a cap of 1.28 M triangles the store held 241 MB at second 3 and 137 at rest, with today's 80 bytes a corner (m). At 1.1 M that is about 210 (r).
  - A corner of 40 bytes brings it to about 0.43 of that, so 90 (r, between the 24- and 48-byte points in docs/memory.md).
- **4:** four pictures of 4.2 M dots, plus three of the window's size that nobody can explain. A small page without the engine has none (m). If they go, 62 to 93 MB come free.
- **5:** 2.78 M dots x 16 bytes = 45, history 34, glow and hiders' depth 15, clouds 7.
- **6:** 1.1 M triangles x 3 corners x 4 bytes = 13, rounded up.
- **7:** see section 7: 11.6 MB, and the rest for merged parents of many squares.
- **8:**
  - A simulation with the real shapes held 48 MB on a Village turn at 1,117 rows of dots, and 97 to 111 at 2,234 (m, docs/research/big-size-opus.md section 4). At our 1,340 rows that is about 60, and about 92 from 400 m up (r).
  - So 72 + 20 fits on the ground and is just enough from the air.
- **9:** 5,371 tiles.
- **Ours by construction: 403 MB.** The other 568 are Chrome's, the driver's, and pictures that Chrome manages for us.
- **If the blocks stay at 436 to 524, the sum is 1,231 to 1,319 without a reserve.**

**RAM, MB.** Today = Pine Hollow's wood, release 59.1, one visit, at rest and at second 3 after PLAY.

| Store                      | Rest | Peak | Fixed | Fixed   | Known by  |
|                            |      |      |  rest | loading |           |
|----------------------------|-----:|-----:|------:|--------:|-----------|
| Browser, network, storage  |   90 |   96 |    98 |      98 | m         |
| Chrome's small page parts  |   65 |   65 |    65 |      65 | m         |
| Drawing worker             |  210 |  210 |   170 |     170 | m, goal r |
| People's worker, page      |   24 |   24 |    28 |      28 | m         |
| Loaders                    |   48 |  194 |    55 |     110 | m, goal r |
| Music                      |   25 |   25 |     5 |       5 | r         |
| JavaScript, leftovers      |   88 |  100 |    60 |     100 | m rest, g |
| Without a name             |  146 |  421 |   190 |     390 | r, goal g |
| Ring of ready shapes       |    0 |    0 |   150 |       0 | choice    |
| Reserve                    |    - |    - |   179 |      34 |           |
| **Sum**                    |  696 | 1,135| 1,000 |   1,000 |           |

- 194 for four loaders was measured on an older page.
- "Without a name" is what is left over, not a measured store. About 275 MB of it exist only while loading. That line decides the RAM side.
- The city's arrival is higher still, 1,204 to 1,249 (m, three visits, one each of 59, 59.1 and 59.1 with one pass). The same cures bring it to about 1,050 (r). **So the city also needs the byte limit in section 4, and that is unproven.**

## 6. Why it can never go over, and how it swaps

### The rules and the worst moments

**The rule for each store**
- **Shapes, tiles, small stores, people, upload, scene:** made once at full size behind the loading picture. Nothing is made or enlarged later. Today pages, tiles, kept pictures and figures still grow. Growing also holds old and new at once.
- **Full means coarser:** one number raises the allowed error everywhere until all fits. It starts at 5 % free, not at full. This works today only for one store size (crates/client/src/steering.rs:93); it must run for every size, or a small store leaves holes.
- **Triangles:** at most 2 M in wave 2 (chapter 4, rule 3), counted on the card.
  - It holds from the very first picture, and people count too.
  - The card picks coarser pieces until the sum fits. Today the list is just cut off at the end, and whole materials vanish (share.wgsl:45-47).
- **Uploads:** three buffers of 4 MB of our own. Chrome's own way of uploading has no upper limit (s).
- **Dots:** at most 4.2 M on the canvas and 2.78 M in the scene, whatever the monitor. Today the largest size has no limit (crates/client/src/share.rs:12).
- **RAM:** at most two loaders, and at most 60 MB on the way at any time. A loader that would pass that waits. The ring fills only after loading, and is given up before the next jump.
- **Zones:** the build tool refuses a zone over its budget. Today it only warns (crates/cook/src/needs.rs:102).

**What no rule of ours can hold:** Chrome and the driver. The page can't read their size. So each new Chrome and macOS version gets a ten-minute weighing, and an unknown version starts one step lower.

**The worst moments, MB**

| Moment                 | Today VRAM  | Today RAM   | Plan VRAM | Plan RAM |
|------------------------|------------:|------------:|----------:|---------:|
| Village, after PLAY    | 3,215-4,187 |   908-1,052 |       971 |      966 |
| Jump into the wood     | 4,336       |       1,203 |       971 |      966 |
| Flight into the city   | 3,830-5,111 | 1,204-1,249 |       971 | 1,050, 1 |
| City at rest           | 2,995-4,181 |     819-962 |       971 |      821 |
| One heavy picture      | +860, 32 s  |           - |   can't be|        - |
| Border of two heaviest | not weighed | not weighed |       971 |   966, g |

- "Today" is measured, one visit each. The plan's VRAM is the budget without its reserve (r). It is the same everywhere because the stores never change size.
- **1:** over the limit until loading is throttled by bytes. Then 1,000 by rule, at the price of a slower arrival.
- **Open:** in one capped visit VRAM jumped by about 1,100 MB for under one second right after PLAY, although no picture passed 500,000 triangles (m). Nobody knows what it was. The table is wrong until that is found.

**A border costs nothing extra by design.** There are 9 seats at full detail, the next ring is at medium, and the rest is the coarse world. A second heavy zone only makes both a little coarser.

### Swapping: disk to RAM to the card

| From, to        | What                | When             | How fast          |
|-----------------|---------------------|------------------|-------------------|
| Net to disk     | whole zone files,   | first visit,     | the player's line |
|                 | at most 1,000 MB    | then ahead       |                   |
|                 | (s)                 |                  |                   |
| Disk to RAM     | groups of shapes,   | needed next, in  | 35-39 MB/s a      |
|                 | tiles               | flight direction | worker, first (m) |
| RAM to VRAM     | up to 8 MB a        | when it shows    | 72 MB in about 9  |
|                 | picture             |                  |                   |
|                 | while opening (s)   |                  | pictures (r)      |
| VRAM to nowhere | what shows least    | below 5 % free   | at once           |

- **Unpacked once.** The first time, a shape is turned into the card's form and stored on disk that way. From then on it's only a copy.
- **What gets loaded.** The card reports which pieces really had a dot in the picture. Near the ground only 360 of 16,072 loaded pages in view show anything, at 60 m 2,276, at 400 m 8,853 (m).
- **How much moves.** Turning brings in 41 to 145 MB/s, flying at 500 m/s 24 (m, simulation). The disk's copy can feed that. The network can't.
- **Walking:** nothing to see.
- **Quick turn:** in the simulation up to 3.4 % of the picture was too coarse, for at most 16 pictures in a row. It was never a hole, and never more than 4 times the allowed error.
- **Far jump:** old zones drop to coarse first, then the new ones load. One sees the coarse land at once. It is sharp after roughly 0.5 s from disk and 2 s or more from the network (g).
- **Fast flight:** the allowed error rises with the speed, only what lies ahead is fetched, and the sharpest textures wait until one slows down.

## 7. The zones, and what one will see

### Fitting every zone in

**The budget for one zone**

| What                                | Limit                 | Known by   |
|-------------------------------------|-----------------------|------------|
| Triangles in its worst view         | 600,000 in one pass   | choice     |
| - land and houses / trees           | 200,000 / 170,000     | g, a split |
| - grass / people / water, rest      | 90,000 / 80,000 / 60,000 | g       |
| Coarse form at 4 m of error         | 800 KB                | s, 1       |
| Coarse form at 2 m of error         | 2,000 KB              | s, 1       |
| Its own picture tiles               | 5,000                 | r          |
| Shaders that need private memory    | none                  | r          |

1: docs/research/big-size-opus.md, section 8.5.

**How far over.** "Drawn" is the worst place in release 57 (m). Coarse KB is in the new form (m on December files, the city r). Bold = over.

| Zone        | Drawn M | Times 0.6 M | Coarse KB | Own tiles |
|-------------|--------:|------------:|----------:|----------:|
| Nalati      |   10.12 |    **16.9** |       316 |     1,782 |
| Dunes       |    9.49 |    **15.8** |       151 |     1,359 |
| Pine Hollow |    8.36 |    **13.9** |       649 |     3,802 |
| Sky Reach   |    7.89 |    **13.2** |       667 |       350 |
| Village     |    4.27 |     **7.1** |       130 |     1,366 |
| Driftwood   |    2.99 |     **5.0** |       185 |     1,865 |
| Mossgate    |    1.83 |     **3.1** |       225 |     1,272 |
| City        |    1.18 |     **2.0** | **1,120** | **8,581** |
| Brasscap    |    0.53 |         0.9 |       175 |     1,778 |
| Cratefall   |    0.39 |         0.7 |       487 | **5,342** |

**What brings each inside**

| Zone        | Goes unseen         | Coarser or replaced      | By         |
|-------------|---------------------|--------------------------|------------|
| Pine Hollow | hidden trees; 440k  | spruces half from 105 m; | tool       |
|             | of unseen people    | cards past 330 m         |            |
| Nalati      | hidden: not counted | grass budget, far trees  | tool, eye  |
| Dunes       | -                   | neighbours seen from the | tool       |
|             |                     | air as merged parents    |            |
| Sky Reach   | leaves in crowns    | crowns; far islands      | tool, eye  |
| Village     | leaves in crowns    | grass 4.3 to 0.1 M; oaks | tool       |
| Driftwood   | -                   | trees; deep ground       | tool       |
| Mossgate    | -                   | trees                    | tool       |
| City        | behind walls        | one front a kind; far    | **hand**   |
|             |                     | blocks merged; pictures  | and tool   |
| Brasscap    | -                   | only the new form        | tool       |
| Cratefall   | -                   | tiles cut by 7 %         | tool       |

- **How much goes away unseen is known only for the wood.** There 6.6 M triangles are sent and 0.42 M lie in pieces that show (m). Today's two-pass method gets down to 1.9 M. With people cut to 80,000 the wood needs about 0.5 M (r), so 0.6 M can carry it if hiding gets nearly perfect. The rest must come from coarser trees.
- **Nalati, Dunes and Sky Reach:** nobody has counted what is hidden. They will show the cap most. If their pictures are clearly worse, 1.0 M a pass costs about 60 MB more of corners (r), and that isn't in the budget.
- **City by hand:** 386 fronts of 197 kinds, 34.2 to 13.5 MB of file (r). Its people and signs keep their triangles first.

**The 17 small zones.** The number is all their triangles with every copy, in thousands (s, cook logs). "-" = not found.

| Zone               | k   | Zone                 | k   |
|--------------------|----:|----------------------|----:|
| alien-plain        | 212 | mosslight-ruins      |   - |
| clockwork-canyon   | 363 | night-market         | 597 |
| coral-drift        | 490 | patchwork-fairground | 288 |
| desert-ruin        | 488 | saltwind-lighthouse  |   - |
| ember-forge        | 375 | sky-harbor           | 350 |
| fossil-badlands    | 309 | sky-race             | 340 |
| frostline-peaks    | 392 | starfall-observatory | 357 |
| jungle-ziggurat    | 348 | thin-ice             |   - |
| lantern-bayou      | 493 |                      |     |

- **The 14 counted ones fit even if the whole zone is drawn at once.** Their tiles (20 to 197 each) fit too.
- Their coarse form is about 443 KB each on average (r: 135 pages x 16 KiB x 14.2 / 71). By tool only.
- **All coarse forms together:** nine zones 3.0 + city 1.1 + small ones 7.5 = 11.6 MB (r), so the 20 MB line holds. 4 m of error is a safety net and not a picture: close by it's a blob.

### What one will see

- **Sharpness (the most visible change).** The scene is drawn at 0.6 of the window's width, which is 36 % of today's dots. Earlier pictures sharpen it. Standing still it gets close to today. Moving, thin leaves, ropes and grass look softer or smear a little. The engine has no such step yet.
- **Shapes.** Allowed error stays at 1.7 dots, but of the smaller picture, so about 2.8 dots of the window (r).
- **Grass.** Today the Village meadow draws 4.3 M triangles, mostly grass. It gets about 90,000. Close by it stays thick. Past about 30 m it's thinner and the ground's colour takes over.
- **Trees.** Crowns get coarser from 40 to 100 m on. Past about 330 m they are simple cards, which look flat from above.
- **Textures.** Zones at walking height stay about the same. The city wants 12,700 to 16,000 tiles and gets about 5,000. At the smaller scene the wish roughly halves (r), so walls and signs there stay somewhat blurred.
- **Materials.** The city's houses must share fronts, so one will see houses repeat. Small repeated things lose their own baked light.
- **People.** The near ones are as today. Farther ones share a few bodies in different colours, move more simply, and at most 96 are drawn as bodies at once. The rest are flat figures.
- **Ground.** It stays as it is: grass is already a formula, and ground is the smaller part of the triangles. Ground from heights is a later option and not needed for the limit.

**Where one would notice it most:** walking through Pine Hollow's wood, the open grass of Nalati and the Village, and the Night Market's walls and crowd.

## 8. Phones

- **Limits:** Safari ends a page at about 1,536 MB. The team wants at most 850 to 900 MB, and measured 800 to 841 at most in the city (m, iPhone 13). Safari's own graphics process has a limit of 300 MB (s, docs/low.md).
- **Same files, same rules.** The phone simply stops at a coarser step.

| iPhone 13, MB            | Today | Fixed | Known by        |
|--------------------------|------:|------:|-----------------|
| Shapes                   |   134 |    64 | r, new form     |
| Tiles                    |    71 |    71 | s               |
| Triangle list            |    34 |     8 | r               |
| Small stores             |    60 |    45 | r               |
| Rest of the page, WebKit |   542 |   542 | r, what is left |
| Reserve                  |     - |   120 |                 |
| **Sum**                  |   841 |   850 |                 |

- The freed 111 MB can go into more detail instead. That's a choice for later.
- **Cap:** start at 350,000 triangles in all passes (g). The thesis's 150,000 to 200,000 is far below today's list, which holds 2.66 M (s).
- No history on phones at first. The 40-byte corner needs a check on iOS.

## 9. How each piece is built in the code

Written against the code of 29 December. Line numbers move, names stay. Where chapter 10 corrects a design, chapter 10 counts.

### 9.1 Shapes and corners (pieces 5 and 6)

Marks: **[c]** read in the code or counted by me from files, **[r]** reckoned, **[g]** guess. Paths are under `this repo`, main 41cb8d2fc.

**The three things to know first**
1. **14 bytes can't be reached with today's zones.** It counts on *finished light*, and `docs/format.md` §12 says "No zone ships finished light, and none may". It also counts on morph ends that lie in other groups.
2. **71 is out of date.** I counted the `PAGE` table of ten r59 files (58.1 M triangles, 171,285 pages) [c]. Pages now lie in 2 KiB pieces, so shapes take **40.2** bytes a triangle. Near pages add up to 25.0, averaged over all triangles.
3. **Don't draw the existing `write_card` form.** `docs/card-points.md:6` already says unpacking it per corner takes 3.8 times as long, without its measurement. No branch reads `write_card` in `gpu` or `client` [c].

**My proposal:** pack each page losslessly, all numbers of a point side by side. That gives about 21 to 28 bytes for shapes [r] and about 10 for near values [g]. So it halves the store, not a fifth.

#### 1. How it works today

**File to card**
- The zone file holds groups. `Maker::page` (`format/src/zone/today.rs:893`) and `lay` (`:1445`) turn them into 16 KiB pages.
- `Bench::make_from` (`client/src/plan.rs:323`) does, per page: make, `check_page`, `patch`, `note_ball`. Old shards pass the same place.
- `patch` (`client/src/zone.rs`, ends with `number_clusters` at `:792`) marks other groups' clusters `SKIP` with 0 triangles.
- `page_kib` (`gpu/src/rows.rs:538`) reads the used KiB from the header. The streamer charges exactly that (`stream/src/blocks.rs`), and `world.rs:2108` uploads only that.
- So **if the loader's page gets shorter, streamer, allocator and upload follow by themselves.**

**On the card**
- Page: header 64 bytes, clusters 64 each, points 20, triangles 4. Near page: 16 bytes a point.
- `fill.wgsl:71` writes indices `(seen row << 6) | point`.
- `vs` calls `ws_corner` (`entry.wgsl:93`), which calls `ws_cluster` (`world.wgsl:145`) and `ws_point` (`entry.wgsl:82`), twice while morphing.
- A corner at rest reads about 15 page words today (10 of the record and header, 5 of the point), not 5 [c].
- A morph end is a point number **in the same page** and is read in the reader's own cluster frame (`entry.wgsl:110`).

#### 2. The design

##### 2.1 Piece 5: the tight page

Who makes it: **the loader, on every arrival, never on disk.** `cook`, zone files and downloads stay as they are. The packed files are smaller than any card form, so keeping it would only cost disk and RAM.

Everything the cut steps read stays in place: header, the 16-word records, near pointer, stamp. Only what lies behind the records changes.

| Part                     | Content                                           |
|--------------------------|---------------------------------------------------|
| Header                   | `version` = 2; `reserved0` = words used           |
| Records, 16 words        | as now; bits 10-21 of word 11 = first word of the |
|                          | cluster's bits                                    |
| Tails, 8 words a cluster | at `page + 16 + 16 n + 8 i`                       |
| Bits                     | triangles, then points                            |

| Tail word | Content |
|---|---|
| 0 | widths: x, y, z, u, v 5 bits each; end 3; corner 3 |
| 1 | widths of 8 bytes, 4 bits each: r, g, b, glow, normal x, y, sun, sky |
| 2, 3 | lowest x, y, z, laid out like point words 0 and 1 |
| 4 | lowest u, v |
| 5, 6 | lowest colour bytes; lowest normal and light bytes |
| 7 | bits a point 8; first bit of the points, from the cluster's bits, 12 |

- **Each cluster is complete in itself.** Behind its own points lie the ends it needs that aren't own points, in the same frame. An end is a 7-bit number in that list. This solves the problem noted in `tight.rs` (branch ref `refs/kept/pages-tight-count`): "an end may be any point of the page, whose cluster nobody names".
- An end shared by two clusters is stored twice. I reckon 10 % more [g].
- Normals are signed. Store the bytes xor 0x80, or a width of 8 bits is common.
- `SKIP` clusters keep their record and store no points.
- **Lossless:** the reader returns the same five words. So the proof is equality, not "half a step", and borders can't open.

**Size [r]:** 96 bytes a cluster at 43 triangles = 2.2; triangles 2.2; the rest is points. With 10 % doubled ends:

| Bits a point | 2 KiB pieces | 1 KiB pieces |
|---:|---:|---:|
| 70 | 23.1 | 21.5 |
| 80 | 25.3 | 23.7 |
| 90 | 27.3 | 25.9 |
| 100 | 29.8 | 28.1 |

The bits a point are a guess until commit 1 counts them.

**Near page:** its header names no clusters, so pack blocks of 32 points. Each has 6 words (4 lowest, 2 of widths), then 8 columns of raw f16 bits, side by side. The reader finds block `p >> 5`.

```rust
// new: crates/format/src/tight.rs
pub const VERSION: u8 = 2;
pub struct Packer { /* reused buffers */ }
impl Packer {
    /// After `patch`: records are numbered, SKIP has 0 triangles.
    pub fn shape(&mut self, page: &mut [u32; PAGE_WORDS]) -> Result<usize>;
    pub fn near(&mut self, page: &mut [u32; PAGE_WORDS]) -> Result<usize>;
}
/// Model for the shader, and for tests.
pub fn point(page: &[u32], cluster: usize, i: u32) -> ([u32; 5], u32 /* end */);
pub fn triangle(page: &[u32], cluster: usize, t: u32) -> u32;
pub fn near_point(page: &[u32], i: u32) -> [u32; 4];
```

**Shader: first accessors, then a second body for them.** All 13 places that read points or triangles go through:

```wgsl
struct Raw { grid: vec3u, look: u32, light: u32, uv: u32, end: u32 }
fn ws_raw(c: Cluster, i: u32) -> Raw      // i may be an end
fn ws_tri(c: Cluster, t: u32) -> u32      // a | b << 8 | c << 16
fn ws_live(near: u32, i: u32) -> vec4u
```

In the plain form `end` counts from the page's first point; in the tight form from the cluster's list. Callers only pass it back. The hard part:

```wgsl
fn ws_bits(at: u32, n: u32) -> u32 {      // n 0 to 32
  let i = at >> 5u; let s = at & 31u;
  let lo = ws_pages[i] >> s;
  let hi = select(0u, ws_pages[i + 1u] << (32u - s), s + n > 32u);
  return select(0u, (lo | hi) & (0xffffffffu >> (32u - n)), n > 0u);
}
fn ws_four(at: u32, widths: u32, low: u32) -> u32 { // no byte overflows
  let w = (vec4u(widths) >> vec4u(0u, 4u, 8u, 12u)) & vec4u(15u);
  let s = vec4u(0u, w.x, w.x + w.y, w.x + w.y + w.z);
  let v = ws_bits(at, s.w + w.w);
  let b = extractBits4(v, s, w);          // write out: WGSL has no per-lane widths
  return low + (b.x | b.y << 8u | b.z << 16u | b.w << 24u);
}
```

- Shifts by 32 are errors for constants and wrap at run time, so `n = 0` and `s = 0` need the `select` as shown.
- `at` counts bits. A pool of 647 MB has 5.2 G bits and overflows u32. So keep **word base and bit offset apart**; `ws_bits(base, bit, n)` is the real signature.
- `Cluster` gets `tail` and `bits_at`. Load the tail once and use it for both ends.

**Reads a corner at rest [r]:** 15 today; 15 − 5 + 8 (tail) + about 4 (a point of 80 to 100 bits) = **22**. While morphing 26 against 20. The research's 30 came from walking eight separate columns.

**If it costs over 1 ms:** the ring of `card-points.md` (a compute step writes seen clusters as plain points, 1.04 to 1.15 times today). `ws_raw` then has a third body and callers stay.

##### 2.2 Piece 6: the corner

`docs/memory.md:83-91` gives MB for 3 million triangles. It fits a simple sum: 95 + 12.4 per byte of f32 + 10.3 per byte of f16 + 4.8 per flat byte. Check: 95 + 298 + 330 + 38 = 761, as measured. **So floats are what costs, and flat numbers are cheap.** What no pixel reads is free.

| Layout | Bytes | MB [r] | To today |
|---|---:|---:|---:|
| Today, zone's own shader | 80 | 761 | 1 |
| Today, painted look (no `col`, `extra`) | 64 | 596 | 0.78 |
| New, zone's own shader | 66 | 583 | 0.77 |
| New, same without `extra` | 58 | 500 | 0.66 |
| New, painted look | 50 | 418 | 0.55 |

Does a painted pipeline read `col.a`? If so it adds 8 bytes; naga's reflection answers it.

**The change:** drop `to_eye.xyz`; the pixel works it out. Baked sky becomes its own half.

```wgsl
fn ws_to_eye(clip: vec4f) -> vec3f {      // fragment: clip.w is 1/w
  let n = vec2f(clip.x * ws_frame.screen.z, clip.y * ws_frame.screen.w) * 2.0 - 1.0;
  return -(ws_frame.forward.xyz + ws_frame.right.xyz * n.x
           - ws_frame.up.xyz * n.y) / clip.w;
}
```

`right` and `up` reach the view's edge (`rows.rs:1259`), and the depth nudge changes only z, so this is exact but for rounding.

- **The sun's picture breaks it:** its projection has w = 1 (`sun.rs:218`). So add an entry `vs_sun` with today's `Packed`, and name it at `sun_picture.rs:175`.
- **Four samples:** `position` is the pixel's middle, not `centroid`. At an edge the distance is extrapolated. Compare edges, or wait for one sample (piece 9).
- Keep `uv` as f32. A half has 11 bits: at 4 repeats of a 1,024 picture it is off by up to 2 texels [r].
- Keep both flat numbers: cutting one saves 19 of 761.
- Normals stay three numbers: octahedral ones can't be blended across their fold.

**40 bytes isn't reachable without changing the picture.** Looking everything up per pixel needs the triangle's number. `primitive-index` is optional in [Chrome 142](https://developer.chrome.com/blog/new-in-webgpu-142?hl=en), and [WebKit gave no signal](https://groups.google.com/a/chromium.org/g/blink-dev/c/2pCbH1JQLIo).

##### 2.3 Limits

- The spec sets **no limit on how many words** a vertex shader reads, only on buffers: 8 a stage and 128 MiB a binding by default [from memory; the same numbers stand in `device.rs`].
- The world's vertex stage uses 6 storage buffers, 7 with pages in two; a hero's corners one more (`layouts.rs:82`). Both pieces add **none**.
- Handing on: 16 slots by default [from memory]. We use 7, and the new layout also 7.
- Halves need `shader-f16`; `with_halves` falls back to f32. Without it the win of piece 6 is larger in bytes, but the corner is still about 108 [r].
- iPhone: `maxStorageBuffersInVertexStage` is reported by `machine.rs:24`; read it from a real report before the switch goes on there.

#### 3. What else reads this data

| Reader                               | What to do                            |
|--------------------------------------|---------------------------------------|
| `entry.wgsl`, incl. leaf rule at     | accessors; the rule needs             |
| `:118`                               | `ws_raw(..).end` of a leaf's first    |
|                                      | two points                            |
| `KEPT` text (`wgsl.rs:211`)          | `Raw.uv >> 16`                        |
| `fill`, `trunks`, `heave`,           | `ws_tri`                              |
| `hero_light`, `hero_crowd_steps`,    |                                       |
| `bodies_falls`                       |                                       |
| `cover_draw`, `hidden_points`        | `ws_raw(..).grid`; `hidden_points`    |
|                                      | reads up to 128 a cluster, so time    |
|                                      | `cull` too                            |
| `hero_row.wgsl:59-83` (own copy of   | delete it, use `ws_raw`               |
| the decoder)                         |                                       |
| `cull`, `cut_*`, `cover`, `share`,   | nothing: records unchanged            |
| `order`                              |                                       |
| Pages of copies                      | untouched, still 16 KiB               |

- **Cut-out leaves:** nothing special. Same words come back, so holes, `LOOSE` and widths behave as before. `uv` stays full.
- **Moving clusters:** `//@MOVES` runs after decoding, so nothing changes.
- **Skinned people:** `bodies.wgsl:10-16` has its own vertex layout and `Packed`-like struct. Piece 5 doesn't touch them. Their thin corner belongs to piece 3's owner.
- **Ground collision** reads `SOLD` pages, not these.
- **Other writers of shape pages must pack too**, since one shader reads all: `world.rs:1076` and `:1099` (far records, blocks), `seated.rs:1290` (plants), `scene.rs:231` (test world). Plants read `blade` from the plain page first; pack after that.
- **`page_kib`:** for version 2 use `reserved0`. `bin/phone.rs:125` has its own copy of the rule.
- **`right_pages`** sums used words, so it keeps working.
- **Old files online:** both kinds go through `plan.rs`, so all work.
- **A page that would grow past 16 KiB:** possible only through doubled ends. `shape` returns an error. Commit 1 counts such pages. If there are any, the page needs a plain escape, which costs a branch.

#### 4. The switches

- `?tight=0|1` and `?thin=0|1` in `params.rs:566`, default 0.
- `Texts` (`device.rs:253`) gets `tight` and `thin`. `world_module` swaps the text between two marker lines, **before** `in_two`, since the tight body reads `ws_pages[` too. This is how `in_two` already works.
- The loader has to know: one bit in the message that opens it, kept in `Bench`.
- One page has one form. Old and new run side by side as two visits with the same build.
- **The switch alone frees nothing.** The pool has a fixed size, so the win shows only with a smaller `?pages=`.

#### 5. Commits

| # | Files               | Lines | Proof               | Number               |
|---|---------------------|------:|---------------------|----------------------|
| 1 | `format/src/tight.r |   450 | every point, end,   | bytes a triangle,    |
|   | s`,                 |       | triangle and near   | bits a point, pages  |
|   | `examples/tight.rs` |       | value of all 27     | over 16 KiB          |
|   |                     |       | files equal         |                      |
| 2 | accessors in        |   150 | `gpu/tests/*` (own  | clocks, same as      |
|   | `world`, `entry`    |       | card through wgpu), | before               |
|   | and the 8 other     |       | `engine_shaders_are |                      |
|   | texts               |       | _valid`; pictures   |                      |
|   |                     |       | equal               |                      |
| 3 | tight body,         |   200 | new `gpu/tests/tigh | none                 |
|   | `wgsl::tight`,      |       | t.rs`: a compute    |                      |
|   | `Texts`             |       | shader decodes real |                      |
|   |                     |       | pages, compared     |                      |
|   |                     |       | with                |                      |
|   |                     |       | `tight::point`;     |                      |
|   |                     |       | every `own()` text  |                      |
|   |                     |       | checks in both      |                      |
|   |                     |       | forms and in two    |                      |
|   |                     |       | buffers             |                      |
| 4 | **stop or go:**     |   150 | `?tight=1&pieces=2` | `tools/still/price.t |
|   | `params`, `plan.rs` |       | with `engine2.check | s` in the wood, by   |
|   | after `note_ball`,  |       | Pages()`; card      | turns                |
|   | `page_kib`, the 4   |       | errors 0; pictures  |                      |
|   | other writers       |       | equal               |                      |
| 5 | pool sizes under    |    40 | arrival, walk with  | detail no more than  |
|   | the switch          |       | a turn, flight      | 0.03 lower at any    |
|   |                     |       |                     | second; MB           |
| 6 | 1 KiB pieces: `stre |    80 | `stream` tests,     | about 6 % less [r]   |
|   | am/src/pieces.rs`,  |       | `checkPages`        |                      |
|   | `PIECE_BYTES`,      |       |                     |                      |
|   | `PIECE_WORDS`       |       |                     |                      |
| 7 | piece 6:            |   120 | `a_corner_hands_on_ | the 0.5 MB regions,  |
|   | `ws_to_eye`,        |       | little` (now 80 and | seconds 3 and 45     |
|   | `vs_sun`,           |       | 112): 66 and 108;   |                      |
|   | `sun_picture.rs`    |       | edge pictures;      |                      |
|   |                     |       | shadows equal       |                      |

- **The bar of 1 ms** is about 1.5 M clocks at 1.49 GHz (`price.ts`: 12.4 M = 8.3 ms).
- Commit 2 changes every shader's text, so each browser compiles all of them once more. Put it in a release that does so anyway.
- Commit 6: a room has 8 pieces in a `u8` with a table of 256. 16 pieces need `u16` and another search.
- **Time in the loader:** the untuned `write_card` made 3 to 5.3 M triangles a second in WebAssembly (`big-size-opus.md`). A full Village picture of 25,700 pages x 339 is 8.7 M, so about 2.2 s of one worker, or 1.1 s with two [r]. That eats into the bar for PLAY of piece 2. Measure it in commit 4.

#### 6. What the plan got wrong, and what is open

**Wrong**
- "14 instead of 71": see the top. Honest today: **about 21 to 28 instead of 40**, and with near pages about 31 to 38 instead of 65.
- **So "fine shapes: 72 MB" doesn't hold.** It rests on a simulation in the 14-byte form with finished light. In my form I expect 110 to 140 MB for the same picture [r, weak]. That is near the 134 the plan calls failure. The lead should know before M2 starts.
- "`cook` and `format` change": `cook` doesn't. The lead's note at the top is right.
- "Back within half a step": it can be exact, which is a stronger and simpler test.
- "30 reads instead of 5": 22 instead of 15.
- "It has never been drawn" (SKEPTIC, PLAN) clashes with the 3.8 in `card-points.md`. I found no script or raw number for it.
- "48 or 40 bytes": 50 for painted, 58 to 66 for zones' own shaders.
- **Corners at 90 MB:** the measured 241 MB at a cap of 1.28 M becomes 160 at 0.85 M. With the new corner that is 88 if all is painted and 123 if nothing is [r]. The bar holds only where most triangles are painted.

**The way to 14 to 17 later:** draw groups, not pages, with ends in the parents' runs. It needs an address table on the card, parents that never leave first, and new cut steps. That is a project of its own.

**Only a trial answers**
1. Bits a point, and how many ends are doubled (commit 1, processor only).
2. The clocks in the wood, and in `cull` with `hidden_points`.
3. How much longer the larger vertex shader compiles, over all pipelines.
4. Whether distances at edges show with four samples.
5. Whether the sum for corners also holds on an iPhone: it was measured on one Mac only.

### 9.2 Load what shows, the cap, unseen people (pieces 3, 7, 8)

Paths are below `crates`, main at 41cb8d2fc. origin/main is already 60, and its changes to files named here are small (`client/src/{steering,hiding,world}.rs`).

Marks: file:line = read, (m) = measured in others' runs, (r) = reckoned, (g) = guessed. cap-c = `cap-c`.

#### The five things to know first

1. **`share.wgsl` is the wrong place.** By then the clusters are chosen. Copies choose their form in `gpu/src/wgsl/cut_parts.wgsl:13-67`. Land is chosen by the CPU (`hidden` bits, `cut_pages.wgsl`), and the card has no errors for land.
2. **0.85 M in all can't hold today.** The hiders' depth pass alone sends 1,197,984 triangles in the wood (m, cap-c/0-0). That is 12,479 clusters, always drawn as 96 (`gpu/src/cover.rs:22`).
3. **A cap of 0.6 M changes the wood's picture.** At rest it draws 1.88 M of world in two passes (m). So piece 8 belongs in wave 2 only with a cap of about 2 M. 0.6 M needs Jake's yes.
4. **`Config::winners` must not simply be switched on.** It drops everything unseen to 27 px (`stream/src/load.rs:53`, `winners.rs:229-231`), also beside the view. The films said never below about 7 px in a turn (`docs/research/big-streaming-opus.md`, 2.4).
5. **Cutting lists makes a runaway (m).** Uncut, the wood's first pass asks for 1.87 M. Cut to 1.28 M, the same pass asks for 7.41 M: what hides is missing, so everything "shows".

#### 1. How it works today

**One picture** (`gpu/src/renderer.rs:1158`):
- `cover.draw`, then the cut (1484-1587): `main` (land, runs of copies), `place`, `choose`, `grow`, `cull`, `crowd`, steps 0-4 again if a list was full, `share`, `sheets`, `order`, `sums`, `fill`.
- **Two passes** (`draw_first`, 1461):
  - First: steps 0-4. `cull` takes only names that showed in the last world and asks nothing about hiding (`gpu/src/wgsl.rs:628`).
  - Then a grid is made from that depth. The second `cull` asks every cluster and writes the names for the next world.
  - `crowd` runs only in the second part.
- **People** come after that (`prepare_people`, 1235) and are drawn after everything solid.
- **When lists are full,** `crowd.wgsl:53-85` drops whole ranks, farthest first. `share.wgsl:46` cuts what is still too much.

**The way back:**
- `Timers::record` copies the draw args into one of 8 buffers (`gpu/src/timers.rs`). `hear_card` reads them (`client/src/draw.rs:1958`), then `World::counted` (`client/src/world.rs:1685`), `Brain::drawn`, `Sizes::compare` (`stream/src/steer.rs:700`).
- **Delay:** 1 to 4 pictures. At most 4 are under way (`draw.rs:2868`). An answer took 2 to 5.7 ms (m, big-streaming-opus 2.4).
- `compare` smooths over 0.5 s up and 1.5 s down (`steer.rs:157-158`). Detail then slides by 4 % a second, 40 % if a list is about to overflow. So the CPU's loop takes seconds and can never hold a cap "in every picture".

**Streamer:**
- Online runs `view_first`: what is outside the view gives up to 2 halvings (6.8 px) once pages are full (`winners.rs:33`, `steer.rs:1506-1530`). What is in the view but hidden gives nothing.
- `Brain::won` exists and is tested (`stream/tests/winners.rs`, `stream/src/bin/winners.rs`). Nothing in `client` or `gpu` calls it.

#### 2. The design

##### Piece 8: one number on the card, decided before anything is drawn

`ease` = halvings that every copy's reach loses. It is used in one place, `ws_wanted`:

```wgsl
let reach = ws_reach(error, big) * exp2(-ws_ease());
```

- Parent and child shrink alike, so the cut stays closed. The coarsest form still returns 4.0, so there is no hole. The slide (`weight / band`) makes it smooth.
- `place` needs no change: its bound for `few` ignores softness (cut_copies.wgsl), so its parts are always a superset.
- **Bindings:** `choose` and `cull` already use 9 storage buffers with pages in two pieces (`layouts.rs:119-121`), the most the device asks for (`device.rs:423`). So everything travels in `Steps`:

```wgsl
struct Steps { /* as today, 136 words */ ease: u32, land: u32,
               curve: array<atomic<u32>, 34> }   // STEP_BYTES 544 -> 688
```

**The curve saves trying.** In `choose`, a cluster is drawn while `comes < ease <= gone`:
- `gone = log2(reach0 / far)` of its own group.
- `comes` = the same of its finer group, or 0 if that isn't loaded.
- `reach0` = the reach without `ease`.

```wgsl
let from = u32(ceil(max(comes, 0.0) * 4.0));      // quarter halvings
let to = min(u32(floor(gone * 4.0)) + 1u, 33u);   // coarsest form: 33
if (from < to) { diff[from] += tris; diff[to] -= tris; }  // then atomicAdd
```

The loop must skip on `gone < 0` and no longer on the eased weight, or nobody knows when `ease` may fall.

**New step `aim.wgsl`,** between `choose` and `grow`, in `Part::Whole` and `Part::First`. Never in the second part: the finer form would already be drawn, and both would stand there.

```wgsl
struct Cap { ease: f32, kept: f32, wanted: u32, drawn: u32,
             most: u32, spent: u32, news: u32, dt: f32 }
// goal = 0.90 * (most - spent); T(e) = kept * (land + sum of curve to e)
// T(ease) > 0.95 * room: ease = least e with T(e) <= goal, at once
// T(ease - 0.25) < 0.85 * room: ease -= min(1.0 * dt, 0.25)
```

- If `ease` rose, `aim` sets `items` back to the land's count and runs `choose` once more, indirectly. A new `Again.parts` is 0 when nothing is to do.
- `spent` = people (known exactly by the CPU) + hiders + grass of the last picture.
- `kept` = drawn / offered of the last picture, as `crowd` reckons its `share`. In two passes `drawn` is the first pass's count (`names[FIRST+1]`) plus the second's.
- After a turn over 3 degrees (`draw.rs`, `turned`) `kept` is at least 0.5, after a jump 1. So a jump begins coarse and gets finer in about 1 to 3 s (g).
- **Land** stays with the CPU: `down` must keep land in view, reckoned without hiding, below 60 % of the cap (g).
- `crowd` and `share` stay as the net. Any use of them counts as a failed run.

**CPU follows, card leads:**
- `GpuSample` gets `wanted` = T(0). `World::counted` tells `Brain::drawn` that number, not what was drawn.
- The brain's `down` then rises slowly and `ease` falls by itself. The sum in the picture stays about the same.
- The two can't chase each other: one acts within a picture, the other over seconds, and the brain never hears the capped number.
- `Config::seen_tris` = the cap's world part.
- `steer.rs:1412`: with a cap `last = LAST`. Today lists may only take detail down to `FLOOR`.
- `steer.rs:711`: `clamp(0.2, 2.0)` becomes `clamp(0.02, 2.0)`. In the wood 1.88 M of about 10 M remain, 0.18 (r), so the brain believes there is more than there is.

**Hiders:** a limit of 2,048 clusters (0.2 M) beside `HIDERS` (`rows.rs:40`). `cover` already takes the large ones first.

**Shadow picture:** it uses the same cut with its own frame row. It gets its own `Cap` with 0.25 M, and `aim` must run there too. In a picture where it is due, it goes into `spent`.

##### Piece 7: hidden things give way like things behind the camera

A third mode, no new steering. `view_first` stays, and the card may only prove that something is hidden:

```rust
// Config
pub card_hides: bool,                 // only together with view_first
// Brain
pub fn showed(&mut self, frame: u32, pages: &[(u32, u32)], whole: bool);
fn proven_hidden(&self, n: &Node) -> bool   // in view 1 s, never named
```

- `is_seen` = `around_view && !proven_hidden`. `kid_seen` the same.
- What is new in view counts as seen, as today. So turns, jumps and flight are never worse than now.
- `showed` maps page to asset to all its `users`, then the existing `mark` and `climb`.
- `UNSEEN` then also covers hidden things. The sums for "outside" follow that flag (`steer.rs:907, 1061`), so `behind` takes 0 to 2 halvings from them, and only when pages are full.
- Seen at once, hidden only after 1 s, bits held over two epochs: that is the guard against flicker.
- Above 40 m/s nothing counts as hidden. At 100 m/s near the ground 4.2 % of pixels weren't fine after 20 frames, at 60 m and 500 m/s 41 % (m, big-streaming-opus 2.4).

**What the card reports.** Not from a fragment shader: WGSL can't force an early depth test, so hidden pixels would report too. An id target costs 4 samples a pixel. Instead `shown.wgsl`, after the first pass, when its depth is kept anyway:

```wgsl
// for each cluster of the first pass: up to 8 x 8 pixels of its box, moved each picture
let far = ws_frame.forward.w / textureLoad(depth, px, sample);
hit = hit || abs(far - middle) <= radius;     // a surface lies inside its ball
```

- It needs no corners. Clusters new in the second pass are asked one picture later.
- **Output:** one word a 2 KiB piece (bit `finer`, bit 31 "something of it shows"), 496,000 words = 2 MB. Every first bit goes on a list of 16,384 words, 64 KB to read back. If the list is full, `whole = false` and nothing counts as hidden.
- **One pass, phones:** the depth isn't kept. There "it passed `cull`" is the answer.

**What it saves (r).** MB of shapes from big-streaming-opus 2.4 (whole pages, 27 px ladder, ten older zones, no city), divided by 5 for piece 5:

| Rule               | 2 m | 30 m | 100 m | 400 m |
|--------------------|----:|-----:|------:|------:|
| Has a pixel        |  29 |   32 |    61 |   110 |
| Passed the hiding  |  60 |   74 |   131 |   145 |

- A 7 px ladder adds about 47 MB at 2 m. So 92 MB fits near the ground only with the first rule, and at 400 m with neither.
- My depth test lies between the two rows. Where, only a trial says.

##### Piece 3: people

**What is true:**
- The wood draws **64 bodies with 436,654 triangles**, 6,823 each, the same in every report I found (m, `body_triangles`).
- `actors.rs:456-488` asks only for distance and view, never for hiding. Somebody 1.75 m tall is drawn until he is 2 pixels high, about 1,690 m at 2,234 rows (r).
- Pine Hollow has only two shapes for four levels: `[near, near, near, far]`, `far` = half detail from 14 m on (`zones/pine-hollow/people/index.ts:16,103`). So 6,800 triangles for a few pixels is the real fault.
- The lodge stands about 33 m from the wood's camera (r), so walls probably hide many. **"All unseen" is not proven.**

**Where to leave them out:** on the card, in `BodyPainter::prepare`. By then the grid of this picture's own first pass exists.
- New `bodies_hide.wgsl`: `ws_hidden(ball, round * size)` per draw, with the depth raised by `HERO_RAISED` 1.008. It sets the instance count to 0.
- `some()` (`gpu/src/bodies.rs`) then draws indirectly. The first instance isn't 0, so it needs the feature `indirect-first-instance`. `device.rs:403-411` doesn't ask for it. Without it: as today.
- Shadows and spots have their own lists and stay.

**Cap for people:** `Actors::show` goes nearest first. Give it a sum: when the finer level no longer fits, take the last one. A change of level draws both for 0.25 s and counts twice. With today's shapes 80,000 triangles are 11 people, so a third shape of about 300 is needed (`docs/life-format.md:190`). That is piece 10.

#### 3. What breaks

| Who                | What happens, and the answer                   |
|--------------------|------------------------------------------------|
| Hiding             | Coarser forms hide a bit differently, so       |
|                    | `kept` moves. The band 0.85 to 0.95 takes it   |
| `hiding::Trial`    | Trying one pass brings one huge picture. With  |
|                    | the cap `aim` runs there too                   |
| `thin.rs`          | Reads `full`. Give it the cap as its size, or  |
|                    | copies thin out by the old one                 |
| `crowd` again      | `ease` lies in `Steps` and stays. Don't clear  |
| Grass              | Never eased. Last picture's count in `spent`;  |
|                    | its budget is piece 10                         |
| Hero, riders       | Not in the count today; the CPU knows them     |
| Shadows            | A hidden caster may be 6.8 px wrong, as one    |
|                    | behind the camera is today                     |
| Phones             | One pass, answer by `cull`, own cap 350,000.   |
|                    | Pictures between worlds draw no world          |
| Ground collision   | Has its own data, untouched                    |
| Still pictures     | `aim` must be at rest: add it to `is_calm`     |
| Card lost          | `Cap` starts with ease 0, kept 1; answers of   |
|                    | the old card are thrown away                   |
| Old zone files     | No change to any file, no cook                 |
| Piece 5            | `shown` reads only cluster records; if 5 moves |
|                    | them, `ws_cluster` changes and not this        |

Don't touch `world.wgsl` or `FrameRow`: every browser would compile all shaders anew (`passes.wgsl`, on `mist_from.w`). A change to `cut.wgsl` compiles only the cut's steps.

#### 4. The switches

In `client/src/params.rs`, all off:
- `most=0` triangles in all, in thousands. 0: `aim` isn't dispatched and `ease` is 0.
- `shows=0|1|2`: off, by `cull`, by depth.
- `hidefolk=0|1`.

Off, buffers are at most 2 MB larger, or not made at all, and the picture must be bit for bit the old one. `exp2(-0.0)` is 1, but check that with a pair of pictures.

#### 5. Commits in order

| #  | What, files                                   | Lines | Proof          |
|----|-----------------------------------------------|------:|----------------|
| 1  | Count all: `wanted`, hiders, people, sun in   |   120 | equals `cap.js`|
|    | `GpuSample`; `timers.rs`, `report.rs`         |       | within 1 %     |
| 2  | People hidden: `bodies_hide.wgsl`,            |   180 | `fly.ts` pairs |
|    | `bodies.rs`, `device.rs`, `layouts.rs`        |       | <= 11 pixels   |
| 3  | Limit for hiders, `cover.rs`                  |    40 | clusters drawn |
|    |                                               |       | up < 5 %       |
| 4  | `Steps` longer, curve in `choose`, only       |   120 | T(ease) = what |
|    | counted; `cut*.wgsl`, `rows.rs`, `pools.rs`   |       | was offered    |
| 5  | `aim.wgsl`, `Cap`, one pass; `wgsl.rs`,       |   250 | logic also in  |
|    | `renderer.rs`, `layouts.rs`                   |       | Rust, tested   |
| 6  | The same in `Part::First`, and for the sun    |   100 | jumps, turns   |
| 7  | Brain hears `wanted`; `steer.rs:711,1412`,    |    90 | `gives_way`,   |
|    | `steering.rs`                                 |       | `no_jumps`     |
| 8  | Sum for people, `actors.rs`                   |    80 | unit test      |
| 9  | `card_hides`, `showed`; `winners.rs`,         |   180 | `winners.rs`   |
|    | `brain.rs`, `pool.rs`                         |       | tests, 4 ways  |
| 10 | `shown.wgsl` by `cull`, read back, client     |   220 | against `names`|
| 11 | The same by depth                             |    90 | against `names`|

**Numbers to take:**
- After 2: `body_triangles` really drawn in the wood, and the time of the step.
- After 6: ten minutes of jumps and quick turns. Highest count of any picture, dropped ranks = 0, highest `ease`. Before (m, cap-c/0-0): middle 3.52 M, highest 11.72 M, 10.22 M in a single pass.
- After 7: `ease` back to 0 within 10 s at rest, and no change of sign more than once a second.
- After 11: clusters reported against those with a dot. The picture of names exists (`View::names`), and the truth in the wood is 8,600 of 40,600 (m, `docs/two-passes.md`).
- Card errors counted in every visit. 768 green tests missed 34 of them (`engine.md`, 5).

Commits 1 to 8 don't need piece 5. Commits 9 to 11 work before it too, but their MB only count after it. 2 and 8 are one hand's work with piece 3.

#### 6. What the plan got wrong, and what is open

**Wrong:**
- The five points at the top.
- "`begins_least` for every size of store": today it is on only for exactly 24,000 pages (`steering.rs:93`), so not for `PHONE`, `IPHONE` or `TINY` either. It protects pages, not triangles. It is needed when pages shrink to 92 MB, not for the cap.
- "No hole, no picture over the cap" can't be promised strictly in two passes. What the second pass finds new is only guessed beforehand. The honest bar: never over 1.1 times the cap, and never a dropped rank.
- Piece 3 "the picture the same, 440,000 fewer": only if all 64 are hidden. Expect less.

**Only a trial tells:**
1. How many of the 64 are hidden. Commit 2 answers it in one visit.
2. The price of the curve and `aim`. Bar: 0.2 ms.
3. How coarse the wood gets at 2.0, 1.2 and 0.6 M. This is the pair for Jake.
4. How much `shown` by depth reports too much, above all in leaves.
5. Whether land alone passes 60 % of the cap in Nalati or the Dunes. Then the card must choose land as well, and that needs an error and a ball for each land group on the card.
6. Whether hiders with 96 fixed triangles fill the driver's store at all, since many have no area. If not, they needn't count.
7. Whether Safari on the iPhone 13 has `indirect-first-instance`. I found no first-hand source.

### 9.3 Fixed stores and RAM (pieces 1, 2, 4)

Line numbers are `origin/main` 32d4229cf (release 60), not local `main` (59.1). `client/` and `gpu/` mean `crates/<name>/src/`. **R** = read in code, **S** = reckoned, **G** = guessed, **M** = measured earlier by the teams. I only read: nothing was built, tested or measured. MB = 10^6 bytes.

#### 1. How it works today

**Kept second pass (R)**
- `client/draw.rs:1825` decides `two`. `Trial::of_passes` (`client/hiding.rs:110`) tries it, and `jumped()` (115) sets `pays = true`, so every jump starts with two passes.
- `Renderer::keep_second` (`gpu/renderer.rs:1415-1455`, called at 1204) makes `Deep` and `Second`. Both stay `SECOND_STAYS` = 240 frames (188) after their last use. Tries begin 60 frames apart, so at first the store is never dropped.
- S: 3456 x 2234 x 4 samples x (8 + 4) bytes = 371 MB.

**Stores (R)**
- `PoolSizes::buffers()` (`gpu/rows.rs:964-1003`) is the only table of sizes. `Pools::new` (`gpu/pools.rs:363-604`) makes them.
- After PLAY, `World::open_pages` (`client/world.rs:964-980`) calls the page and tile growth (`pools.rs:1015-1064`, `1074-1140`).

**Arrival (R)**
- `brain.asks()` (`world.rs:2185`) → loader → `to_send` copies out of wasm (`ready.rs:186`) → `Came.inbox` → `Came.hold` → `write_page_from` / `write_tile_from` (`world.rs:2102`, `2108`) → `came.done` (2126).
- **`done` only sets `None` (`came.rs:68-74`). The JavaScript buffer waits for the garbage collector.** `Made::let_go` (`ready.rs:180`) exists for this. Its comment (`steps.rs:292`) says the browser "would let hundreds of MB pile up". Maps (`seated.rs:105`) and downloads (`fetcher.rs:1297`) use it; pages and tiles don't.
- S: about 834 MB pass this way on one arrival (40,900 pages + 10,000 tiles, 16 KB each).

#### 2. The design

##### Every store, large size

| Store | Now, MB | Needs | Change |
|---|---|---|---|
| pages | 746 + 270 late | piece 5 | one buffer |
| tiles | 168, then 268 | 168 | never grow |
| number tables | 4.2 to 33.6 | count | fixed count |
| whole pictures | one a kind | count | fixed layers |
| triangle list | 147 | piece 3 | none here |
| parts | 24.0 | 10.8 | rule at height |
| instances | 31.5 | 26.2 | 327,680 rows |
| plants' maps | 22.3 | 18.9 | 288 blocks |
| seen, placed | 12.6, 6.3 | half | split `view_tris` |
| trunks' indices | 9.4 | 4.7 | 8 slots |
| sun picture | 46.9 | 38 | at load, 12x384 |
| second pass | 371 | 0 | cure, wave 3 |
| zone people | 34 to 60 | largest file | one `BodyRoom` |
| figures | 7.1 a picture | places x 1.05 | made at load |
| screen targets | all, twice | once | destroy first |

Sources (R): numbers `pools.rs:671-700`, whole pictures 712-741, sun `renderer.rs:1634`, people `cast.rs:199-202` and `bodies.rs:522-556`, figures `hero.rs:765-775` and `company.rs:119-151`, targets `renderer.rs:690-737`. The sky picture, shafts, beams and name signs are also made late, but are small.

**Pages.** Growth does not copy: the first 45,504 stay and a second buffer of 16,496 is added. For one size, start with `first == pages`; `late=0` already does that.

**Tiles.** Growth holds 168 + 268 = 436 MB until the copy is done. Fix `tiles == tiles_first`.
- Trap: `tile_limit` (`steering.rs:35-43`) gives 0.92 only above 13,312 tiles. A fixed 10,240 falls to 0.85 = 8,704, only 123 above the city's 8,581 (M). `page_limit` (17-26) does the same below 45,504 pages.
- So carry the share in the sizes instead of guessing it from the count:

```rust
pub struct PoolSizes { /* .. */ pub fixed: bool }
// both limits: if sizes.fixed { 0.92 } else { /* as today */ }
```

**Full means coarser.** `starve()` (`stream/src/steer.rs:1764`) returns at once unless `begins_least`, which only small sizes set (`steering.rs:100`). Turn it on with `fixed`, or a full store leaves holes.

**People.** `BodyRoom::new(gpu, most: &Rooms)` makes the 12 buffers of `rooms()` (`bodies.rs:259-275`) and the picture once. `Parts::new` takes `&BodyRoom`; `fill` writes 1 MB a picture as now. Bind groups are then made once too.

**Resize.** Hold `targets: Option<Targets>`. Wait for the queue, destroy, then make. On an error make the old size again.

##### Upload ring

```rust
// gpu/src/ring.rs
pub struct Ring { slots: [Slot; 5], now: usize, copies: Vec<Copy> }
struct Slot { buf: GpuBuffer, at: u32, state: State } // Mapped, Full, Asked
impl Ring {
    pub fn free(&self) -> u32;
    pub fn put(&mut self, b: &Uint8Array, from: u32, len: u32) -> Option<Lies>;
    pub fn to_page(&mut self, lies: Lies, to: &GpuBuffer, at: f64);
    pub fn to_tile(&mut self, lies: Lies, to: &GpuTexture, origin: [u32; 3]);
    /// Unmaps, records the copies; mapAsync follows the submit.
    pub fn flush(&mut self, e: &GpuCommandEncoder);
}
```

- **Size: 5 x 4 MB, not 3 x 4.** `MOST_IN_FLIGHT` is 4 (`renderer.rs:44`), and a buffer returns only when the card is done. `open_bytes` is 8 MB a picture (`stream/src/brain.rs:94-97`) and must become 4. S: 834 MB then take 3.5 s at 60 pictures/s instead of 1.7. If that costs time to PLAY, use 5 x 8 while loading.
- **No free slot:** the streamer's bytes for this picture become `ring.free()`, as `most_copies` does at `world.rs:1985-1990`.
- **Order:** `writeBuffer` lands before the next submit. A page through the ring followed by `write_in_page` (`world.rs:2134`, `2176`) in the same picture would lose those words. All writes to pages must take the ring.
- **Flush before the cut**, and also where `draw` returns early (`renderer.rs:1167`, `1171`, `1190`).
- **Textures:** rows must be multiples of 256 bytes. Tiles have 512; number tables and whole pictures have 128 (`pools.rs:538`, `753`) and stay on `writeTexture`.

##### RAM

**Give answers back.** One ticket has one `Made`, so this is safe once its last copy is written (both write calls copy at once):

```rust
pub fn done(&mut self, ticket: u32) -> Option<T>
pub fn let_go(&mut self, ticket: u32) -> Vec<T>   // held and inbox
// Came::next: also hand out late answers and those of an old turn
if c.last && let Some(m) = self.came.done(c.ticket) && gives { m.let_go(); }
```

**Two loaders.** The number is set at `params.rs:756`. M: one loader 74 MB, four 217. S: two about 121. WebAssembly memory never shrinks: opening the city takes 27.4 MB and keeps 8.3. The other loaders end after 10 s of quiet (757), but loader 0 never does. So with two, `Hands::of(kind)` should send heavy kinds to loader 1.

**At most 60 MB on the way.** Today's caps (R):

| What | Today | With `way=60` |
|---|---:|---:|
| answers, 16 KB pages | 33.5 MB | 16.8 MB |
| downloads | no byte cap | 8 MB |
| zones opening | 2 at once | 1, 32 MB |

S: 56.8 MB. Places: `brain.rs:99`; `order.rs:29-48`, `934-965`; `openings.rs` `TOGETHER`; `tables.rs` `MOST_OPENING`. The tables of open zones (60 MB, up to 90, `closing.rs`) and the board (8.4) are not in this sum.

**Ring of ready shapes.** Nothing of it exists. One `ArrayBuffer` of 150 MB in the drawing worker, key (kind, what, near, tiles), looked up before `loaders.ask` (`world.rs:2209`), answered through `came.inbox`. Fill it only when settled; drop it with `transfer(0)` before a jump. Build it last, if at all.

**Music.** `refs/kept/music-parts` 4044024df is ready: 24 to 31 MB a piece becomes at most 5.2 (S).

##### The cure for 60.1 (89e89877e, clone only, branch `passes-here`)
- It adds `Trial::now_where(may, frame)`, so two passes are tried only where the sky needs the depth. 4 files, +48/-1.
- M, pictures in the city: 571 MB with 59.1, 195 with `passes=0`. The cure should give about the second.
- It leaves Pine Hollow its 372 MB, made after PLAY. Only one sample (wave 3) ends that.

##### Branch e6-mem-list (`refs/kept/small-stores`, never compiled)
- **Take:** sun strips 12 x 384 (-8 MB); hiders' depth in 16 bits (`shortdepth`, -16); people's movements in 4 words a bone (`shortmoves`, -7 wood, -19 city); its counts of real use.
- **Don't take `grows.rs`.** It starts four stores small and grows them after PLAY, holding old and new: the opposite of rule 1. `need()` also destroys the old store before a refusal can be heard, so a refusal loses parts, instances and maps until a reload. Use its counts as fixed sizes.
- **Don't take** 6073704a3 (`short_light`): it saves nothing.
- By eye I found no certain compile error. Of its files only `world.rs` changed since its base, by 2 lines.

#### 3. What breaks

| Reader | Effect and handling |
|---|---|
| Phones | already 1 loader in Safari; sizes untouched |
| Middle size | also grows pages (32,000 first); same `fixed` |
| People | `BodyRoom` for the largest file; bigger is refused |
| Plants | 288 blocks; 274 was the most seen (old world) |
| Shadows | strips change `world`, `beams`, `entry.wgsl` |
| Hiding pass | 8 slots: the 9th shader hides nothing |
| Ground collision | reads none of these stores (G) |
| Mac app | no mapped writes in `js` stand-ins: `ring=0` |
| `fits.rs:34` | refuses worlds over `parts` or `poses()` |
| `MARKS` test | `rows.rs:1676`: lower with each cut |
| Buffer label test | `rows.rs:1782`: add ring and `BodyRoom` |
| Old zone files | formats unchanged; short moves made on load |

- **Parts can't simply shrink.** `rows.rs:822` says all zones seen from 6 km up ask for 1,540,000. 900,000 needs a rule that drops far zones' parts at height (`World::parts_wanted`, `world.rs:2516`).
- **Shrinking `placed` or `entries` changes detail**, because `steering.rs:108` and `114` derive limits from them.

#### 4. The switch

- New, all off: `fixed=1`, `ring=1`, `way=60`, `ready=1`. `let_go` is on, with `gives=0` for the old way.
- `fixed` is read once in `PoolSizes` before `Pools::new`. The growth code stays until `fixed` is the default, then goes in one commit.
- **Trials that need no build** (`params.rs:594-616`, `663`): `loaders=2`, `passes=0`, `late=0`, `pages=`, `first=`, `tiles=10240&firsttiles=10240` (with the 0.85 share). `pages=` without `begins_least` can show holes.

#### 5. Commits in order

| # | What | Lines | Proof | Number |
|---|---|---:|---|---|
| 1 | cure onto 60 | 48 | `hiding.rs` test | city pictures 571 → ~196 |
| 2 | music in parts | 35 | `tools/pages/music.ts` | RAM -20 to -25 |
| 3 | `let_go` | 30 | `came.rs` tests | RAM highest |
| 4 | count creates after PLAY | 40 | itself | list of names |
| 5 | two loaders | 10 | `params.rs:1014` | PLAY at most +10 % |
| 6 | `way=60` | 60 | `order.rs` tests | RAM highest |
| 7 | resize: destroy first | 25 | resize by hand | peak in a resize |
| 8 | strips; depth; moves | e6 | its own tests | -8, -16, -7/-19 |
| 9 | small fixed sizes | 60 | `MARKS`, `tables` | -13 (S) |
| 10 | `fixed`: tiles, share | 50 | `phone --tiles-fit` | sharpness, -100 |
| 11 | fixed numbers, wholes, sun | 80 | commit 4 | 0 creates |
| 12 | `BodyRoom`, figures | 150 | commit 4 | 0 creates |
| 13 | pages in one size | 40 | after piece 5 | detail 1.00 |
| 14 | upload ring | 250 | read-back test | errors 0, PLAY |
| 15 | ready shapes | 200 | hit count | time of a jump |

- Commit 8 is three commits, one each. Commit 9 is maps, instances and trunks: 3.4 + 5.2 + 4.7 = 13.3 MB.
- Commit 4 comes early because it checks all later ones: one counter in `pools::buffer` and the texture makers. The goal is 0 after PLAY in an hour of play.
- Judge each by the highest moment, three visits. Anything touching the card's memory also needs a visit that counts card errors: 768 green tests once missed a lost store.

#### 6. What the plan got wrong, and what is open

**Wrong**
1. **The cure is not in `renderer.rs`.** It is in `draw.rs`, `hiding.rs` and `world.rs`.
2. **Pages never hold old and new together.** Tiles do, and so do the targets in a resize.
3. **The biggest suspect for the arrival's RAM peak is not in the plan:** the answers never given back (`world.rs:2126`). Whether they are the unnamed 275 MB is G; commit 3 shows it.
4. **3 x 4 MB of ring is too small** for 4 pictures in flight and 8 MB a picture.
5. **Chrome's upload store probably isn't the whole 42 MB.** Chromium's current source caps a WebGPU context's transfer buffer at 16 MiB ([shared_memory_limits.h](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/gpu/command_buffer/client/shared_memory_limits.h)). Our mapped ring would be shared memory too, so it may save nothing. Hence commit 14.
6. **"Two loaders instead of four" does nothing for iPhones**, which have one.
7. **e6-mem-list is not a list of fixed stores.** It makes stores grow.
8. **8,581 tiles may not be the worst case.** With 13,312 tiles, of which 11,315 could be asked for, release 52's Pine Hollow kept only 0.48 of its sharpness (`docs/memory-plan.md`). A fixed 10,240 allows 9,420. Run `phone --tiles-fit --also tiles=10240` on 60's world before commit 10; it needs no card.
9. **The cure alone may not bring the city back to 59.** M, highest graphics: 59 3,830 MB, 59.1 4,649, `passes=0` 4,326.

**Open, only a trial answers**
- The code's 45,504 pages are 745.5 MB, but 647 was measured at the start. I could not explain it.
- Does the way into the city lose the FPS that two passes gave it?
- How many pages does an arrival need at detail 1.00 after piece 5? M today: 31,000 gave 0.78 for 10 to 22 s.
- Does one loader fewer cost more than 10 % to PLAY, and does `way=60` add to that?
- How many number tables, whole pictures and movers does 60's world need at most? Counts so far are from release 54 or older. The `tables` tool gives them.
- Does the driver give memory back when a target is destroyed before the new one is made, or only later?

### 9.4 The smaller scene and the coarse world (pieces 9 and 11)

Read at main 41cb8d2fc. **[R]** read, **[M]** summed by me from the ten zone files of 59.1, **[K]** reckoned, **[G]** guess. Paths are under `crates/`; `gpu/` means `gpu/src/`, and so on. Nothing was built or run. I wrote two small scripts for [M] in my own scratch folder and changed nothing in the repo.

**Three things first**
- `aa=1` today also switches off the hiding pass (`gpu/rows.rs:669`), so one sample costs triangles until 9b is in.
- The coarse form is already in every zone file, at the front. 11 needs no cook.
- 20 MB holds only in the card's new form (piece 5). In today's pages the ten online zones alone take about 33 MB [K].

#### 1. How it works today

**Picture [R]**
- **Canvas size:** `client/share.rs:12` `PIXELS[0] = INFINITY`, so on Apple the canvas is the whole window. `client/draw.rs:1272 resize`, `:2274 wanted_size`.
- **Samples:** `share.rs:417`, 4, or 1 for SMALL and below. `share.rs:278` makes `Setup` (`gpu/rows.rs:599`).
- **Scale:** `Renderer::set_part` (`gpu/renderer.rs:675`) draws into the top left of full-size targets. It saves time, no memory.
- **Order in `draw` (`:1158`):** sun, cut, first pass, sky picture, world, glow, measure, tone. Names come last in the world's pass (`:1802`).
- **Two passes:** `keep_second :1415`, `draw_first :1461`, `world_in_two :2185`. Pyramid, contact, shafts and beams read `texture_depth_multisampled_2d`.
- **Alpha of the light:** a look code, an exact whole number up to 781, or below -2048 for a mix (`wgsl/looks.wgsl`, written at `gpu/wgsl.rs:378-394`).
- **Reprojection exists:** `View::moves_from` (`rows.rs:1333`, tested at :1430) and `wgsl/warp.wgsl`.
- **Upscaling exists:** `ws_scaled` in `tone.wgsl`, from one picture only.

**Coarse form [R]**
- File order: LOOK, records and packs of steps 11 to 6, tables, then the fine steps (`docs/format.md` §12). `client/front.rs:35 COARSE = 7`; `openings.rs` fetches the front and coarse look of the 5x5 cells before PLAY.
- `stream/load.rs:857 create`: the pages (`Asset`) are keyed by (kind, group), the nodes by cell. So a kind costs the card once, however many cells wear it.
- `load.rs:1008 release` parks an asset at 0 refs; `:1087 make_room` throws out the oldest parked one.
- A group is drawn only when all its parents are drawn whole, and a late one eases in.

**Ground [R]**
- Solid shapes are pages of their own (SOLI/SOLD), not the drawn triangles. `client/feet.rs:908` sets `ready` from `touch.ready`; `walker.rs:861` asks the same; `fly` (`feet.rs:986`) stops at what isn't there. A jump already waits for solid pages.

#### 2. The design

##### Piece 9
Window 3456x2234 (7.72 M). Canvas 2549x1647 (4.2 M), stretched by Chrome. Scene 2074x1340 (2.78 M) = 0.6 of the window, **0.814 of the canvas**.

| Target                           | Sum            |   MB |
|----------------------------------|----------------|-----:|
| Light, rgba16float               | 2.78 x 8       | 22.2 |
| Depth, 32 bit, one sample, kept  | 2.78 x 4       | 11.1 |
| History, two, rgb10a2unorm       | 2 x 4.2 x 4    | 33.6 |
| Hiders' depth (quarter, 4 samples) | 2.78 x 4     | 11.1 |
| Glow                             | 2.78 x 4 x 4/3 |  3.7 |
| Sky picture, grids               | about          |  1.4 |
| **All [K]**                      |                | **83** |

- Keeping the last depth as well makes 94. Start without it.
- The history must have the canvas's size. At the whole window it is 62 MB and the 100 are gone.
- `shortdepth` of e6-mem-list (never compiled) would save 5.6.

```rust
// rows.rs, Setup
pub history: bool,
pub fn two_passes(&self) -> bool {
    self.passes && (self.samples > 1 || self.history)
}
// renderer.rs
struct Targets { canvas: [u32; 2], scene: [u32; 2], /* .. */ }
struct History { views: [TextureView; 2], now: usize,
                 last: Option<View>, last_hero: Vec3, step: u32 }
fn draw_history(&mut self, e: &mut CommandEncoder, view: &View);
fn forget_history(&mut self); // jump, resize, lost card, settle
```

- **Two passes with one sample:** no resolve and no kept samples. Both halves draw straight into `light`: first clear/store, then load/store. Depth is stored between them.
- **Jitter:** Halton(2,3), 16 steps, in `Renderer::row` after `view.row`. For each column c of `view_proj`: `c.x += jx*c.w; c.y += jy*c.w`. Recompute the planes. Put jx, jy into `FrameRow.copies[1..3]` (free): `sky.wgsl` builds its direction without `view_proj` and needs them. The sun's picture gets none.
- **History holds** `sqrt(c/(1+max(c)))` before the grade, so zone borders, lens and glow go on working. The 2 alpha bits are trust.
- **No motion target.** It would add an output to every zone's pipeline and widen the corner that piece 6 makes narrow. Two flags in the light's alpha do instead: +0.5 "moves" (exact in f16 below 1024), +1024 "own hero". Every reader first calls:

```wgsl
fn ws_plain(a: f32) -> f32 {           // mixes (< 0) carry no flag
  return select(floor(select(a, a - 1024.0, a >= 1024.0)), a, a < 0.0);
}
```

The new `history.wgsl`, after the world and before tone; the hard part:

```wgsl
let s = at.xy * k.scene / k.canvas;       // place in the scene
let q = vec2i(floor(s + k.jitter));       // sign: test on a still edge
let d = nearest_of_cross(q);              // reversed: the largest
let hero = textureLoad(light, q, 0).a >= 1024.0;
let m = select(k.then, k.then_hero, hero);
let w = m * vec4f(s, 1.0, d);             // d = 0: the sky turns only
let old = catmull5(history, w.xy / w.w / k.scene);
let box = around3x3(q);                   // squeezed YCoCg: mean, spread
let kept = clip(old, box);
let near = exp(-2.3 * dot(off, off));     // sample to pixel centre
var a = mix(0.04, 0.12, near);
a = max(a, select(0.0, 0.35, moves(q)));
a = max(a, luma_jump(old, box) * 0.3);
a = select(a, 1.0, outside(w) || k.fresh != 0u);
return mix(kept, now, a);
```

`then` = `last.moves_from(&now, scene_w, scene_h)`. For `then_hero`, shift `last` by the hero's own step first. The weights are [G].

| What              | Answer                                         |
|-------------------|------------------------------------------------|
| Plants            | Already told apart in the pixel:               |
|                   | `(v.ids.z & 8u) != 0u` in `entry.wgsl`. +0.5   |
| Other people      | +0.5 in `bodies.wgsl:113`                      |
| Own hero, mount   | +1024 in `hero.wgsl:185`, second matrix. Limbs |
|                   | move otherwise: the box clamp takes them       |
| Water, glass,     | No depth, alpha kept: clamp and brightness     |
| particles         | jump only. Sparks may dim: trial               |
| Ships, doors      | Clamp only at first; +0.5 if they smear        |
| Sky               | Depth 0: turns with the camera, jitter added   |
| Signs in a zone   | Mip bias: `dpdx/dpdy(v.uv) * 0.81` at          |
|                   | `entry.wgsl:310`, the one place. M2's file     |
| Names over heads  | In the scene at first; then an own pass at     |
|                   | canvas size after history, depth read in shader|
| UI, HTML, panels  | Laid on after tone: untouched                  |

**Cost:** 4.2 M x about 19 reads = 80 M reads [K]; 0.3 to 0.5 ms on an M5 Max, 1.5 to 2 on a plain M chip [G]. Give it its own `Pass` in `timers.rs`. The world's pass shades 2.78 M dots with 1 sample instead of 7.72 M with 4.

##### Piece 11
**What it weighs [M].** A group of step t draws with up to 2^(t+1)/64 m x its own share of error; "coarser" is the error if its parent stands in. The 4 m form is therefore step 8 and up, 2 m is step 7 and up. All coarser levels must be held too, because of the parents rule.

| Ten kinds online  | Card form | Triangles | Today's pages |
|-------------------|----------:|----------:|--------------:|
| step 8 and up     |   7.8 MB  |   459,000 |     33 MB [K] |
| of that, the city |   3.0 MB  |   175,000 |     12 MB [K] |
| step 7 and up     |  25.7 MB  | 1,485,000 |    105 MB [K] |

(Card form = `Record.kb`, which the cook takes from `write_card`; pages at 71 bytes a triangle.) With the 17 small zones: 7.5 MB for the cut x 1.6 for the levels above it = 12, so **about 20 MB for 27 kinds, with nothing to spare [K]**.

**How:** hold an extra reference. `release` then never reaches 0, `make_room` never sees the asset, and it is counted in `needed` by itself.

```rust
// stream/src/ladder.rs
impl Brain {
    /// Keeps all groups of `content` from `step` up. No nodes, no cell.
    pub fn hold(&mut self, content: u32, step: u8);
    pub fn held(&self) -> Held; // pages, kinds whole, kinds waiting
    fn hold_more(&mut self);    // in update: kids of what has come
}
// Config
pub ladder_step: u8,      // 0 = off, 8 = the 4 m form
pub ladder_pages: u32,    // room; when full, the farthest kind stops
```

- `hold` starts at `zones[content].top`, adds the asset with `refs = 1`, asks for it after `IN_VIEW` and before `BEHIND`, then goes on to its kids while `tier >= step`.
- **Loaded:** nearest kinds first. The ten kinds are nearly all in the 5x5, so their packs are on disk before PLAY anyway. For 27, `openings.rs` must fetch the coarse look of the other kinds without their tables: 17 x 270 KB = 4.6 MB more [K]. Let PLAY wait for the bytes on disk, not for the card.
- **Drawn:** nothing new. After a jump `create` finds the asset live and the node can draw at once. No crack and no double surface, because it is the same tree with the same rule. Between cells the cook keeps the border lines equal (`docs/format.md`, Borders).
- **Seats:** coarse land needs only the FILE rung (640 kinds); copies need MODELS (96). A kind without that seat shows land without its trees.
- **The player:** the coarse form must not carry anyone. It is up to 4 m wrong, and `own_error` in the files reaches 34 m at step 8 [M]. Keep today's rule: whoever lands is held in place until the solid pages underfoot are here, while the coarse land is already drawn. Without a net that means standing still, not falling.
- **A jump without a net:** the test must keep the zone's front on disk. A kind whose file isn't open has no tree, only its far record (`world.rs:1073`).

#### 3. What breaks

**Piece 9**
- **`scaled` has two meanings.** `tone.wgsl` wants picture/canvas; the eye and lens meters (`renderer.rs:2032-2059`) want picture/texture. Split into `PICTURE.zw` and a new pair.
- **Vignette** in `tone.wgsl` divides by `textureDimensions(ws_light)`: wrong once the light is smaller than the canvas.
- **`ws_scaled` and `ws_edged`** must be off with history: it is at canvas size already. Tone still takes the look from the nearest light pixel, through `ws_plain`.
- **Depth readers:** `pyramid`, `contact`, `shafts`, `beams` need a one-sample text (`texture_depth_2d`; the `textureLoad` calls stay). `ws_least` takes 1 value, not 4. `layouts.rs:325` needs a second kind. The two pyramids share one layout (`cover.rs:98`), but the hiders' stays at 4 samples: split it.
- **Hiding:** both halves of a frame must use the same jitter, or the edges of hidden things flicker.
- **Look codes:** `bloom.wgsl first`, eye, lens and tone read alpha. Miss one and a zone gets a wrong grade.
- **Detail doesn't fall by itself:** `client/steering.rs:123 rows()` counts up to 1,964 rows whatever is drawn. With history it must count 1,340 (0.68 of all distances). `w.grow` must use the scene's height as well.
- **Glow** reads the jittered light and may shimmer. Way out: read the last history.
- **`between`** (a picture shown again) needs part 1 and one sample: refuse it with history.
- **Pace** changes the part at run time: keep the history, only the matrices change.
- **`target_bytes` (`:1071`)** leaves out the hiders' depth. Add it, or the 100 MB is a wrong number.
- **Phones, low, `aa=1`:** no history, texts byte for byte the same.
- **Stills and photo tools:** `still` must draw 16 frames before it takes the picture, or every comparison is noise.

**Piece 11**
- **Page limit:** `steering.rs:17 page_limit` must lose the held pages, or land near the feet goes coarser without anyone knowing why.
- **Counters:** `fill_pools(fixed)` counts nodes, not pages. Held pages belong to every level's sum.
- **Tests that end with "nothing needed"** see the held assets: switch off by default.
- **People, plants, shadows:** nothing. Plants need tables, so held kinds have no grass until they are really open.
- **Old zone files online:** they work, since steps have been in the records from the start. No new cook, no rename.
- **Phones:** off (24,000 pages). Later, step 9 up is 1.7 MB in card form [M].
- **Piece 5:** the same reference, counted in bytes. **Piece 12:** `cook/needs.rs:102` only warns; the refusal goes there.

#### 4. The switch
- `?history=1` and `?ladder=8` in `client/params.rs:560 set()`, both 0. They go to `Setup.history` and `Config.ladder_step`.
- `PIXELS[0]` becomes 4.2e6 only with history on.
- Shader texts are changed only when history is on; a test compares the texts with it off to today's.
- One build, two addresses. Pairs with `tools/flight/pair.ts`. A change needs a reload, since targets and pipelines are made once.

#### 5. Commits, in order

| No. | What                              | Lines | Proof                 |
|-----|-----------------------------------|------:|-----------------------|
| 9a  | Two sizes in `Targets`, `scaled`  |   120 | off: same pixels;     |
|     | split, vignette, `target_bytes`   |       | MB of targets         |
| 9b  | One sample: two passes and depth  |   150 | `tools/passes/fly.ts` |
|     | readers                           |       | 81 places; triangles  |
| 9c  | Jitter in `row`, sky              |    60 | row test: off = same  |
| 9d  | Flags in alpha, `ws_plain`        |    80 | gpu tests `looks`,    |
|     |                                   |       | `lens`, `eye`, `glow` |
| 9e  | `history.wgsl`, tone reads it     |   260 | new gpu test: a still |
|     |                                   |       | edge converges; ms    |
| 9f  | Rows, `grow`, mip bias            |    40 | triangles, pages      |
| 9g  | Hero's matrix                     |    60 | gpu test `hero`; film |
| 9h  | Names at canvas size              |   120 | picture of a crowd    |
| 11a | `ladder.rs`: `hold`, extra ref    |   180 | stream tests: held    |
|     |                                   |       | after 100 jumps       |
| 11b | Room, `page_limit`, order         |    80 | `replay.rs`, pages    |
| 11c | Param, openings of all kinds      |    90 | bytes before PLAY     |
| 11d | Jump without a net                |    60 | stream test `lost`;   |
|     |                                   |       | film, no hole         |
| 11e | Cook refuses over the limit       |    30 | cook test             |

- Files: 9a-9h `gpu/{renderer,rows,layouts,cover,wgsl}.rs`, `gpu/wgsl/*`, `client/{draw,share,params,steering,world}.rs`. 11a-b `stream/`; 11c `client/{openings,world,params}.rs`.
- 9b is worth having alone: it repairs `aa=1`.
- `steering.rs` and `stream/` are M1's, `entry.wgsl` is M2's: agree on 9f and 11b first.

#### Showing wave 3 early
1. **Today, by address only, as bounds and not as the result.** Worst case: `scale=0.6&aa=1&edges=1&detail=0.68`. It has no history, no hiding pass and no contact lines, so it looks worse and draws more triangles than the plan will. Best case: today's picture scaled to 2549x1647 and back up. Tell the owner that the truth lies between.
2. **The soonest fair pair is 9a to 9f**, about 710 lines, on today's zone files. It doesn't need 5, 6, 10, 11 or 13. Wood and Night Market, each as a still **and as a 10 s film in motion**: a still flatters history, because all its faults are in motion. Add `detail=` and `plants=` to imitate the cap of piece 10.
3. **11 shows nothing in a settled pair.** Show a film of a jump with the net off, old beside new.

#### 6. What the plan got wrong, and what is open

**Wrong**
1. **"11: cook, stream."** No cook. The form is in every file, and the work is in `stream` and `client`.
2. **"20 MB."** Right only in card form at 4 m, and then full to the brim. The plan's 4.1 MB for ten zones counts one cut; with the levels above it, it is 7.8 [M]. **11 as a product waits for piece 5.** Before that, build and test it with step 9 up.
3. **"27 zones."** The world online has 10 kinds; the 17 small ones aren't in it.
4. **"What holds the player up."** Not the coarse form, ever. Solid pages do, and today's waiting is right.
5. **"One sample" is no switch to flip:** it turns off hiding, contact lines and beams.
6. **"The allowed error grows with the smaller picture."** Not by itself: `steering::rows`.
7. **"Canvas at most 4.2 M."** Doesn't exist on Apple. Without it the history breaks the 100 MB.
8. **`set_part` is no way to save memory.**
9. **The file list for 9** leaves out bloom, looks, the meters, cover, layouts, contact, shafts, beams, sky, names, hero, bodies, steering and world.

**Only a trial answers**
- Do grass and leaves stay sharp in wind, or turn to mush? This decides piece 9.
- Do sparks, rain and neon on water survive the clamp?
- Is the smear behind ships and doors visible without a flag?
- Does the strip where two looks mix (no flag possible there) show ghosts of people?
- Milliseconds of `history.wgsl` on a plain M chip.
- Is 4 m good enough for the first second after a jump, or does the city need step 7 (4.7 MB more [M])?

## 10. Order of commits, owners, and the sum again

### 1. Can it be built

1. Yes, every piece can be built behind a switch, but **the plan's 1,000 MB of VRAM can't be reached with these pieces**. I get about 1,180 MB with the driver's blocks at 176, 1,440 at 436, and no reserve.
2. The largest risk in the code is piece 5: every reader of `ws_pages` points changes at once, and 14 bytes a triangle becomes 31 to 38 with near pages.
3. As written, two things are impossible: "no picture changes" in wave 2 with a cap of 0.85 M, and 176 for the blocks while any counting step runs.

Marks: **[c]** read in the code (origin/main 32d4229cf), **[m]** measured by others, **[r]** reckoned, **[g]** guess. `gpu/` and `client/` mean `crates/<name>/src/`.

### 2. Corrections

**The plan**
- **Blocks at 176:** a small page needs 176 MB for drawing alone, but **294 with one counting step** [m, memory15.md, 11:17]. Our cut has up to 16 dispatches (`gpu/renderer.rs`, `ORDER`). So 294 is the honest floor, and the plan's own bar (260) is already missed.
- **Triangle list 147 to 16:** nobody designed it. `indices` is fixed at 35 Mi (`gpu/rows.rs:839`). It is commit 27 below.
- **Chrome 95, mapped 40, small stores 48:** no commit leads there. I count 137, 70 and 130.
- **Kept second pass:** the cure frees it only where the sky doesn't need it. In Pine Hollow 372 MB stay until piece 9.

**Shapes**
- **Name clash:** `ws_bits(placed, bare)` exists (`entry.wgsl:60`). Call the new one `ws_take`.
- **`vs_sun` alone isn't enough:** `sun_holes.wgsl` calls `ws_unpack(packed)` and `dpdx(v.to_eye)`. It needs the old `Packed` and its own unpack as well.
- **1 KiB pieces overflow today.** A part's page address has 19 bits: 16 in `page_morph`, 3 in `frame` (`cut_pages.wgsl:44-46`, `cut_parts.wgsl:47`). 62,000 pages x 16 = 992,000 is over 524,288. Allowed only up to 32,768 pages, checked by a test.

**Streamer**
- **Its MB table divides by 5, for 14 bytes.** With 31 to 38 bytes the divisor is about 2.1 [r]. At 2,234 rows, without the 7 px ladder (which adds about 110 near the ground):

| Rule, MB          | 2 m | 30 m | 100 m | 400 m |
|-------------------|----:|-----:|------:|------:|
| Has a pixel       |  69 |   77 |   146 |   263 |
| Passed the hiding | 143 |  177 |   313 |   345 |

- **`indirect-first-instance` can be avoided.** Let the step set a bit that `vs_living` reads, and return a point without area. Such triangles take no corner store (`docs/memory.md`, "All without area: 15 MB") [m]. It still skins the corners. It also works in Safari.
- **Hiders:** those outside the view or without area cost no store either, so count them apart from the cap.

**Stores**
- `begins_least` is on for exactly 24,000 pages (`client/steering.rs:100`, `rows.rs` `SMALL`). So **`?pages=24000&first=24000` tests a small store without holes today, with no build** (393 MB).
- Fixed pages (`first == pages`) also end the second buffer where the card binds enough (`rows.rs`, `first_piece`). Reads get cheaper and one binding comes free.

**Picture**
- **Jitter leaks into shadows:** `gpu/sun.rs:204` starts with `let mut row = *eye`. Set `copies[1..3]` to 0 there.
- **20 MB for the coarse form** is `write_card`'s size with finished light. In the tight form it is about 16 for the ten kinds online and 40 for all 27 [r].

### 3. Clashes

| Where             | Who     | Rule                                   |
|-------------------|---------|----------------------------------------|
| `entry.wgsl`      | 5, 6, 9 | M2 alone. Order 5, 6, then 9           |
| `world.wgsl`      | 5, 8    | M2 alone. 8 stays in `cut*.wgsl`       |
| `Steps` in        | 8       | M1. Test `crowd.rs:13` has 136 fixed   |
| `cut.wgsl`        |         |                                        |
| `steer.rs`        | 4, 8    | M1 does both (`starve` and line 1412)  |
| `steering.rs`     | 4, 8, 9,| M1; others hand over a patch           |
|                   | 11      |                                        |
| `rows.rs`         | all     | M3; others hand over a patch           |
| `params.rs`       | all     | commit 0, then closed                  |
| `renderer.rs`     | 2, 4, 7,| M3 in A, M1 in B, M3 for the ring, M2  |
|                   | 8, 9    | in C                                   |
| `bodies.rs`       | 3, 4, 9 | M1, then M3 (`BodyRoom`), then M2      |

**Clashes in meaning, which no merge shows:**

1. **7 against 8, the worst one.** With `ease` above 0 the card draws the coarser form, so the finer one is never named. After 1 s it counts as "proven hidden", the brain drops it, `ease` falls, and it is missing. **Rule:** a node is hidden only if neither it nor the coarser form standing in for it was named, and never while `ease > 0`.
2. **6 against 9.** `ws_to_eye` works back from the pixel's place, and jitter moves that place. Subtract `ws_frame.copies.yz` there, from the start (it is 0 today).
3. **7 against 9.** `shown.wgsl` reads a depth of four samples. Write it with a marker line for the kind of depth, like the pyramid.
4. **5 against 2, RAM.** An answer has a fixed 16 KiB for each page (`client/plan.rs:332`, `ready.rs:172`, `world.rs:2105`). Half would travel empty, and `way=60` counts it. Send packed pages close together, with an offset for each.
5. **5 against 2, time.** Packing costs about 1.1 s with two loaders [r]. PLAY takes about 12 s [m, one visit], so that alone eats the whole bar of 10 %. Judge both together.
6. **5 against 11.** `ladder_pages` counts pages. Count KiB from the first day.
7. **8 against `ORDER`.** Steps are known by number (`renderer.rs`, `CUT: [..; 11]`). Append `aim` as number 11 and list it between 2 and 3. Don't renumber.
8. **`write_in_page` against the ring.** `world.rs:2134` and `2176` write in the same picture as the page's arrival. Both go through the ring, or neither.
9. **Compiling anew.** 5b, 5c and 6 change every zone's shader. Put them online in one release.

### 4. One order of commits

s = small, m = middle, l = large. ★ = shortest way to the first real number.

**Before any build, by address only (Pine Hollow, three visits):** `loaders=2`; `passes=0`; `pages=24000&first=24000`.

**A: wave 1 and the first number**

| #  | Piece | What and files             | Size | Needs | Test                |
|----|-------|----------------------------|------|-------|---------------------|
| 0  | all   | All switches, fields,      | m    | -     | same pictures       |
|    |       | hooks:                     |      |       |                     |
|    |       | `params`, `rows`, `draw`,  |      |       |                     |
|    |       | `world`                    |      |       |                     |
| 1★ | 5     | `tight.rs`, shapes only,   | l    | -     | all 27 files equal, |
|    |       | and its                    |      |       |                     |
|    |       | count. **Bytes a           |      |       | processor only      |
|    |       | triangle**                 |      |       |                     |
| 2★ | 5     | Accessors, plain form:     | m    | -     | `gpu/tests`, equal  |
|    |       | `world`,                   |      |       |                     |
|    |       | `entry` and 8 texts        |      |       | pictures, clocks    |
| 3★ | 5     | Tight body: `wgsl.rs`,     | m    | 1, 2  | new `tests/tight`   |
|    |       | `device.rs`                |      |       |                     |
| 4★ | 5     | Arrival: `plan.rs`,        | m    | 0, 3  | `checkPages`, 0     |
|    |       | `page_kib`, 4              |      |       |                     |
|    |       | other writers. **ms in the |      |       | errors, `price.ts`  |
|    |       | wood**                     |      |       |                     |
| 5  | 1     | Cure 89e89877e on 60       | s    | -     | `hiding.rs`         |
| 6  | 4     | Count what is made after   | s    | 0     | list of names       |
|    |       | PLAY:                      |      |       |                     |
|    |       | `pools.rs`                 |      |       |                     |
| 7  | 8     | Count everything:          | m    | 0     | `cap.js`, 1 %       |
|    |       | `timers`, `report`         |      |       |                     |
| 8  | 2     | Give answers back: `came`, | s    | 0     | `came` tests, RAM   |
|    |       | `world`                    |      |       |                     |
| 9  | 2     | Music in parts (ready, in  | s    | -     | `music.ts`          |
|    |       | 60.1)                      |      |       |                     |
| 10 | 2     | Two loaders, then          | m    | 8     | `order` tests,      |
|    |       | `way=60`: `order`,         |      |       |                     |
|    |       | `openings`, `tables`       |      |       | PLAY, RAM           |
| 11 | 3     | Hidden people:             | m    | 7     | `fly.ts` pairs      |
|    |       | `bodies_hide.wgsl`,        |      |       |                     |
|    |       | `bodies`, `layouts`        |      |       |                     |
| 12 | 8     | Limit for hiders:          | s    | 7     | clusters < +5 %     |
|    |       | `cover.rs`                 |      |       |                     |
| 13 | 4     | Resize: destroy first:     | s    | 0     | by hand, peak       |
|    |       | `renderer`                 |      |       |                     |
| 14 | 4     | From e6: strips; hiders'   | 3 s  | 13    | its own tests       |
|    |       | depth;                     |      |       |                     |
|    |       | short moves                |      |       |                     |

**B: wave 2**

| #  | Piece | What and files            | Size | Needs  | Test                |
|----|-------|---------------------------|------|--------|---------------------|
| 15 | 5     | Near pages packed:        | m    | 4      | as 1 and 3          |
|    |       | `tight`, `entry`          |      |        |                     |
| 16 | 5, 2  | Answers close together:   | m    | 10, 15 | `checkPages`, RAM   |
|    |       | `plan`,                   |      |        |                     |
|    |       | `ready`, `world`          |      |        |                     |
| 17 | 8     | Longer `Steps`, curve,    | m    | 12     | curve = offered     |
|    |       | only counted              |      |        |                     |
| 18 | 8     | `aim.wgsl`, one pass:     | l    | 17     | same logic in Rust  |
|    |       | `renderer`,               |      |        |                     |
|    |       | `layouts`, `wgsl.rs`      |      |        |                     |
| 19 | 8     | Two passes, and the sun   | m    | 18     | 10 min of jumps     |
| 20 | 8     | Brain hears `wanted`:     | m    | 19     | `gives_way`,        |
|    |       | `steer.rs`,               |      |        |                     |
|    |       | `steering.rs`             |      |        | `no_jumps`          |
| 21 | 3     | Sum for people:           | s    | 11     | unit test           |
|    |       | `actors.rs`               |      |        |                     |
| 22 | 4     | `fixed`: share, `starve`, | m    | 20     | `phone --tiles-fit` |
|    |       | tiles                     |      |        |                     |
| 23 | 4     | Fixed numbers, whole      | m    | 6, 22  | 6 says 0; `MARKS`   |
|    |       | pictures, sun,            |      |        |                     |
|    |       | small sizes: `rows`,      |      |        |                     |
|    |       | `pools`                   |      |        |                     |
| 24 | 4     | `BodyRoom`, figures:      | m    | 11, 14 | 6 says 0            |
|    |       | `bodies`, `hero`          |      |        |                     |
| 25 | 6     | Thin corner, `vs_sun`,    | m    | 15     | corner test 66/108, |
|    |       | `fs_sun`                  |      |        |                     |
|    |       |                           |      |        | edges, shadows      |
| 26 | 5, 4  | Pages in one size,        | s    | 15, 22 | walk, turn, flight  |
|    |       | smaller store             |      |        |                     |
| 27 | 8     | Triangle list as large as | s    | 19, 20 | nothing dropped,    |
|    |       | the cap:                  |      |        |                     |
|    |       | `rows.rs`, only with      |      |        | `MARKS`             |
|    |       | `most` set                |      |        |                     |
| 28 | 7     | `card_hides` in `stream`  | m    | 20     | `winners` tests     |
| 29 | 7     | `shown.wgsl` by `cull`,   | 2 m  | 28     | against `names`     |
|    |       | then by depth             |      |        |                     |
| 30 | 5     | 1 KiB pieces, only to     | m    | 26     | `stream` tests      |
|    |       | 32,768 pages              |      |        |                     |
| 31 | 2     | Upload ring: `ring`,      | l    | 23, 29 | read back, 0 errors |
|    |       | `pools`                   |      |        |                     |

**C: wave 3, void as written, see chapter 3** (nobody starts here)

| #  | Piece  | What                      | Size | Needs  | Test               |
|----|--------|---------------------------|------|--------|--------------------|
| 32 | 9      | 9a, 9b: two sizes, one    | 2 m  | 25, 31 | `fly.ts`, MB       |
|    |        | sample                    |      |        |                    |
| 33 | 9      | 9c to 9f: jitter, flags,  | l    | 32     | film in motion     |
|    |        | history,                  |      |        |                    |
|    |        | rows (in 4 commits)       |      |        |                    |
| 34 | 9      | 9g, 9h: hero's matrix,    | 2 m  | 33     | film, crowd        |
|    |        | names                     |      |        |                    |
| 35 | 11     | 11a to 11d: held coarse   | 4 m  | 26, 28 | 100 jumps, no net  |
|    |        | form                      |      |        |                    |
| 36 | 12, 13 | The tool refuses; zones   | s, l | 35     | cook test          |
|    |        | cooked                    |      |        |                    |
| 37 | 14, 10 | House fronts, budgets,    | l    | 36     | tiles 5,000, pairs |
|    |        | low people                |      |        |                    |
| 38 | 2      | Ready shapes, last, if at | m    | 31     | time of a jump     |
|    |        | all                       |      |        |                    |

- **The first number costs nothing on the card:** commit 1. **The second is 4:** milliseconds in Pine Hollow. Leave near pages plain until then, and `?tight=1&pages=24000&first=24000` gives MB in the same visit.
- **Cap in B:** 2 M, so the picture stays. 0.6 and 0.85 M come in C.

### 5. Three places

A file has one owner in each phase. Whoever else needs a line there gives the owner a patch of at most 10 lines. A phase changes only when all three have pushed.

| Phase | M1                     | M2                    | M3                  |
|-------|------------------------|-----------------------|---------------------|
| A     | 7, 11, 12              | 1, 2, 3, 4            | 0, 5, 6, 8, 9, 10,  |
|       |                        |                       | 13, 14              |
| B     | 17, 18, 19, 20, 21, 28,| 15, 16, 25, 30        | 22, 23, 24, 26, 27, |
|       | 29                     |                       | 31                  |
| C     | 35                     | 32, 33, 34            | 36, 38; 37 belongs  |
|       |                        |                       | to the zones' five  |

| Owner     | Files                                                       |
|-----------|-------------------------------------------------------------|
| M1        | `stream/*`, `steering`, `actors`, `timers`, `report`,       |
|           | `cover`, `layouts`, `cut*`, `crowd`, `share`, `aim`, `shown`|
| M2        | `format/*`, `plan`, `ready`, `zone`, `entry`, `world.wgsl`, |
|           | `wgsl.rs`, `device`, `sun_picture`, `sun_holes`             |
| M3        | `rows`, `pools`, `params`, `draw`, `world.rs`, `seated`,    |
|           | `hiding`, `came`, `order`, `loaders`, `hero`, `ring`, `web` |

**Handed over by name:**
- `renderer.rs`: M3 until 14, M1 until 29, M3 for 31, M2 in C. So 31 waits for 29.
- `bodies.rs`: M1 until 11, then M3 for 14 (short moves) and 24, M2 in C.
- `layouts.rs`, `cover.rs`: M2 in C.
- `sun.rs`, `beams`: M3 for 14, M2 from 25 on.
- **Patches:** M2 to M3: `page_kib` and the writers in `world.rs` and `seated.rs` (4, 16), pieces in `rows.rs` (30). M2 to M1: `pieces.rs` (30). M1 to M3: `STEP_BYTES` (17), `counted` and `showed` in `world.rs` (20, 29). M1 to M2: step names in `wgsl.rs` (11, 18, 29). M3 to M1: `fixed` in `steering.rs` and `starve` (22).

### 6. The memory sum again

**VRAM in Pine Hollow, MB, at the highest moment after PLAY [r unless marked]**

| Store                           | Wave 2 | Wave 3 | Plan |
|---------------------------------|-------:|-------:|-----:|
| Chrome's graphics process [m]   |    137 |    137 |   95 |
| Driver, mapped [m]              |     70 |     70 |   40 |
| Window pictures                 |    220 |    160 |  160 |
| Scene (wave 2: 372 second pass) |    490 |     83 |  100 |
| Sun's shadow                    |     38 |     38 |   28 |
| Corners, cap 2 M, then 0.85 M   |    216 |    105 |   90 |
| Triangle list                   |     26 |     16 |   16 |
| Fine shapes                     |    300 |    140 |   72 |
| Coarse world, ten kinds         |      0 |     16 |   20 |
| Tiles (wave 3 only with 14)     |    168 |     88 |   88 |
| Small stores and people         |    145 |    130 |   74 |
| Upload                          |     20 |     20 |   12 |
| **Without the blocks**          |  1,830 |  1,003 |  795 |
| **Blocks at 176**               |  2,006 |  1,179 |  971 |
| Blocks at 294, measured floor   |  2,124 |  1,297 |    - |
| **Blocks at 436**               |  2,266 |  1,439 | 1,231|

- **No reserve is in it.** The plan's column leaves out its 29.
- **Corners:** 241 MB at 1.28 M and 396 at 2.56 M [m] give 328 at 2 M; times 0.66 for the new corner. Range in wave 3: 88 to 123.
- **Shapes:** 255 to 355 in wave 2, 110 to 155 in wave 3. Above 100 m they get coarser.
- **The city in wave 2** is about 350 lower, if the cure keeps the second pass off there.
- **Without piece 14** wave 3 is 80 higher. **With all 27 kinds** it is about 24 higher.

**RAM, MB, highest moment while loading.** The driver's blocks don't lie here, so both columns are the same.

| Part                                | Today  | Wave 2       | Wave 3       |
|-------------------------------------|-------:|-------------:|-------------:|
| Browser, network, small parts       |    161 |          163 |          163 |
| Drawing worker, people, page        |    234 |          238 |          238 |
| Loaders, four, then two             |    194 |          121 |          121 |
| Music                               |     25 |            5 |            5 |
| JavaScript                          |    100 |          100 |          100 |
| Own ring (perhaps counted twice)    |      0 |           20 |           20 |
| Held coarse form, open files [g]    |      0 |            0 |            5 |
| Without a name                      |    421 |   146 to 421 |   146 to 421 |
| **Wood, blocks at 176 or 436**      |  1,135 | 793 to 1,068 | 798 to 1,073 |
| **City, about 114 more**            |  1,249 | 907 to 1,182 | 912 to 1,187 |

- **RAM hangs on one question:** whether commit 8 frees the 275 MB without a name. It is a guess and costs 30 lines, so do it early.
- **At rest** about 690, or 840 with ready shapes.

**The honest number:** 1,000 MB of RAM is possible. For VRAM these pieces end at 1,300 to 1,450, and at 1,200 only if the blocks fall to 176. Jake keeps the 1,000.

### 7. Stop signs

| After  | Stop when                                    | Then                 |
|--------|----------------------------------------------|----------------------|
| 1      | shapes over 30 bytes a triangle, or any page | no 5; the store      |
|        | over 16 KiB without a way out                | stays plain          |
| 1      | one point, end or triangle differs           | nothing gets drawn   |
| 2      | plain form over 0.1 ms slower                | mend it first        |
| 4      | tight costs over 1 ms in the wood (1.5 M     | ring of plain        |
|        | clocks), or over 0.3 ms in `cull`            | points, measure anew |
| 4, 10  | PLAY over 10 % longer, both together         | three loaders, or    |
|        |                                              | pack only at rest    |
| any    | one card error, or one hole                  | switch off, find it  |
| 8, 10  | city's RAM over 1,000 in one of three visits | ask Jake; no 38      |
| 11     | fewer than 100,000 triangles gone in the     | only 21 counts       |
|        | wood                                         |                      |
| 17, 18 | curve and `aim` over 0.2 ms                  | coarser curve        |
| 19     | a picture over 1.1 x the cap, a dropped      | no 27: a short list  |
|        | rank, or                                     |                      |
|        | `ease` swinging more than once a second      | would make holes     |
| 25     | less than 20 % off the corners, or edges     | keep 80 bytes, lower |
|        | show                                         |                      |
|        |                                              | the cap              |
| 26     | detail over 0.03 lower at any second         | larger store         |
| 29     | detail under 0.95 on the ground, or flicker  | `shows=0`            |
| 33     | Jake sees mush or ghosts in motion, or over  | no wave 3; the limit |
|        | 1 ms on his Mac                              | moves                |
| 35     | coarse form over 20 MB for ten kinds         | hold from step 9 up  |

**Stop now, before wave 3 is promised:** weigh the blocks in the real engine with `passes=0`. If they stay over 260, and 294 on a small page says they will, Jake has to choose the number first. Waves 1 and 2 are worth building either way.

## 11. How other games do it

| Mark | How sure the source is            |
|------|-----------------------------------|
| A    | talk or paper by the makers       |
| B    | measured by others                |
| C    | taken apart by fans               |
| D    | nothing published on memory       |

- **World of Warcraft (C).**
  - Holds: no split was ever published.
  - Swaps: tiles of 533 yards. Ground is fetched 256 ahead and things only 64 while moving, 1,024 and 512 behind a loading screen. Flying speed has a cap for each continent.
  - We take: ground reaches farther than things, a tiny outline of the whole continent is always there, and all characters' pictures share one fixed store (32 MB there).
  - We can't take: fog at the end, loading screens, splitting a crowd between copies of the city.
- **Guild Wars 2 (C, memory B).** 500 to 800 MB of video memory and about 1 GB of RAM in 2012. Separate maps with loading screens. We take: a fixed number of sharp people, all others in a few shared bodies, nobody invisible.
- **Where Winds Meet (B).** 5 to 7 GB at best settings. Swapping: nothing published. We take only a warning: count screen pictures one by one.
- **Black Desert (B).** 3.1 to 5.2 GB of video memory; what doesn't fit spills into RAM. Swapping: nothing published. Spilling is no way out on a Mac, where both are the same memory.
- **Genshin Impact (A for shadows, else D).** We take: far shadows are drawn in turns, not all in each picture.
- **Fortnite (A).** No split published. Cells near you are loaded, merged stand-ins lie beyond. We take: shapes have one fixed pool with a coarsest piece that never leaves, and **every list needs its own guard**, because a full list makes shapes vanish. Epic couldn't see the driver's share either.
- **Roblox (A).** One sharpness budget for all textures, coarse first: 280 to 155 MB in a city. We take that rule. Things there are dropped farthest first.
- **GTA 5 (C).** Ran with 512 MB in all; the split is not published. A whole district far away is one shape of 2,500 triangles. We take: coarser before faster, and top speed is a memory number.
- **GTA 6 (D).** Nothing published. Nothing taken.
- **Breath of the Wild (C).** 1 GB for the game. 3 x 3 squares are loaded, a small set always. It checks every store in every picture and acts at 5 % free. We take that low mark.
- **Skyrim (C).** 512 MB. 5 x 5 cells, merged parents of 4, 8 and 16 cells beyond. We take: whatever grows with hours of play needs a ceiling too.
- **Just Cause 3 (A; memory D).** A far forest is a bumpy blanket and not trees. We take it as the fallback for far woods.
- **The Witcher 3 (B, ground A).** At most about 1.8 GB on PC in 2015. The whole ground takes 30 MB as rings of heights. We take: a fixed number for textures, where full means blurrier.
- **Red Dead Redemption 2 (A for the sky, B for PC).** 4 to 5.5 GB on PC at best settings. We take: far mountain shadows can come from the height map.
- **Spider-Man (A, best numbers).** 195 MB for a far city that is always there, 9 to 12 tiles near. Only the three tiles ahead are fetched, and the sharpest part only at low speed. We take all of that.
- **Call of Duty (A).** A city block of 10,000 models becomes one shape with one material. We take that for Nine Dragon City's far blocks.
- **Counter-Strike 2 (B).** 2.8 GB on Low, one closed map. Swapping: nothing published. No proof for us.
- **Ghost of Tsushima (A).** 5.1 GB listed. One number makes everything coarser until it fits, and an arrival loads as if things were 2.2 times farther away. We take both.
- **Death Stranding (C; streaming D).** One wear map travels with the player. Useful later, no saving counted.
- **Horizon Zero Dawn (A).** Seats by count: 9 full, 9 medium, 9 low, 12 always there. We take that as the rule for borders.
- **No Man's Sky (A).** Makes its land by formula; totals are not published. We take only the order: rough and whole first, then what lies ahead.
- **Assassin's Creed Unity (A).** 40 full people, 160 bodies in a pool, 2 KB for each further person. We take the pool.
- **Unreal's Nanite (A).** 9.3 bytes a triangle in memory against our 71. We take tight numbers. This is the largest lever on our own stores.

**The rules they share**
- Stores have a fixed size, and full means coarser or later.
- A merged, rough world is always there.
- Full detail is a small, fixed number of squares.
- Speed makes things coarser.
- A jump loads less, not faster.
- People are a pool.

**None of them proves that 1,000 MB is enough for this picture at this size.**

## 12. When to stop and choose another way

- **Blocks stay above about 260 MB** in the real engine after step 1. Then 1,000 is dead. Offer 1,250 to 1,350 with this same design.
- **Blocks and the three window pictures both stay.** Then VRAM is about 1,230 to 1,320 before any reserve.
- **The short jump after PLAY can't be explained or removed.** Then no limit "at every moment" can be promised.
- **Card form costs more than 1 ms, or shows cracks.** Shapes alone would then take 134 MB or more.
- **The cap needs more than about 1.0 M in one pass** for a picture the owner accepts in the wood or the market.
- **The owner has said no to a plainer picture, and no to a higher limit.** So the room has to come from what nobody sees.
- **RAM still passes 1,000** in the city with two loaders and 60 MB on the way.

**The other way, if VRAM dies:** keep steps 3 to 9 and sign a higher number. They still take VRAM from today's 2,500 to 4,200 MB at rest down to about 1,300. Nothing of the work is lost.

## 13. Not known yet, cheapest first

Cheapest first:

1. What the three window pictures are, and whether a real window has them too. All weighings were headless.
2. Whether the wood's people can simply be left out where nobody sees them. This may be the cheapest gain of all: 440,000 triangles.
3. What the short jump of about 1,100 MB after PLAY is.
4. What brings the driver's 260 to 348 MB above its floor. This is the most important one.
5. What makes the shared block of 42 MB.
6. What the 275 MB or so of nameless RAM are that exist only while loading.
7. How much is hidden in Nalati, Dunes and Sky Reach, and whether their triangles are grass, trees or neighbours.
8. Corners at 1.1 M triangles with 40 bytes in the real engine, and in the Night Market. So far this is only reckoned.
9. What the card form costs in milliseconds. It has never been drawn.
10. How many different tiles the city needs at the smaller scene once neighbours are held back.
11. How the picture looks in motion with history, on leaves above all.
12. RAM and VRAM at a border of the two heaviest zones, and after an hour of play. Neither was weighed.
