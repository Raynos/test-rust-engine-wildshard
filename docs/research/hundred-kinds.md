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
