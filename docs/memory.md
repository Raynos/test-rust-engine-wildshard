# Five gigabytes, and the way down

Jake, 26 December 2026: "didnt we design the whole rust engine to use like 1GB of VRAM statically with buffers", and
"start the memory fix plan". The buffers are fixed, but there are 1.4 GB of them, and more than twice as much piles up
around them. No release was ever stopped for its weight. That ends with this plan.

## Where it stands

Release 45 in headless Chrome 159 on an M5 Max, 3456 x 2234, at the start, 21 s after everything was here, with the
picture's scale held (`ms=0`). One run, 26 December, with other work on the Mac (load 49). The graphics process is split
by the size of its regions in macOS's `footprint -v`: a buffer or a texture of ours is one region of just its size.

| What                                      |    MB | Known how              |
|-------------------------------------------|------:|------------------------|
| Our buffers and textures that stay: pools | 1,375 | code, and regions      |
| Our targets, shadows, the hero's pictures |   214 | regions less pools     |
| Corners of triangles, kept by the chip    | 1,196 | regions of 0.5 MB      |
| The driver's blocks of 8 MB               |   604 | regions; use: a guess  |
| Finished pictures for the screen          |   137 | regions, by name       |
| Chrome's own in the graphics process      |   174 | regions, by name       |
| The page: Rust of the drawing thread      |   124 | asked from the page    |
| The page: Rust of the four loaders        |   299 | asked, in another run  |
| The page: JavaScript, Chrome's own        |   159 | what is left over      |
| Chrome's other processes                  |    86 | measured               |
| **All**                                   | 4,368 |                        |

Since 52 the pool of textures on computers has 16,384 tiles and not 13,312, which is 50 MB more in the first line, by the code: 16 KB
and a little more for each tile. Why stands in [the plan of 27 December](memory-plan.md).

- **The page weighs 0.6 GB, not 1.3.** 580 to 670 MB in every run at rest, 851 at most while loading. Where 1.2 to 1.4
  came from is not found. A long flight through many zones has not been weighed yet.
- **The 996 MB without a name** were the driver's blocks, our targets and Chrome's own. One region of 47 MB has no name.
- **The driver's blocks** are most likely room for the shaders' own variables: on an empty page the process grew from
  213 to 1,442 MB as one small shader's own array grew from 16 to 4,096 words.
- **All of it hangs on the place, and on what was seen before.** What the corners took is seldom given back: the same
  view of the start had 1,196 MB of them, and 2,524 after shapes were hidden and shown again.

The guess about the corners holds, but the clean proof is still to come. The same views with `Varying` cut down to the
place, two flat numbers and so many rows of four numbers; graphics process in MB, thousands of clusters seen in
brackets:

| Place          | Today       | None        | Nine        |
|----------------|------------:|------------:|------------:|
| Start          | 3,749 (120) | 2,526 (117) | 4,142 (120) |
| Brasscap, far  | 3,269 (12)  | 2,551 (8)   | 3,460 (12)  |
| Camp           | 2,925 (21)  | 2,588 (18)  | 3,558 (18)  |
| Wood           | 4,982 (160) | 2,793 (159) | 7,462 (158) |
| Sky reach, far | 4,126 (170) | 2,793 (167) | 7,431 (169) |
| Cratefall, far | 4,041 (17)  | 2,787 (17)  | 7,451 (17)  |

One round, one place after the other in the same page, so a place also shows what the heavier ones before it left
behind. The page chose the picture's scale by itself (0.7 to 1). At the start the 0.5 MB regions alone went from 1,207
to 190, in the wood from 2,545 to 422, with 1 % fewer clusters, while our own buffers stayed the same. Still to do: two
more rounds with the scale held. The wood is the heaviest place found: 5.7 GB in all, 6.0 with the scale held at 1.

### What a corner costs

Measured on an empty page: 3 million triangles in one draw, 3456 x 2234 with four samples, a fresh Chrome for each case,
26 December. MB of the 0.5 MB regions:

| The triangles, 144 bytes a corner        |    MB |
|------------------------------------------|------:|
| None at all                              |    15 |
| All in view, facing us                   |   762 |
| Every second one faces away              |   419 |
| All face away                            |    15 |
| All outside the view                     |    15 |
| All without area                         |    15 |
| In view, a scissor of one pixel          |   749 |
| In two passes                            |   767 |
| In two, the second waits for the first   |   770 |
| In three, each waits for the one before  |   526 |

So it follows the triangles that are left after the card has thrown out those that face away, lie outside or have no
area, and not those that are sent. Dropping them in `fill.wgsl` would save nothing here, only room in the triangle list.
Smaller passes don't cap it. Triangles that stand hidden behind something else were not tried.

What each kind of number takes, the same 3 million in view. Here all numbers differ; above half of them were constants,
which the compiler leaves out:

| Handed on besides the place           | Bytes |    MB |
|---------------------------------------|------:|------:|
| Nothing                               |    16 |    95 |
| 2 flat whole numbers                  |    24 |   140 |
| 8 flat whole numbers                  |    48 |   248 |
| 16 floats                             |    80 |   890 |
| 16 half floats                        |    48 |   425 |
| 32 floats                             |   144 | 1,675 |
| 32 floats, 8 of them read             |   144 |   489 |
| `Varying` as release 45 has it        |   144 | 1,468 |
| `Packed`: 6 floats, 16 halves, 2 flat |    80 |   761 |
| `Packed` where nobody reads `extra`   |    72 |   684 |

What no pixel reads takes no room already, and `centroid` costs nothing (1,864 MB with it, 1,866 without).

### What the thin corners brought

Graphics process in MB, 3456 x 2234, the picture's scale held, three pairs of pages in turns, on 26 December with other
work on the card. Each page took the places in this order, so the last two also hold what the wood left behind. "Less"
is the middle of the three differences, then the smallest and the largest:

| Place          | Before         | Thin           | Less |        Range |
|----------------|----------------|----------------|-----:|-------------:|
| Start          | 3702 3704 3756 | 3346 3530 3368 |  356 |   174 to 388 |
| Brasscap, far  | 3703 3700 3128 | 3304 3558 3326 |  142 |  -198 to 399 |
| Camp           | 3657 3652 3595 | 3352 3590 3384 |  211 |    62 to 305 |
| Wood           | 5649 6066 5523 | 4551 4620 4648 | 1098 |  875 to 1446 |
| Sky Reach, far | 5792 6198 5667 | 4559 4615 4653 | 1233 | 1014 to 1583 |
| Cratefall, far | 5707 6115 5588 | 4560 4620 4655 | 1147 |  933 to 1495 |

The card is no slower: in the wood, the Village and Brasscap the main step took 0.26, 0.08 and 0.09 M clocks less, the
middle of three turns each. In pictures of all ten zones about 0.01 % of the dots differ at most, except on Mossgate's
wood: its fine grain hangs on the last digits of the normal, which is a half float now, so there 0.7 to 1 % differ.

### What the tables as `const` brought

The driver sets blocks of 8.4 MB aside for the largest array that a shader keeps for itself, times all the pixels it can
work on at once. An empty page has 39 of them. Brasscap's 56 lamp colours in a `let` alone cost 17 more, about 142 MB; as
a `const` they cost nothing. Blocks in the graphics process, 3456 x 2234, on 26 and 27 December, three runs of each page:

| Place           | Tables as `let` | As `const`  |   Less |
|-----------------|----------------:|------------:|-------:|
| Start           |     70 = 587 MB | 53 = 445 MB | 142 MB |
| Brasscap street |     70 = 587 MB | 53 = 445 MB | 142 MB |
| Camp            |     70 = 587 MB | 59 = 495 MB |  92 MB |
| Wood            |     70 = 587 MB | 59 = 495 MB |  92 MB |

All three runs gave the same numbers. The picture costs the card 1.0 to 1.2 M clocks less along Brasscap's street, and the
same in the wood. In 21 views of all ten zones two pages differ by no more than one page from itself.

Whoever compares two builds: `world.kinds` has to be made by the code of each. A page leaves another one aside without a
word and opens some zones later. The first numbers for these tables were wrong for that.

### A slot of a material that is worked out while drawing

`m.tex[slot]` is such a table too, though nobody wrote one. Where the slot isn't fixed in the text, Apple's compiler keeps the
material's row in every pixel's own memory. Driftwood's land and stone choose their picture so. Bytes of stack a pixel, read
from the compiled programs (`tools/shaders/stack.ts` on the branch card-blocks), the texts of one visit to Driftwood:

| Painter                              | `m.tex[slot]` | `ws_slot` |
|--------------------------------------|--------------:|----------:|
| land, road_tar                       |         1,072 |       112 |
| cliff, built_deep, spray, road_cliff |        1,024 |        48 |

`ws_slot` in `shade.wgsl` chooses with fifteen comparisons instead, and with a fixed slot nothing of them is left. A table of
256 numbers as a `const`, which Driftwood's land has as well, costs nothing. The pipelines of that visit let in one after
the other, one run of each text on 28 December: 82 blocks at the end before, 67 with `ws_slot`, so 126 MB less. The land
brings 1 block and not 16. The stone still brings 4, though its stack is gone: those have another cause, not found yet.

### Middle against large buffers in motion

`pools=middle` has 32,000 shape pages instead of 49,152, 12,288 tiles instead of 16,384 and 24 instead of 39 Mi
of the triangle list: 411 MB less. One flight through the four heaviest places, at each a rest, a full turn in 5 s and
a rest, 200 m/s between them, 3456 x 2234, the picture's scale and the frames ahead held. Three pairs in turns on 26
December, other work on the machine. The middle of three; detail 1 is as fine as asked for:

| Where             | Land, large / middle | Copies      | Late pages    |
|-------------------|---------------------:|------------:|--------------:|
| Sky Reach, rest   |          1.00 / 0.65 | 1.00 / 0.85 |         0 / 0 |
| Sky Reach, turn   |          0.88 / 0.65 | 1.00 / 0.85 |     1602 / 14 |
| To Cratefall      |          0.86 / 0.59 | 0.98 / 0.61 |   2429 / 2806 |
| Cratefall, rest   |          0.85 / 0.63 | 0.98 / 0.71 |    2577 / 762 |
| Cratefall, turn   |          0.86 / 0.77 | 0.99 / 0.85 |       118 / 4 |
| To the wood       |          1.00 / 0.91 | 1.00 / 1.00 |     188 / 250 |
| Wood, rest        |          1.00 / 1.00 | 1.00 / 1.00 |    1027 / 375 |
| Wood, turn        |          1.00 / 1.00 | 1.00 / 1.00 |         5 / 0 |
| To Brasscap       |          1.00 / 1.00 | 1.00 / 1.00 |   1958 / 2894 |
| Brasscap, rest    |          1.00 / 1.00 | 1.00 / 1.00 |   3581 / 2155 |
| Brasscap, turn    |          1.00 / 1.00 | 1.00 / 1.00 |    1664 / 289 |

Nothing was left out in any of them. Wherever detail falls, the shape pages are what is full. Large
has more late pages because it asks for finer ones. So a smaller buffer costs nothing in the wood and in Brasscap, and
a third of the land's detail in Sky Reach and Cratefall: there the shapes must take fewer pages first.

Tiles are another matter. The wood needs 9,850 of them now, by `full.tiles` times the 13,926 that may be asked for, and
Nine Dragon about 12,700. 8,192 tiles would allow 6,963. When they run short only the textures get less sharp, so that is
a choice for step 5: 134 MB against textures that stay sharp to about 80 % of the distance.

### What a buffer counts on a Mac

The graphics process of an empty headless Chrome with one buffer of 419 MB, 27 December, one run a case, load about 400
from other work:

| What was done with the buffer                  |  MB |
|------------------------------------------------|----:|
| No buffer at all                               |  99 |
| Made, never used                               |  97 |
| 1 MB written, never bound                      | 100 |
| Bound to a step that reads one word            | 515 |
| 100 MB written by a step                       | 523 |
| 100 MB written, bound, one word read           | 535 |
| All of it written                              | 521 |
| Bound as a list of triangles, one drawn        | 539 |
| 1 MB written, bound, one word read             | 851 |

So a buffer that is bound counts in full, whatever was written. The last row is not explained yet.

### What the leaner loaders brought

What a zone takes of a loader's memory in MB, as `tables` measures it: it does what the page does, step by step. A
loader's memory never shrinks, so the most while a zone opens stays for the visit. Measured on 27 December:

| Zone                      | Opens, before | Now  | Keeps, before | Now  |
|---------------------------|--------------:|-----:|--------------:|-----:|
| Brasscap                  |          20.2 |  8.2 |           5.0 |  2.5 |
| Cratefall                 |          23.4 | 14.4 |           6.5 |  3.7 |
| Driftwood                 |          16.9 |  7.3 |           4.0 |  2.1 |
| Glowfen                   |           1.9 |  1.0 |           0.4 |  0.2 |
| Mossgate                  |          27.8 | 15.5 |           6.0 |  3.8 |
| Nalati                    |          20.8 | 11.8 |           4.5 |  3.1 |
| Pine Hollow               |          18.0 |  7.9 |           3.9 |  2.0 |
| Signal Dunes              |          15.4 |  5.8 |           3.7 |  1.6 |
| Sky Reach                 |          24.4 |  9.5 |           5.6 |  2.6 |
| Village                   |          23.5 | 15.1 |           4.5 |  3.4 |
| All ten in one loader     |          65.9 | 36.6 |          44.0 | 24.9 |
| Nine Dragon as a whole    |          54.2 | 27.4 |          16.0 |  8.3 |

`tables` refuses a zone that takes more than 32 MB to open or keeps more than 10. Only the whole city may take 64 and keep 16. What brought it: the front is written
straight to its place, the tables of an open zone go and leave 20 bytes a page, and what is said of a finer group stands
once. Every answer to every question is the same, for all of these zones. Not in the numbers: a zone that opened without
its plants opens once more while the first is still there.

The same in headless Chrome, before and after in turns, two runs each, 27 December, MB: the loaders' WebAssembly at the end,
and the whole page process:

| What                          |    Before |       Now |
|-------------------------------|----------:|----------:|
| One loader, its WebAssembly   | 107 / 103 |   74 / 73 |
| Four loaders, together        | 265 / 268 | 217 / 210 |
| Page at the start, four       | 546 / 575 | 528 / 489 |
| Page in the wood, four        | 598 / 616 | 562 / 554 |

## Where it has to go, and the steps

That was [the memory plan](memory-plan.md) of 27 December; since the 29th [the 1 GB plan](memory-1gb-plan.md) holds. This file keeps what was measured. Of the first five steps of
26 December, the split, the alarm and the thin corners are done; the page and the buffers are pieces 2 and 3 of the new plan.
