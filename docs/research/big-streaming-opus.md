# Streaming with fixed memory: one design (question A)

22 December 2026. **[m]** measured today, **[r]** reckoned from measurements, **[b]** believed.
"px wrong" is how far a shape may be from the real one on a canvas of 3456 x 2234. Full detail is
1.7 px. MB/s is megabytes a second; 50 Mbit/s is 6.25 MB/s.

## 1. The answer in ten lines

1. **The world is one tree of blocks, each named by its content.** The page holds the path to where
   you are. Zone, table, shader, sky, solid shape and mover are all blocks. There is no list of zones.
2. **Three loops.** A *ladder* by distance, coarse and in all directions, always there. The *finest*
   detail only for what the card says it sees. The *line* fills the disk, seconds ahead.
3. **Disk takes the place of memory.** Chrome reads 590 MB/s of scattered 16 KB pieces from a cold
   disk with four workers, 7 to 8 GB/s when the system has them cached [m]. No file bytes stay in RAM.
4. **Shapes on the card: 160 MB instead of 805**, with today's bytes. A view from 2 to 30 m sees 14 to
   24 MB of clusters, where today's rule wants 4,860 MB in all directions [m].
5. **Whole page: 6.0 GB becomes about 0.7 GB [r]**, plus whatever remains of the 1.5 GB in the graphics
   process that nobody can explain yet. 60 MB isn't possible: three canvas pictures alone are 93 MB.
6. **The same for 10, 6,561 or a million zones.** 6,561 zones with today's tables kept would need
   11.3 GB for the tables alone [r from m]. A million zones add two levels of the tree: under 1 MB.
7. **Loading by group: 57.1 MB/s becomes 21.2, the worst second 130 becomes 28** [m].
8. **A sudden turn never shows a hole.** Frame 1 is at most 27 px wrong, frame 5 is 7 to 14 px, frame
   20 is full detail near the ground [r from m]. The card's answer comes one frame later [m].
9. **50 Mbit/s doesn't carry a first flight at 500 m/s at full detail.** Low down it carries about
   30 px, at 1,667 m about 5 px. 500 Mbit/s carries full detail [r from m]. On disk: always full.
10. **Not solved here:** today's coarse steps are too heavy. A low ladder at 500 m/s takes 206 Mbit/s [m].
    The cook has to get them 4 times smaller, or the ladder begins coarser on slow lines.

## 2. The design

### 2.1 Zoomed out

A picture has 7.7 million pixels. What it can show is bounded by the pixels, not by the world. So
memory must be bounded by the *picture*, disk by the *journey* and the server by the *world*:

| Level | Holds | Bounded by | Ahead |
| --- | --- | --- | --- |
| Card | ladder, and what is seen | the picture | 0.25 s |
| Memory | what is on its way | the line and the disk | 0.1 s |
| Disk (OPFS) | where you were and are going | 4 GB, a setting | 2 to 10 s |
| Server or CDN | everything, packed small | the world | none |

Today the brain wants the finest detail in *all* directions, and a second ahead, on the card. The
streamer's own count says a picture shows 18 to 44% of the pool. The rest goes three ways:

| Share of today's pool | Where it goes in this design |
| --- | --- |
| Turning round | ladder on the card (56 MB); the fine part on disk |
| A second ahead | on disk; on the card only 0.25 s, and only what will be seen |
| Covered | not loaded |
| Seen, but hidden | not loaded: only 15 to 18% of the pages in view win a pixel [m] |
| Rest of a seen page | not loaded: a seen page holds 7.5 clusters, 2 are seen [m] |

### 2.2 The three loops

**The ladder: by distance, all directions, never asks what is seen.** It is the rule of today
("wanted within error x 1,000 m") at 27 px instead of 1.7 px. Each doubling of distance has twice the
error, so each ring costs about the same. It has the highest priority on every level, coarse before
fine, and a parent stays until all its children are in.

**The finest: by what is seen.** The card has a hidden-surface pass already (`cover.rs`). It writes one
bit for each group that passes, and one for each group it would like finer. The bits come back a frame
later and order the reads from disk. The test runs for three eyes: now, and 0.1 and 0.25 s ahead on the
path and the turn. If the pool is full, one number `q` coarsens everything evenly, as it does today.

**The line: by path, into the disk.** Order: ladder, then finest groups by distance and direction. It
looks 2 s ahead (500 Mbit/s) to 10 s (4 Mbit/s). It costs disk, not memory.

What arrives is unpacked once, in a worker, and stored on disk as the card wants it (Nanite too has one
form for disk and one for memory). WebAssembly unpacks 330 MB/s a core [m], the disk gives 590 MB/s
cold and thousands warm: whoever unpacks at every read is limited by the processor.

### 2.3 The ladder against "16 KB, 64 KB, 256 KB, 1 MB a zone"

The tree gives this ladder; it is the same rule. My sums with today's files, a whole zone with all that
is more than E metres wrong (mean of ten zones) [m]:

| E | On the line | On the card | village | Cratefall |
| ---: | ---: | ---: | ---: | ---: |
| 16 m | 116 KB | 199 KB | 37 KB | 188 KB |
| 8 m | 300 KB | 534 KB | 225 KB | 199 KB |
| 5.7 m | 984 KB | 1.7 MB | 225 KB | 753 KB |
| 4 m | 1.4 MB | 2.5 MB | 606 KB | 777 KB |
| 2 m | 3.8 MB | 6.7 MB | 941 KB | 2.3 MB |
| 1 m | 8.5 MB | 15.1 MB | 2.5 MB | 6.5 MB |

**The 256 KB step is 5.7 m wrong in the village and 8 m in Cratefall** (line bytes; 359 and 356 KB on
the card). One metre at 1 km is 1.9 pixels. So:

- **From 1 km on it is right:** 10 to 14 px at 1 km. Take it as the outer ladder.
- **It doesn't help a turn near the ground.** Standing in the village, half the pixels are nearer than
  10 m, where 5.7 m may be up to 950 px. From 30 m up it is 96 px, from 100 m 33 px. Cratefall: 995
  (at 5.7 m), 145 and 35 px [r: depth of each pixel x the error allowed].
- So the ladder must go on *inside* the zone, by groups, down to the feet. A whole-zone step can't:
  5 x 5 zones at 5.7 m are 98 to 111 MB on the card [m], and still 100 px wrong nearby.

The ladder by groups, all round, no hidden-surface test, today's bytes [m]:

| px wrong | From 2 m: card | beyond 1 km | line | From 400 m: card | 1,667 m |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 27 | 56 MB | 2 MB | 33 MB | 37 MB | 3 MB |
| 14 | 102 MB | 16 MB | 59 MB | 76 MB | 20 MB |
| 6.8 | 289 MB | 125 MB | 166 MB | 249 MB | 116 MB |
| 1.7 | 3,370 MB | 2,888 MB | 1,912 MB | 3,283 MB | 2,761 MB |

I take 27 px now, and 14 px once question B has made shapes 3 times smaller (34 MB then). The line it
needs at 500 m/s, first flight, all directions, whole pages [m]:

| Height | 27 px | 14 px |
| ---: | ---: | ---: |
| 60 m | 25.7 MB/s (206 Mbit/s) | 36.5 MB/s |
| 400 m | 8.4 MB/s (67 Mbit/s) | 13.4 MB/s |
| 1,667 m | 0.4 MB/s (3 Mbit/s) | 1.5 MB/s |

The proposal's 50 Mbit/s holds only if the cook gets steps to that size. Driftwood takes 1.1 MB for
8 m, Sky Reach 0.5 MB. **A cap in the cook for each step (64 KB at 16 m, 256 KB at 8 m, 1 MB at 2 m)
is worth more here than anything in the streamer.** Until then speed picks the lowest step.

### 2.4 A sudden turn, a wall, and the card's answer

**What the answer costs [m].** An empty frame with a copy of 256 KB back to the page: 2 ms after sending
it, 5.7 ms after a heavy frame; so it is there for the *next* frame. When each frame also loads 8 MB
from a cold disk it takes 2 frames, 4 at worst. This was headless Chrome at 60 frames a second. At 120 I
reckon 1 to 2 frames, 4 under load. `webgpu-virtual-mesh` reports 29 to 66 ms from request to picture;
mine is 1 to 2 frames answer, 1 to 4 frames reading, 1 frame copying: 25 to 60 ms [r].

**The brain doesn't wait for it.** In frame 0 it knows the new direction and asks by box, coarse first.
The answer only puts the right ones first and strikes out the hidden ones.

MB of groups a turn of 180 degrees brings, coarse first, that weren't seen before [m]:

| Height (three places) | to 27 px | to 14 px | to 6.8 px | to 3.4 px | to 1.7 px |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 m | 3-8 | 5-13 | 7-23 | 11-34 | 13-46 |
| 30 m | 4-8 | 7-18 | 11-43 | 17-78 | 22-125 |
| 100 m | 5-8 | 8-19 | 14-55 | 28-116 | 52-220 |
| 400 m (one) | 4 | 13 | 46 | 138 | 439 |

The first column is already there: that's the ladder. With 4 MB a frame to the card at 120 frames a
second (480 MB/s; the disk gives 590) [r]:

| After | 2 m | 30 m | 100 m |
| --- | --- | --- | --- |
| 1 frame | 27 px, no hole | the same | the same |
| 5 frames, 16 MB | 3.4 to 6.8 px | 6.8 to 14 px | 6.8 to 14 px |
| 20 frames, 76 MB | full | full; worst place 3.4 | 1.7 to 3.4; worst 6.8 |

That is 200 to 1,000 groups in 5 frames, up to 4,600 pieces of 16 KB in 20. New detail eases in over
0.2 s as it does today, so it sharpens but doesn't pop. 27 px is 1.2% of the picture's height: I believe
nobody sees that for 40 ms within a fast turn, and the test in section 5 has to show it.

**Out from behind a wall [m].** Share of the pixels whose group had not been seen yet (mean of four
places, worst in brackets), if only what is seen is loaded, and if also what is seen 0.25 s ahead is:

| Height, speed | 5 frames | 20 frames | 5, with 0.25 s ahead | 20, ahead |
| --- | ---: | ---: | ---: | ---: |
| 2 m, 10 m/s | 0.0% (0.0) | 0.2% (0.7) | 0.0% | 0.0% |
| 2 m, 100 m/s | 1.4% (2.2) | 4.2% (7.3) | 0.1% (0.3) | 0.1% (0.2) |
| 30 m, 100 m/s | 1.3% (3.7) | 4.8% (14.7) | 0.0% (0.0) | 0.0% (0.1) |
| 60 m, 500 m/s | 3.4% (8.0) | 40.8% (100) | 2.7% (7.4) | 9.0% (16.6) |
| 400 m, 500 m/s | 1.0% (1.3) | 6.1% (9.4) | 0.1% (0.2) | 0.2% (0.4) |

One frame brings 0.1 to 5 MB, so the loop keeps up, and those pixels show the ladder meanwhile. At 60 m
and 500 m/s one flies through houses; a second eye at 0.1 s is for that.

### 2.5 A table from the cook: "from this block these groups can be visible"

**For the inner loop: no.** I took blocks of 16 and 32 m in two zones and listed what can be seen from the
middle and the corners, all round [m]:

- 17 to 47% of a zone's groups are in a block's list. Packed ideally that's 640 to 1,040 bytes. Blocks of
  32 m in four heights are 1,296 a zone: 0.8 to 1.3 MB, 1 to 2% of the file [r].
- **38 to 56% of the groups seen belong to other zones.** The cook doesn't know what will stand next door,
  so half the table would belong to the world, and one new zone would mean cooking all round it again.
- A list for a block is 1.5 to 1.7 times what one place sees. The card's answer is exact, knows movers,
  crosses borders, and is a frame late. The ladder covers that frame.
- Rooms and caves are the exception: they have openings in the format already. Use those: what lies behind
  no opening isn't asked for.

### 2.6 The index

A **node** is one square of the world: 1 zone, 3 x 3, 9 x 9 and so on. It has a far shape and nine
**links**. A link is all one must know of something not loaded:

| Link, 40 bytes | Bytes |
| --- | ---: |
| Name: hash of the content, also the check on arrival | 16 |
| File (number in the node's list), place and length in it | 10 |
| Lowest and highest point | 4 |
| Error in metres; bytes of the next step | 6 |
| Flags: has rooms, movers, own shaders, own sky | 4 |

A zone's own node has links to its *parts*: tree of groups, tables, solid shapes in tiles, movers, sky and
colours, shader text, plants, name. Each has a reach, a cost and a **stand-in**, so nothing ever has to wait.

| For 6,561 zones | Raw | Packed |
| --- | ---: | ---: |
| Far shapes of zones, 4 KB each | 26.9 MB | 17.0 MB [r from m] |
| Shapes of 3 x 3 and 9 x 9 | 6.6 MB | 2.7 MB |
| Links | 0.3 MB | 0.2 MB |
| **The page holds** (49 nodes a level at most) | 2.0 MB | 0.6 MB |

- One zone changed: its file, and the 4 nodes above it, are new. All other names stay, and so do caches.
- Never one level per round trip: links lie in **bricks** of three levels (91 nodes, about 30 KB). The
  first request brings one, and the next is asked for by distance, 10 s ahead. A million zones are 7 levels
  or 3 bricks; the page then holds 2.8 MB.
- The same inside a zone: its whole tree of groups comes at once (157 KB packed, 6,200 groups on average
  [m]), before it is within 2 km. The brain can then ask for the final step and the coarse one together.
  200 KB in memory for each, for the nearest 49 zones at most: 10 MB, least recently used goes first.

### 2.7 The levels, and what the browser allows

| Level | Use | What I found |
| --- | --- | --- |
| CDN | one file a zone, read in ranges | files up to 512 MB cacheable |
| HTTP cache | only code and bricks | pieces: `no-store`, or it's saved twice |
| Cache API | no | 0.3 to 0.8 ms a piece [m]; 53 MB/s at 16 KB |
| IndexedDB | no | 0.07 to 0.7 ms a piece [m] |
| Blobs | no | size not under our control |
| **OPFS** | the store | 0.09 ms cold, 0.002 warm [m] |
| WebAssembly memory | small rings only | never shrinks |
| Shared memory | disk ring, if the page is isolated | same speed as plain [m] |
| Upload | `writeBuffer`, 4 MB a frame | 8 MB of cold pieces: 22 ms [m] |

Speeds of OPFS in a worker, synchronous access, Chrome 159, a busy Mac [m]:

| Piece | Cold, 1 worker | Cold, 4 workers | Warm |
| ---: | ---: | ---: | ---: |
| 4 KB | 41 MB/s | 136 MB/s | 2.9 GB/s |
| 16 KB | 155 | 589 | 7 to 8 |
| 64 KB | 480 | 1,745 | 13 |
| 256 KB | 1,429 | 5,520 | 17 to 18 |

One worker that reads 16 KB pieces and hands them to the card gets 24 MB there in 155 ms [m]. So there have
to be four, and pieces should be groups (16 KB on average), next to each other on disk if they are in space.

**The store:** 64 files of 64 MB. New things go to the end; the file unused for longest is emptied whole,
and what is still in use in it moves first. An index of 16 bytes an entry, 150,000 entries, 2.4 MB, written
every few seconds. The hash is checked once, on arrival.

**How much:** Chrome lets an origin have [60% of the disk][mdn]; `estimate()` now always says 10 GiB more
than used, so it can't be trusted for planning [m]. [Safari][webkit]: 60%, and it may throw it out when space is short,
or [after seven days without a visit][itp]. So the store is a cache and never the only copy.

**When it's refused** (private window, no space): RAM ring of 64 MB, HTTP cache for the rest, ladder at 27 px,
finest only for what is seen now. The page works, and says so. **When full:** it empties a file.

**iPhone:** Safari has the synchronous handles, but only one per file at a time: one disk worker. I found
no speed for it and couldn't measure one. The page dies at about 2 GB, and a graphics process has been killed
at 300 MB (`platform.md`). At a quarter of the pixels: shapes 48 MB, tiles 16, screen 40, all else
halved: about 130 MB on the card [r].

### 2.8 Everything else that a zone has

| Thing | A zone | Fixed budget | Goes first | Stand-in |
| --- | ---: | ---: | --- | --- |
| Tables of a zone | 1.7 MB | 24 zones, 16 MB | furthest | far shape |
| Texture tiles | 10 MB | 4,096, 64 MB | unseen longest | colour in points |
| Own shaders | 8 groups | 48 groups, 22 MB | least used | shared shader |
| Sky and colours | 118 KB | 8, 1 MB | furthest | blend of nearest |
| Solid shapes | 3.5 MB | tiles, 16 MB | furthest | coarse ground |
| Movers | 84 KB | 8 MB | furthest | still, then gone |
| Plants (rules) | 0.6 MB | 16 MB | furthest | ground's colour |
| Lamps | 6 KB | 4,096 lamps | dimmest | glow in colours |
| Names | 32 B | with the node | with it | none needed |

**Shaders** (given: every zone is right with shared shaders that are always built). A zone's own ones are only
built if one stays: below about 150 m/s, and 3 s in the zone. Compiling takes 1/11 to 1/16 s each, and a zone
is crossed in 1.1 s; from 1,000 m up a flight at 500 m/s would ask for 32 a second [r]. The cook therefore
bakes the author's look into the points and coarse tiles, and the ladder uses only shared shaders.

**Textures.** Today's rule asks for 82,000 tiles all round and 28,000 in view. Groups that win a pixel need 1,150 to
4,400 from 2 to 100 m [m] (19 to 72 MB) and 11,000 to 12,700 from 400 m up. A picture can't show more than
about 535 tiles' worth of texels a layer [r]. So the card says which sharpness it *sampled*, not the group.

**Near pages** (finer data within 240 m) are 41% of all pages. For seen groups they are 8 to 21 MB [m].

### 2.9 Byte layout on the card

Slots of 16 KB go. A group takes one run of whole KB out of the 160 MB; a group is 16 KB on average, so half a KB
is lost. A free list by size finds room in constant time; if none fits, the unseen neighbours of the smallest gap
go. A cluster row (64 bytes) holds the place of its points. The list of triangles is 4 bytes each: 17 bits
cluster, 7 bits triangle; 8 million are 32 MB instead of 164.

On the line the unit is the group: one packed piece, about 15 KB, with its links and texture list inside. Groups lie in
order of a space-filling curve within a step, so that neighbours can be fetched in one request.

### 2.10 Arrival

A thing that is E metres wrong is wanted at 1,000 x E metres. It is asked for at `reach + speed x lead`, and lead is
round trip + queue + its bytes over the line. What must arrive for a first flight at 500 m/s if the line
brings only what will be *seen* [m], shapes only:

| px wrong | 60 m | 400 m | 1,667 m | 5 m at 100 m/s |
| ---: | ---: | ---: | ---: | ---: |
| 1.7 | 45.8 MB/s | 55.5 | 34.5 | 1.3 |
| 3.4 | 28.4 | 23.5 | 12.2 | 1.3 |
| 6.8 | 15.5 | 10.2 | 2.9 | 0.9 |
| 14 | 9.1 | 5.3 | 0.5 | 0.9 |
| 27 | 6.5 | 3.6 | 0.1 | 1.0 |

So a first flight at 500 m/s shows, once the ladder has its share [r]:

| Line | Lead | 60 m | 400 m | 1,667 m | 5 m, 100 m/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 Mbit/s | 10 s | far shapes | far shapes | 14 px | about 30 px |
| 50 Mbit/s | 5 s | 30 px or more | 15 to 25 px | about 5 px | full |
| 500 Mbit/s | 2 s | 1.7 to 3.4 px | 1.7 to 3.4 | full | full |

- These are the best case: they suppose the line knows what will be seen. By box alone, 60 m at 6.8 px takes 73.5 MB/s
  instead of 15.5 [m]. The truth lies between, nearer the good end as the ladder is on disk first and can hide things.
- The camera's own law (0.3 x height a second, at least 100 m/s) gives 500 m/s at 1,667 m. Low and fast is the exception.
- On a turn of the *path*, new ground comes in from the side. All directions cost 1.4 to 1.5 times the view [m], so the
  ladder is always fetched all round, and the finest within 30 degrees of the path.
- When late: the parent. Never a hole, never a wait, and `q` shows it in the numbers.

### 2.11 The start

| Until | Bytes | 4 Mbit/s | 50 Mbit/s | 500 Mbit/s |
| --- | ---: | ---: | ---: | ---: |
| Far world, flying | 1.0 MB | 2 s | 0.5 s | 0.4 s |
| 27 px in view | +2.7 MB | 8 s | 1 s | 0.5 s |
| Full view, shapes | +6.5 MB | 21 s | 2 s | 1 to 2 s |
| Ladder all round | +33 MB | 86 s | 7 s | 2 s |

Code is 0.42 MB packed [m], first brick and far shapes 0.6 MB [r]; the times add 0.35 s for round trips. Textures (19 to 24 MB
raw at 2 m) come on top, after the shapes. With 500 Mbit/s the shared shaders set the time, not the bytes [r].
A second visit reads all of it from disk.

### 2.12 As a native program

The brain, the format and the store's index have no browser code. What touches the outside goes behind three traits: **Disk**
(OPFS / `pread` or Metal's file loading), **Line** (`fetch` / any HTTP client), **Card** (WebGPU / wgpu, MIT or Apache-2.0).
A native program then gets the same budgets, no copy through WebAssembly, and its own answer from the card.

## 3. The budget

Memory at rest, 3456 x 2234. "Cheap" is steps 1 to 3 of section 6, all [r]:

| MB | Today | Cheap | All steps | With B's 3x |
| --- | ---: | ---: | ---: | ---: |
| Shapes | 805 | 268 | 160 | 56 |
| Texture tiles | 268 | 64 | 64 | 32 |
| Lists of triangles | 164 | 164 | 32 | 32 |
| Plants | 50 | 50 | 16 | 16 |
| Parts | 42 | 42 | 8 | 8 |
| Shaders | 90 | 90 | 22 | 22 |
| Tables, sky, uploads | 52 | 52 | 20 | 20 |
| Screen (3 canvases, light, depth) | 170 | 170 | 170 | 170 |
| **Card, explained** | **1,641** | **900** | **492** | **356** |
| Not explained (not mine) | 1,760 | ? | ? | ? |
| Brain and page (WebAssembly) | | | 48 | 40 |
| Disk and line workers | | | 64 | 48 |
| Chrome's own for a page [b] | | | 80 | 80 |
| **Page and workers** | **2,600** | **500** | **192** | **168** |
| **Sum without the unexplained** | 4,240 | 1,400 | 684 | 524 |

| Bytes | Today | Cheap | All steps |
| --- | ---: | ---: | ---: |
| Always loaded for the world | up to 40 MB | 40 MB | 0.6 MB |
| Low flight, 100 m/s, new land | 57 MB/s | 57 | 21, or 1.3 if only seen |
| The same land again | from HTTP cache | 0 | 0 |
| 6,561 zones on the server | 501 GB | 501 | 510 |
| On disk | the files | 4 GB | 4 GB, a setting |

What keeps the 160 MB: ladder at most 56; seen now 12 to 51 below 100 m; 0.25 s ahead at most 25; the rest is what was
just seen. From 400 m to 1,700 m full detail would take 348 to 367 MB of groups [m]. There `q` gives 3.4 px (91 to 104 MB). The
triangles there are smaller than pixels: 8 to 14 million for 7.7 million pixels. That's a matter for the cook (question B).

## 4. What I measured, and how to repeat it

Ten real files of `out/v2/roads/look` (764 MB with all files, 729 MB copied at 13:29), placed as 6,561 *different* zones: no two
share anything. Every kind therefore appears about 656 times, but nothing profits from it.

The Mac was busy with others all the time (load 50 to 100): speeds are lower bounds, counts are exact.

| Program | What it does |
| --- | --- |
| `need` | walks today's rule; pages, tiles, bytes, new a second |
| `seen` | draws in software; which clusters win a pixel |
| `turn` | turn of 180 degrees; out from behind a wall |
| `floor`, `middle` | the ladder; whole-zone steps |
| `line` | what is seen for the first time in a flight |
| `round` | seen all round; lists for blocks |
| `tiles`, `heads`, `pack`, `tree` | tiles of seen groups; tables; packing |
| `store/run.sh`, `store/card.sh` | Chrome: storage; card's answer |

They are one crate, `probe`, and one folder of web pages in my scratch folder; the lead can move them to `tools/`. Run as
`need ten/*.wshard --q 0.125`. Leaves and glass never hide anything in `seen`, and grass isn't counted. The replay is the engine's
own (`replay --world files --flight diagonal --segment 1`), with a counter for requests added in my copy:

| Unit on the line | Mean | Worst second | Unpacked but unused | File size |
| --- | ---: | ---: | ---: | ---: |
| 16 pages | 57.1 MB/s | 130.3 | 3.1 x | 0 |
| 4 pages | 29.6 | 48.3 | 1.4 x | +1.1% |
| Group | 21.2 | 27.8 | 0.9 x | +1.9% |

By group is clearly better. It does need 853 requests a second, 677 if gaps of 16 pages are read too (46% more bytes). The
replay itself fails with these zones today: 113% of the pool, quality 0.04, 140,000 pages late.

What `seen` found at full detail [m]:

| Height | Pages in view | Pages seen | Clusters seen | MB of clusters |
| ---: | ---: | ---: | ---: | ---: |
| 2 m | 40,000 | 5,900-7,100 | 10,300-11,900 | 15 |
| 30 m | 39,000 | 6,100-8,400 | 10,900-16,600 | 14-24 |
| 100 m | 44,000 | 12,100-16,200 | 30,400-51,900 | 46-72 |
| 400 m | 37,300 | 23,800 | 89,600 | 126 |
| 1,667 m | 32,000 | 27,000-29,000 | 136,000-142,000 | 190-200 |

Web sources: [Nanite's talk][nanite] (loading by group, two forms, coarse root always there), [Cloudflare's limits][cf], and
those linked in 2.7. Figures of other engines are from `docs/research/engines/`.

## 5. What it costs, and what could go wrong

| Risk | Early test |
| --- | --- |
| 27 px is seen in a turn | film a turn at 27, 14 and 7 px, side by side |
| Card's answer late under load | log its age in frames; over 4: ladder only |
| Dropped shaders stay in memory | build and drop 2,000; watch the process |
| Cold disk of a cheap Mac is slower | `store/run.sh` on an 8 GB Air |
| Safari's store is slow | the same page on an iPhone; an hour's work |
| 850 requests a second | replay against the real CDN; join on the curve |
| Free room falls apart (runs) | an hour's flight in the simulator, 95% full |
| `writeBuffer` stalls the picture | 4, 8, 16 MB a frame; watch the 99th percent |
| Today's coarse steps too heavy | cap in the cook; `middle` gives the bytes |
| Disk writes wear or fill it | 4 GB cap; count bytes written an hour |

- The hidden-surface bits make the picture depend on what the card saw. Tests that compare pictures need a switch: "wait until
  nothing is missing".
- Seen only by reflection or shadow: such things count as unseen. The ladder has to do for them.
- The largest cost is one change of the format, once, with the ladder, the groups and the links together.

## 6. The build order

| Step | Work | Pass mark |
| --- | --- | --- |
| 1. Unpacked pages on disk, 4 readers | small | 24 MB cold in under 60 ms |
| 2. Sight orders the finest; ladder all round | medium | pool of 268 MB; no hole |
| 3. Tables by zone, 24 at once | medium | 100 kinds, same memory +-2% |
| 4. New files: groups, links, step caps | large | 21 MB/s in the replay |
| 5. Tree in bricks | medium | 6,561 kinds: under 3 MB held |
| 6. Runs instead of slots, 4-byte triangles | medium | shapes 160 MB, lists 32 |
| 7. Own shaders only for those who stay | small | 48 at most, none at 500 m/s |
| 8. Phone budget and "storage refused" | small | an iPhone for 10 minutes |

- **Better by themselves with today's files: 1, 2, 3 and 7.** 1 comes first since 2 leans on it: what isn't on the card must be there
  within frames. 1 also ends all unpacking on a second visit.
- 2 is the biggest win: 805 to 268 MB and 268 to 64 MB. With whole pages a view needs 97 to 137 MB up to 30 m, plus the ladder
  in pages (118 MB at 27 px [m]). Turn and wall as in 2.4 are its test.
- 3 is what makes the world possible that was asked for: today 32 kinds don't fit.
- 4 changes the files for good, once. 4 pages together stays until then.

**Thrown away:** page slots of 16 KB, segments, the table of pages, `.wsworld` as one block in memory with its 40 MB, `Facts` for every
kind for good, files in RAM, and the finest detail in all directions and a second ahead on the card. **Kept:** clusters, groups, the
reach rule, `q`, easing in, the brain's shape, the hidden-surface pass, far records as the ladder's outer end.

## 7. Looked at and turned down

- **Only what is seen, without a ladder:** 41% of the pixels at 60 m and 500 m/s would be missing after 20 frames.
- **Ladder of whole zones only:** 100 px wrong and more near the eye, and 100 MB for 5 x 5 zones.
- **Finest detail all round, better packed:** 3,370 MB; no packing makes up for that.
- **Table of what can be seen, from the cook:** half of it belongs to the neighbours (2.5).
- **Packed on the card or in RAM, unpacked at each use:** 330 MB/s a core against the disk's thousands. Unpacking *on the card* is
  question B's; the store then keeps that form.
- **Cache API, IndexedDB, Blobs as the store:** 3 to 100 times slower for small pieces, or memory we can't bound.
- **A service worker:** one more process and copy, and nothing it could do that the disk worker can't.
- **One file for the whole world, or one for each group:** 500 GB isn't cacheable; 40 million files are no better.
- **Bigger pieces for fewer requests:** 16 pages is 2.7 times the bytes.
- **Predicting only from the path, without the card's answer:** can't know what hides what: 5 times the bytes.
- **Pictures sent from a server:** delay, cost for each player, and no flying without a line.

[mdn]: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
[webkit]: https://webkit.org/blog/14403/updates-to-storage-policy/
[itp]: https://webkit.org/tracking-prevention/
[nanite]: https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf
[cf]: https://developers.cloudflare.com/cache/concepts/default-cache-behavior/
