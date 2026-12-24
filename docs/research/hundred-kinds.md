# 100 kinds of zones

The aim: 6,561 zones by different people. You fly, only what is around you comes down, memory stays
flat and nobody waits. Memory, disk and start are the same with 10, 32, 100 or 1,000 kinds.

Written on 2026-12-24. *Measured* means read from the ten zone files that are online since release 37, or
from a world file that exists. *Worked out* means calculated from those. No engine ran for this page. The
line numbers were put right the same day: at first models counted as needed at any distance, and tables at
their unpacked size.

## 1. What grows with the number of kinds

**Since release 30 the page no longer loads all kinds at the start.** It opens those in the 5 x 5 and
closes most of their data again. The runs that died at 32 kinds are from 23 December, on an older
page. Today's page has not been flown with 32 or 100 kinds, so nothing here says that it passes.

One kind, the mean of our ten, in MB (measured):

| Part of a kind                         | Mean | Most |
|----------------------------------------|-----:|-----:|
| Whole file                             | 41.5 | 78.1 |
| Opening: front, tables, coarse look    |  3.9 |  5.6 |
| Kept by the drawing worker once opened | 1.58 | 2.33 |

"Different" kinds are laid out so that no two neighbours are alike. MB unless it says otherwise:

| What                             |   10 |   32 |  100 |  1,000 |
|----------------------------------|-----:|-----:|-----:|-------:|
| Different kinds in the 5 x 5 (1) |  9.8 | 18.6 | 22.8 |   24.8 |
| **On the line at the start**     |      |      |      |        |
| World file, packed (2)           | 2.42 | 2.47 | 2.63 |    4.7 |
| List of kinds, `.kinds`          | 0.01 | 0.02 | 0.07 |   0.65 |
| Whole files of the 5 x 5         |  415 |  770 |  945 |  1,030 |
| Far openings on an idle line     |    0 |   52 |  230 |    230 |
| First walk: carries, water, wind | 0.10 | 0.32 |  1.0 |     10 |
| **Seconds at 50 Mbit/s**         |      |      |      |        |
| Until the 5 x 5 is there, whole  |   66 |  123 |  151 |    165 |
| **In memory**                    |      |      |      |        |
| Facts, if all kinds were visited |   16 |   51 |  158 |  1,580 |
| Walk texts, unpacked             |  0.4 |  1.2 |  3.8 |     38 |
| Open fronts, computers (3)       |   96 |   96 |   96 |     96 |
| **On the card** (4)              | same | same | same |   same |
| **On disk, at most**             |  448 |  832 | 1,000 |  1,000 |

The column for 10 is measured, but for its seconds and the disk; the others are worked out.
(1) Simulated on 81 x 81 cells. (2) 81 x 81 cells; each kind adds 4.2 KB, 2.3 KB packed.
(3) At most; 64 on phones. (4) Fixed by the seats.

What is wrong today, the worst first:

1. **Facts are never closed.** `Kind::open` in `world.rs` puts a kind's facts and shader text in the
   drawing worker, and nothing takes them out. The seats count them against a budget of 32 MB, but a
   kind that loses its seat only frees the card. Fine at 32, too much for a phone at 100, the end at 1,000.
2. **The 5 x 5 comes whole.** 25 different kinds are 1,030 MB before PLAY, and they don't fit into the
   1 GB on disk either: zones round the player would push each other out. The later limit of 250 MB
   holds six whole kinds.
3. **Walk texts are for the whole world.** The first step on foot loads carries, water and wind of all
   kinds: 10 MB packed at 1,000.
4. **Without a fitting `.kinds` the page opens every kind at the start:** 125 MB at 32 kinds, 390 MB at
   100. `prepare.ts` only prints a line when the list is missing. The change that stops it is ready.
5. **The world file and the list of kinds** grow slowly. That is harmless at 100, and 0.45 s more at
   1,000.
6. **The first loader's lists of pieces** stay for every kind that was ever open. Size not measured.

Doesn't grow: the card's tables, pipelines and draw lists (seats), the solid things (nine zones), the
menu (twelve cards), music and heroes (each loaded when needed).

*Measured in a browser, on the older page:* the card held 4,379, 4,534 and 4,400 MB at its highest
with 9, 32 and 100 kinds. The whole browser held 3,899, 5,019 and 5,430 MB.

## 2. The number that decides it

**With a different kind in every cell, 50 Mbit/s carries the hoverboard only just, and not the
flight.** Each 562.5 m a new row of five kinds comes into the 5 x 5. With today's openings, worked out:

| Mbit/s needed for                  | Mean kinds | Heaviest kind x 5 |
|------------------------------------|-----------:|------------------:|
| Board off the road, 20 m/s         |         20 |                42 |
| **Board on the road, 40 m/s**      |     **40** |            **83** |
| Flight 333 m up, 100 m/s           |         70 |               159 |
| Flight 1,000 m up, 300 m/s         |        108 |               162 |
| Flight 6,667 m up, 2,000 m/s (top) |        612 |               922 |

- This counts only what the eye needs on the way past, at the streamer's own limit: a shape comes when
  its coarser form would be more than 1.7 pixels wrong. Whole files, as today, need 118 Mbit/s for the
  board; 50 Mbit/s carries them at 17 m/s.
- Counted by single groups. The page fetches pieces of up to 64 KB, and a whole piece comes when any part of it
  is needed: standing among 25 different kinds that is about 1.6 times as much as with pieces of 4 KB.
- It is not a replay. The order of arrival, time lost between requests, plants' maps for later and the
  way back are missing. The share of texture tiles is a guess: all of the kind right below, fewer the
  higher one flies.

What one kind may cost at 50 Mbit/s if nobody is to wait: 17.6 MB at 40 m/s, 7.0 at 100, 2.3 at 300 and
0.35 at 2,000 m/s. An opening alone has 3.9 MB, so above 180 m/s even openings come too late.

## 3. The design

**The promise.** On the board, on the road, through 25 different kinds on 50 Mbit/s: no wall, and
nothing coarse near the eye. In flight speed decides the detail: what passes quickly may be coarser, but
never a hole and never a grey far shape.

### Three forms of a kind

| Form       | What is in it              | MB, mean (most) | Where          |
|------------|----------------------------|----------------:|----------------|
| Far shape  | 4 KB of shape, light, haze |           0.004 | 12 cells round |
| First part | light, looks, coarse shape |       0.3 (0.7) | 5 x 5 (1)      |
| The rest   | piece by piece             |  up to the file | 5 x 5          |

(1) And one cell ahead.

**The opening shrinks from 3.9 MB to 0.3.** What is in it today, packed, mean of ten, and where it goes:

| Part                               | Today | First part | Else it comes    |
|------------------------------------|------:|-----------:|------------------|
| Shape, steps 8 and coarser         |  0.24 |       0.24 |                  |
| Light, materials, shader text      |  0.05 |       0.05 |                  |
| Shape, step 7                      |  0.57 |            | by need          |
| Shape, step 6                      |  1.70 |            | by need          |
| Maps of plants (`FELD`)            |  0.63 |            | when plants show |
| Links of the coarsest groups       | 0.003 |      0.003 |                  |
| Links of steps 6 and 7             |  0.03 |            | with those steps |
| Links and costs of steps 0 to 5    |  0.31 |            | with those steps |
| Lists of fine groups, pages, packs |  0.30 |       0.01 | with those steps |
| Models, movements, solids' tables  |  0.14 |            | within 3 x 3     |

Nothing is shared between kinds: they are by different people. Two things follow for the cook. `.tables`
is cut by step and goes into the zone file, each part packed. A kind whose first part has more than
0.7 MB is refused, with the reason; the heaviest today is Sky Reach with 0.7.

### What opens when

1. **Far shape:** with its light, so it isn't grey. Only for the 640 nearest kinds, as many as have a
   seat; beyond them the 9 x 9 blocks of the world file stand.
2. **First part:** for all kinds in the 5 x 5 and one cell ahead, the soonest first. It goes before everything finer.
3. **The rest by deadline:** each piece has a moment at which its coarser form would be too wrong for the
   speed of the flight. The soonest goes first, the coarser of two first. Not whole files any more.
4. **When nothing is due any more,** the rest of the 5 x 5 comes at full speed as today, whole. So a line
   that is fast enough changes nothing for anybody.
5. **Shaders** are compiled in the background, one a frame. Until a kind's own are there, its shapes
   show the engine's own look with that kind's colours and light. Kinds that are passed in less than two
   seconds don't get their own at all.

### How wrong a shape may be

`limit` is the number of pixels, 1.7 today and always. It becomes the smallest one for which the line
brings everything by its deadline and has a fifth to spare. Within 150 m of somebody on foot or on
the board it stays 1.7, whatever the line does. When the flight slows down it goes back at once.

Mbit/s needed with a first part of 0.3 MB, mean kinds / the heaviest five times. Worked out:

| Way to travel        |   1.7 px |     3 px |     5 px |    8 px |
|----------------------|---------:|---------:|---------:|--------:|
| Board, 40 m/s (1)    |  37 / 81 |  29 / 61 |  24 / 50 | 22 / 45 |
| 100 m/s, 100 m up    | 83 / 190 | 56 / 132 |  37 / 92 | 26 / 65 |
| 100 m/s, 333 m up    | 60 / 153 |  32 / 78 |  20 / 48 | 12 / 29 |
| 300 m/s, 1,000 m up  | 75 / 141 |  43 / 77 |  24 / 42 | 15 / 24 |
| 2,000 m/s, 6,667 m   | 122 / 234 | 75 / 131 | 60 / 91 | 53 / 73 |

(1) The pixels count beyond 150 m; nearer it is always 1.7.

With 50 Mbit/s and a fifth to spare, so 40:

- **Board:** 3 px beyond 150 m, 29 Mbit/s with mean kinds. That is the aim of 30. With the heaviest kind
  in all five places it doesn't hold: 45 Mbit/s even at 8 px, inside the line but without room to spare.
- **100 m/s:** 3 px from 333 m up and 5 px at 100 m. With the heaviest five 6 px, and low down more
  than 16.
- **300 m/s:** 4 px. With the heaviest five 6 px.
- **2,000 m/s:** 50 Mbit/s isn't enough: 53 at 8 px, because five first parts a row already take 42. Up
  there the side columns keep their far shape a little longer. From about 65 Mbit/s on it holds.

For comparison: what lies straight below moves by 28 pixels a frame at 100 m/s and 100 m, and by 8.5
in the other three flights, at 60 frames a second. A shape that is 3 to 5 pixels wrong is wrong by less
than it moves.

*The price:* who stops after a flight at 5 px waits for the rest. For the whole 5 x 5 that is 80 MB, 13 s
at 50 Mbit/s; what is in view and near comes first.

### The start

PLAY waits until everything that is due in the next ten seconds is there, and not for whole files. On paper
that was at most 95 MB and 15 s at 50 Mbit/s with 25 different kinds. **The replay says 75 to 79 s**
(section 4), because pieces of 64 KB bring much that nobody asked for. "Fly early" is the shorter way: with
pieces of 16 KB the mean of ten starts is 30 MB instead of 38, and 5.9 s instead of 7.3 (replayed at 50
Mbit/s and 40 ms, zones only). Asking for nothing but what take-off needs saves half a second more at best, and
a quick turn then shows more coarse shapes. So that stays out.

### What closes again

| What                    | Rule                                     | At most |
|-------------------------|------------------------------------------|--------:|
| Facts and shader text   | with the seat; none outside 7 x 7        |   48 MB |
| Open fronts in loaders  | used longest ago, as today               | 64 / 96 |
| First loader's lists    | with the kind; the disk knows the rest   |  10 (1) |
| Walk texts              | per zone, only of the 3 x 3              |  0.4 MB |
| Card                    | seats, as today                          |   fixed |
| Disk                    | farthest kind first, fine before coarse  |    1 GB |

(1) A goal: today's size isn't measured.

- A kind opens at two cells, three ahead, and closes at more than three, so one who walks along a border never opens and
  closes the same kind again and again.
- Facts of 25 kinds are 40 MB (mean 1.58), and the first parts further out about 0.1 MB each.
- On disk the 5 x 5 by need is 148 MB with mean kinds. So Jake's later limit of 250 MB would do, where 25
  whole files are 1,030 MB.

### One list that doesn't grow at the start

The world file has 4.2 KB for each kind and the list of kinds 0.65. With 6,561 different kinds that is
32 MB, about 10 MB packed with zstd: the start would wait for zones nobody will ever see. So the world file
is cut into its 81 blocks of 9 x 9 cells. The start loads the shapes of the blocks and the lists of the
nearest four, about 1.6 MB unpacked; the others come when the flight comes near. Up to 1,000 kinds one
file will do, so this comes last.

### Order of work

1. Two things end a long flight today: the visit reaches its own download limit (section 4), and facts never
   close. Both cures are small.
2. `limit` and deadlines instead of whole files. Works with today's files.
3. Walk texts per zone.
4. The first part: tables cut by step, plants and models by need. A new file form, so with a recook.
5. Disk by distance, and PLAY by deadline.
6. World file in blocks.

## 4. What a replay says

30 minutes at 50 Mbit/s, without a card and without the engine: a plan by need, the page's own code for
openings and requests, and a simulated line. Kinds beyond the ten are the ten again, turned, so they have
the right sizes but aren't really different. "Near" is the share of time in which something within 150 m is
wrong by more than 1.7 / 5 / 20 pixels.

| Kinds, way        | Today: PLAY, near %       | Design: PLAY, near %     |
|-------------------|---------------------------|--------------------------|
| 10, board         | 68 s, 0 / 0 / 0           | 42 s, 0 / 0 / 0          |
| 32, board         | 137 s, 50 / 37 / 36       | 79 s, 0 / 0 / 0          |
| 100, board        | 141 s, 69 / 30 / 29       | 78 s, 0.4 / 0 / 0        |
| 1,000, board      | 163 s, 90 / 40 / 33       | 75 s, 6.7 / 0.2 / 0.1    |
| 100, 100 m/s low  | 99 / 98 / 97              | 75 / 60 / 41             |
| 100, 100 m/s high | 98 / 90 / 72              | 22 / 4.9 / 0.5           |
| 100, 300 m/s      | 3.7 / 1.5 / 0.8           | 1.0 / 0.6 / 0.6          |
| 100, 30 Mbit/s    | 231 s, 94 / 70 / 51       | 125 s, 13 / 6.9 / 4.0    |

- **The board holds with 100 kinds at 50 Mbit/s.** At 30 Mbit/s, in low flight and with 1,000 kinds the design
  doesn't keep its promise yet.
- **A break nobody knew:** a visit may download twice the size of all files, and then nothing more loads. With 32
  kinds that comes within 30 minutes, with 100 after about 21. The cure counts what came by way of flying apart
  from what came twice for nothing. It is written, and no page uses it yet.
- The design brings about 11 GB in 30 minutes at 100 kinds, 7.6 of them a second time.
- Still missing: memory over the whole flight, and any browser. What that takes stands in section 5.

A corner of four zones also has to fit the card's tables: at most about 176 blocks of plants' maps and 18
shaders for each zone fit whatever stands beside it. Nalati has 256 blocks, and fits because its neighbours
need less. The program `tables` will refuse a world that doesn't fit.

## 5. What the proof still needs

**No new zones have to be cooked for flat memory.** 100 files that share nothing are there since 22
December: twenty variants each of five made zones, 16 MB on the mean (`out/honest/kinds`, made by `vary`,
world `kinds-100`). There are 1,000 of them in all.

- **Ten zones prove nothing here, however different they are.** With ten kinds all of them stand in the 5 x 5
  nearly all the time, so nothing is ever closed. A proof needs more kinds than can be open at once: 49
  cells in the 7 x 7, and 96 open fronts on computers. So 100, and a flight that meets them all.
- **For memory only the files must differ, not their build.** Variants of one zone have the same tree of
  detail. That doesn't matter for what is held and let go, but it does for the order of loading.
- **They are in the old form.** Each needs `cook renew` and new tables first. How long that takes for 100
  isn't measured; time one of each source before the rest.
- **It comes after the cure.** Today's page never lets go of a kind's facts, so it must fail: about 1.6 MB
  more for each new kind of our size. Fly it before and after, or the proof shows nothing.
- **Our zones are heavier,** 41.5 MB on the mean. The variants show that memory stays flat, not how high. The
  height comes from our ten.

What cooking would add is loading with other patterns. Eight made zones of eight lands are cooked, and with
our ten that is 18 patterns. If that isn't enough, 24 more (seeds 9 to 32) will do, not 92. The eight took
98 s of processor time each (48 to 219), on a busy Mac 31 to 291 s by the clock with four threads. So 24 take
from half an hour to an hour and a half. `tools/zonegen/hundred.sh` in the branch `hundred-kinds` makes them
in stages and goes on where it was after a stop. It was tried with stand-in programs only.

**In the line after the recook, in this order:**

1. Renew the 100 variants and make their tables. Four threads, no card.
2. Replay 30 minutes over them, as they are and with the design. Four threads, no card.
3. The page over `kinds-100`, before and after the cure for the facts: memory once a second for 30 minutes.
   This needs the card, twice.
4. Only if step 2 differs much from section 4: the 24 cooks.
