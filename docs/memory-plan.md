# The memory plan: from 5 GB to 1.5

> **Replaced on 29 December 2026 by [the 1 GB plan](memory-1gb-plan.md):** its marks and its order no longer hold. What was measured and tried here stays.

> Written by: Claude, 27 December 2026. Jake: "Lets turn that stuff into a mega plan to get the memory usage RAM & VRAM under
> control". Part of [Engine 2.6](engine-2.6.md), objective 5. The measurements behind it are in [memory.md](memory.md).

On a Mac, main memory and graphics memory are the same chips, so there is one sum: everything Chrome holds for our page, at
3456 x 2234. The heaviest place found is Pine Hollow's wood, and that is where the sum is taken.

## The marks

| MB, in the wood                 |   Now | Mark 1 |    Mark 2 | Mark 3 |
|---------------------------------|------:|-------:|----------:|-------:|
| Corners of triangles            | 2,000 |    650 |       300 |    100 |
| Our fixed buffers               | 1,325 |  1,230 |       950 |    450 |
| The page: programs and loaders  |   640 |    480 |       350 |    180 |
| The driver's blocks for shaders |   495 |    420 | 330, open |    330 |
| Chrome's own                    |   260 |    260 |       260 |    260 |
| Pictures we draw into           |   214 |    210 |       200 |    100 |
| Finished pictures for the screen |  150 |    150 |       110 |     80 |
| **All**                         | 5,084 |  3,400 |     2,500 |  1,500 |

- **"Now" is reckoned** from weighings of releases 45 to 48 and what 48 and 50 took away. The first job is one fresh weighing of
  release 50. The marks are budgets, not measurements.
- **The corners are what is left** when everything known is taken off. They follow the triangles in view, so at the start they
  are far fewer, and the whole is about 4 GB there.
- **Mark 1 and mark 2 change no picture,** except that mark 2 needs a third fewer pages of shapes. If tighter shapes don't bring
  that, Sky Reach and Cratefall lose detail far away, and Jake sees pairs first.
- **Mark 3 can't be had for nothing.** About 0.7 GB is Chrome's, the driver's least and the screen's, so 0.8 GB are left for all of
  ours. That means coarser far land and a smaller picture inside. Pairs first, then Jake decides.
- Engine 2.6 is done at **mark 2 on computers** and **under 700 MB on the iPhone 13**. Mark 3 follows after it.

## Seven pieces of work

Each cut is its own commit, weighed old against new in turns. It may cost the card 0.3 million clocks at most.

### 1. The corners

The chip keeps every corner of every triangle that is in view until the picture is done. A corner hands on 80 bytes today.

1. **Two numbers in place of a corner: tried, and out.** Pixels that read their three corners themselves cost three times as much
   (17 against 5.6 million clocks, 3 million triangles in a wood-like scene, M5 Max). The cheapest way of reading still costs 3.9
   million more. The allowed price is 0.3.
2. **Hand on less, without any reading.** 56 bytes took 186 MB where 80 took 270, and the frame got 13 % cheaper, partly because
   that trial left things out. So: the way to the eye comes from the pixel's place and depth, the rest is packed smaller, and what
   few materials need stands only in their shaders. Each step with pairs, above all at edges and far from the middle.
3. **Fewer triangles.** What stands hidden behind trees isn't drawn at all. That is the stronger lever, and it counts for 120 FPS too.

The 2,000 MB are measured: the release gates weighed the wood 14 times between releases 47 and 50, and the middle is 1,912 MB for 7.4
million triangles, the least 1,201 and the most 2,232. At the start it is about 850 MB for 2.8 million. Reckoned from that, 52 bytes
for trees and 48 for the painted look take 550 to 760 MB off the wood, and 940 to 1,230 stay. That is a hope and not a promise, because the
weight doesn't follow the bytes in a straight line, see below. Handing on less doesn't reach mark 1 (650) alone.

**Two causes looked for, and both are out.**

- **Our triangles do share their corners.** Counted over release 51's ten zones with the engine's own choice of what is drawn: 1.20 corners a
  triangle, at the start and in the wood. Own normals, colours and picture coordinates split about 15 %. A better order in the cook
  would save about 28 MB in the wood, which isn't worth cooking all zones again.
- **Pictures on their way at once hardly count.** On 26 December, release 45 with 144 bytes, the wood ended at 3,020 and 2,751 MB with
  one ahead, 2,999 with two, 3,123 with four.

**What is open: one picture needs about 525 to 580 MB in the wood by that count, and 1,912 are weighed.** At the start it is 220 to 245
against 845. Even if no corner were shared it would be 1,120 and 460. The likely cause, not proven: the driver's store grows in large
steps and is seldom given back.

- After a jump into the wood it grows within 0.6 to 7 s, in two or three steps of any size from 140 to 2,500 MB, seen in 13 pages. The triangles
  climb in the same time, and by the engine's own simulation they never overshoot.
- On 27 December nine pages went from the wood to Cratefall. Three gave back 1,000 to 2,050 MB, in one or two steps of 930 to
  1,220 MB. The other six kept it all.
- At rest in the wood one page gave back 302 MB for good, and another 718 MB, of which 715 came again within a second.

**Three more causes looked at by reading and calculating.** The other passes that draw shapes (hiding, trunks, shadows) need about 130 to 145 MB
in the wood, and passes share one store. The size of the triangle list doesn't set it, as the list is the same everywhere and
the weight isn't. What Chrome's own check of the draws hands on to the driver isn't looked up yet.

**The next run** asks whether the arrival makes the store so large: once by jumping into the wood as always, once by looking at the sky there until
all is loaded and then turning to the same view. If the second stays near 1,200 MB, the arrival is what has to change.

### 2. Our fixed buffers: 1,325 to 1,005

| Buffer                   | Now |  To | How                                 |
|--------------------------|----:|----:|-------------------------------------|
| Pages of shapes, 49,152  | 805 | 525 | tighter shapes, then a third fewer  |
| Pictures, 16,384 tiles   | 268 | 268 | 50 more since 52, see below         |
| Triangle list            | 164 | 146 | the wood needs the rest, see below  |
| Maps of grass and plants |  50 |  19 | only round the camera, as on phones |
| Parts, lists, tables     |  91 |  83 | the fullest place, plus a quarter   |

Two things grew for the city, on computers only, and each mark went up by as much (decided on 27 December): 50 of the 268 are for its
pictures, and three of the 91 for the parts of its models, about 86,000. The table for those of all kinds of zones is twice as large.

The plants' maps and the triangle list come first: together about 49 MB, and no picture should change.

**The triangle list can't go to 100 MB.** That the smaller one was never full is only true of the middle pool, which has fewer
pages and so asks for fewer triangles. Three rides through the heavy places on 26 December, at 3456 x 2234, drew up to 10.8 million
triangles in one picture. The list of today holds 13.5 million, the one of 100 MB would hold 8.3, and detail gives way at nine
tenths. Reckoned from that, it can go to 36.5 million numbers, which is 146 MB: in the code 34.8 x 1024 x 1024, where today it says 39. Today's fullest places decide the last word. For
every list one rule holds: no step of detail lower than today at any heavy place, measured with what the card really counts.

**The new sum is 1,005 MB and not 942,** so mark 2 lacks about 60 MB, and mark 1 about as much. They have to come from the pages or from the
loaders.

**The city's textures don't fit into the pool of today.** Nine Dragon needed about 12,700 tiles, read in the page on 26 December
from 410 m away, with that day's cook and that day's rule for skies. Of 13,312 tiles 85 % may be asked for, which is 11,315, and
textures get less sharp over 97 % of that. Reckoned from this, every texture there keeps its sharpness only to about 90 % of its
distance. Two pools hold 12,700 tiles in full:

| Pool of tiles | Of them asked for |  MB | More than now |
|---------------|------------------:|----:|--------------:|
| 15,488        |              85 % | 254 |            36 |
| 14,336        |              92 % | 235 |            17 |

The second is the goal, if textures come no later with a reserve of 8 % instead of 15. That is not measured yet. Before the city goes
online its tiles are counted again, with its whole new cook, on the computer and on the iPhone, whose pool allows 5,836
(2,918 before release 52: see `low.md`).

**Since 52 the pool has 16,384 tiles again, 50 MB more.** With 13,312 four of release 52's zones lost sharpness on a screen of 3456 x 2234:
standing still, Cratefall kept 0.27 of it at one of its starting places, Pine Hollow 0.48 and Signal Dunes 0.54, and Nalati 0.70 in flight at 100 m/s. With 16,384
Cratefall and Pine Hollow keep all of it (`phone --tiles-fit`, 28 December). Of these 13,926 may be asked for, and since 53, whose pool may be fuller, 15,073: room for the
city's 12,700 too, so neither pool of the table above is needed.

**Sharp again as soon as it fits.** Up to now textures got their sharpness back only when the tiles filled less than 80 %. Pine
Hollow's wood fills 87 %, so whoever came from the city would have seen it less sharp for as long as they stayed. The cure and its test
come with 53: a place after one with too many textures ends exactly as sharp as the same place alone.

**Pages hold detail back, triangles don't.** In the same rides the detail fell to 0.85 in Sky Reach and Cratefall, and each time the
pages were what was full. In the wood and over Brasscap it stayed at 1. So smaller pages are spent on detail in such places first, and
only what is left is saved.

**What `phone --tiles-fit` says about detail is too low.** It has no card that answers, so it reckons as if hills and trees hid nothing,
and then the triangle list looks full where it isn't. Its tiles and its pages needed are right. Comparing two builds by its detail
needs the card's share first.

**One goes up, by decision (27 December):** the pool for tables of numbers has 448 places on computers in place of 256, 7.3 MB in place
of 4.2. It isn't in the table above, since it is made only when a zone brings such a table. Brasscap's roads have about 240 tiles and
Pine Hollow's paths, trunks and halls about 187, so the two together didn't fit, and one of them got a coarser table without a
word. `tables check` counts them now. Phones keep 256.

**Every fixed size that shrinks pays in full, on the Mac as on the iPhone.** As soon as a buffer is bound once, all of it counts,
also the room that nobody has written into. Measured on 27 December in the graphics process of an empty Chrome, with one buffer of
419 MB and one run a case: 97 MB while it was never bound, 515 after one word was read, 521 with all of it written. One case is
not explained yet: 851 MB after only the first MB was written.

**Where it stands for 53.1 (28 December).** Between the table above and this one lies release 53: the city got 12,848 pages more, and
tables of numbers got 2,048 places. So the sum had gone up before anything was cut.

| Buffer                       |    53 |  53.1 | How                          |
|------------------------------|------:|------:|------------------------------|
| Pages, 62,000                | 1,016 |   746 | 270 come only near the city  |
| Pictures, 16,384 tiles       |   268 |   268 |                              |
| Triangle list                |   164 |   147 | 35 x 1024 x 1024 numbers     |
| Maps of grass and plants     |    55 |    22 | 340 blocks instead of 832    |
| Parts, lists, tables         |   112 |   112 |                              |
| Tables of numbers, at most   |    34 |    34 | only as many as zones bring  |
| **All**                      | 1,649 | 1,329 | with the city near: 1,599    |

`PoolSizes::buffers` is that table in the code, and `MARKS` beside it are the sums that no size may go over. The mark of computers is
1,599 with the city's pages and all tables of numbers, and that of the middle pool is 1,345: both went up on 28 December, the
large one by what 53 had decided, the middle one by 361 MB of pages for a city whose houses had no fronts. Those come only once such a zone is near, and until then it is 984.
**950 needs
fewer pages or fewer tiles:** those two alone are 1,073 MB. Beside the table stands the picture of the sun's shadow, 38 MB on computers, only while
one is in a zone that asks for it (reckoned, not weighed).

### 3. The page itself: 640 to 350

- **The four loaders hold about 300 MB** and never give any back, as such memory only grows. Once a visit is loaded, three of them
  can end, and their memory goes with them. They start again when somebody flies far.
- **The streamer's lists** fit the size of the device instead of the largest one. That is also the iPhone's first cut.
- **Then the 160 MB of JavaScript and Chrome's share,** which nobody has split yet.

### 4. The driver's blocks: 495 to 330

The driver sets blocks of 8.4 MB aside for the shaders. An empty page has 39, which is 328 MB, and we have up to 59. **So mark 2 is
an empty page: nothing of ours may add a block. It stays the mark, but it is open whether it can be reached.**

One large cost is found and gone: Brasscap's lamp colours as a `let` cost 17 blocks, as a `const` none ([memory.md](memory.md)). What is
left, from the runs of 26 and 27 December with that cure in:

| What                              | Blocks |  MB | Seen in runs       |
|-----------------------------------|-------:|----:|--------------------|
| An empty page                     |     39 | 328 | hue, stack         |
| Counting steps run, nothing drawn |     50 | 419 | blocks-3, 5, 7     |
| With the painted look             |     52 | 436 | the same           |
| With leaves, rock and all others  |     53 | 445 | the same           |
| Start and Brasscap's street       |     53 | 445 | wood-table-1, 2, 3 |
| Driftwood's camp, then the wood   |     59 | 495 | wood-table-1, 2, 3 |

- **The 11 before anything is drawn are the largest piece.** No counting step has a large array, the most that its threads share is 2.3
  KB. The pipelines for drawing are made at the same time, so the blocks may belong to the making and not to the steps.
- **The last 4 to 6 don't belong to the wood.** In three visits by way of Driftwood's camp they came at the camp and stayed. In nine visits
  of a later build that went straight to the wood it had 55, the same as the start, and 59 came at Cratefall afterwards. So they come with the
  shaders of other zones. Which one isn't known: drawn one by one, a triangle each, they added nothing in most runs.
- **So the 495 MB at the top hold a visit to other zones.** A wood without one has 445 to 461.

After release 52:

1. Each counting step alone, on a page that makes everything one after the other and on one that makes it all at once.
2. At Driftwood's camp the shaders come in one after the other with all their pixels, once forwards and once backwards.

Until then no shader is rewritten for this, and there is no release check for blocks. If none of it can go, mark 2 lacks 115 MB here, or 165
with the last 6, and they have to come from another row.

### 5. The iPhone 13: under 700 MB

Release 50, on the phone: 731 to 753 MB at rest, 857 at most in three minutes of flight. iOS ends the page at 1,536.

| Cut                              | At rest | At most    | State             |
|----------------------------------|--------:|-----------:|-------------------|
| Streamer's lists by device       |     -30 |        -30 | begins now        |
| One thing after the other at Play |      0 | -30 to -50 | reckoned          |
| Less room for open groups        |      -8 |         -8 | count first       |

Reckoned, that is about 705 at rest and 775 to 820 in flight, so it isn't enough yet. The phone weighs the first cut alone, to
show whether what is saved there really leaves its number. The largest unknown after that is 170 to 200 MB of files,
messages and JavaScript: it gets split by name. Coarser land comes only after that, and only with pairs.
Safari's graphics process also creeps from 112 to 183 MB over eleven loads, and the cause is still to be found.

### 6. Nothing grows

- **Over time:** 30 minutes of flight on a computer and 10 on the phone, a reading each second. The second half may be at most
  30 MB above the first. Today it still rises in the first 18 minutes, and an iPhone's page once grew without end (1 of 166 visits).
- **With more zones:** ten kinds or a hundred, the same memory. A small part still grows with each new kind today.
- **With what is new:** people, the city and the water live inside these budgets. People get 25 MB on a computer and a tenth on a phone.
  The city gets no buffers of its own without something else going.

### 7. The lock

- One table in the code names every buffer with its budget, and a test is red when the sum is above the mark that was reached.
- Every release is weighed beside the one online, at the start and in the wood, and is refused if it is heavier. That runs since 47.
- The error report says what a page weighed, so that real visits are counted and not only this Mac.
- A small line in the engine's own overlay shows the sum by kind, live.

## The order

| Step | What                                                | With       |
|------|-----------------------------------------------------|------------|
| 1    | Weigh release 50 in full, start and wood            | now        |
| 2    | iPhone: the streamer's lists by device              | 51         |
| 3    | Trial of the two numbers: too dear, out             | done       |
| 4    | Triangle list and plants' maps smaller              | 51 or 52   |
| 5    | Loaders that end when their work is done            | 52         |
| 6    | Thinner corners, and the hidden trees: mark 1       | 52 or 53   |
| 7    | The driver's blocks, and the table with its test    | after 52   |
| 8    | Tighter shapes, a third fewer pages: mark 2         | smaller zones |
| 9    | Pairs for mark 3, and Jake's word                   | after 2.6  |

A step rides with a release only when its proof is there. No release waits for it.

## What isn't known

- What the corners in the wood really weigh, and how far thinner corners and the hidden trees bring them. Mark 1 needs both, and mark 2 is
  in doubt until that is measured.
- Whether 39 blocks are the least the driver takes for a page as large as ours.
- What the city weighs from inside. It hasn't been weighed.
- What the Mac app weighs. It has no Chrome around it, so it should be lighter, but nobody has compared them.
