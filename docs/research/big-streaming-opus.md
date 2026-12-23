# Streaming with fixed memory: one design (question A)

22 December 2026. **[m]** measured today, **[r]** reckoned from measurements, **[b]** believed. "px" is how wrong a shape may look on a canvas of 3456 x 2234; full detail is 1.7 px. MB/s is megabytes a second: 50 Mbit/s is 6.25 MB/s. "The line" is the internet connection.

> **Corrected at 15:00.** The first version (commit 99273ab) had errors. What is not hidden is not what is seen, so the hidden-surface pass is a poor judge of the finest detail (2.4). A 50 Mbit/s line carries less than I wrote (2.10). 160 MB hold full detail up to 30 m only (3). The start needs more bytes (2.11). Full tables for 24 zones reach only 1.2 km (2.8).

## 1. The answer in ten lines

1. **The world is one tree of blocks, each named by its content.** The page holds the path to where you are. Zone, table, shader, sky, solid shape and mover are all blocks. There is no list of zones.
2. **Three loops.** A *ladder* by distance, coarse and in all directions, always there. The *finest* detail only below what won a pixel. The *line* fills the disk, seconds ahead.
3. **Disk takes the place of memory.** Chrome reads 590 MB/s of scattered 16 KB pieces from a cold disk with four workers [m], thousands when the system has them cached. No file bytes stay in RAM.
4. **Shapes on the card: 160 MB instead of 805**, with today's bytes. That is full detail up to 30 m, and about 3.4 px at 100 to 400 m. Full detail takes 230 MB at 100 m, 420 at 400 m [m].
5. **Whole page: 6.0 GB becomes about 0.7 GB [r]**, plus whatever remains of the 1.5 GB in the graphics process that nobody can explain yet. 60 MB isn't possible: three canvas pictures alone are 93 MB.
6. **The same for 10, 6,561 or a million zones.** 6,561 zones with today's tables kept would need 11.3 GB for the tables alone [r from m]. A million zones add two levels to the tree: under 1 MB.
7. **Loading by group: 57.1 MB/s becomes 21.2, the worst second 130 becomes 28** [m].
8. **A sudden turn never shows a hole.** But 27 px clearly shows, and 14 px still does on trees and far mountains. So the ladder goes down to about 7 px in all directions, and only finer steps come from disk (2.4, "The films"). Lines 4 and 5 were reckoned with 27 px; with 7 px shapes take about 320 MB near the ground (3).
9. **50 Mbit/s doesn't carry a first flight at 500 m/s close to the ground**, not even its ladder. At 400 m it carries a ladder of 54 px, at 1,667 m one of 7 px [r from m]. What is on disk is always full.
10. **The largest open problem is in the cook:** the balls of coarse groups are 3 to 4 times as wide as their own points. So a low flight at 500 m/s needs 144 Mbit/s even for a ladder of 109 px [m].

## 2. The design

### 2.1 Zoomed out

A picture has 7.7 million pixels. What it can show is bounded by the pixels, not by the world. So memory must be bounded by the *picture*, disk by the *journey* and the server by the *world*:

| Level | Holds | Bounded by | Ahead |
| --- | --- | --- | --- |
| Card | ladder, and what is seen | the picture | 0.25 s |
| Memory | what is on its way | the line and the disk | 0.1 s |
| Disk (OPFS) | where you were and are going | 4 GB, a setting | 2 to 10 s |
| Server or CDN | everything, packed small | the world | none |

Today the brain wants the finest detail in *all* directions, and a second ahead, on the card. The streamer's own count says a picture shows 18 to 44% of the pool. The rest, in this design:

| Share of today's pool | Where it goes |
| --- | --- |
| Turning round | ladder on the card (37 to 56 MB); the fine part on disk |
| A second ahead | on disk; on the card only 0.25 s, only what will be seen |
| Covered | not loaded |
| In view, but hidden | not loaded: 3 to 7% of the shape pages win a pixel [m] |
| Rest of a seen page | not loaded: it holds 7.5 clusters, 2 are seen [m] |

### 2.2 The three loops

**The ladder: by distance, all directions, never asks what is seen.** It is today's rule ("wanted within error x 1,000 m") at about 7 px instead of 1.7; I first took 27 (2.4, "The films"). Coarse comes before fine on every level, and a parent stays until all its children are in.

**The finest: below what won a pixel.** The card notes for 216 x 140 pixels of each frame, 1 in 256, which *cluster* is in front: 121 KB. A cluster knows the group that is finer than it; those groups are wanted, if they are within reach. That goes down one step for each answer. It is asked for now, and for 0.1 and 0.25 s ahead on the path. If the pool is full, one number `q` coarsens everything evenly, as it does today.

**The line: by path, into the disk.** Ladder first, then finest groups. It looks 2 s ahead (500 Mbit/s) to 10 s (4 Mbit/s). It costs disk, not memory. What arrives is unpacked once, in a worker, and stored as the card wants it (Nanite too has one form for disk and one for memory). WebAssembly unpacks 330 MB/s a core [m]: whoever unpacks at every read is limited by the processor.

### 2.3 The ladder against "16 KB, 64 KB, 256 KB, 1 MB a zone"

The tree gives this ladder; it is the same rule. A whole zone with all that is more than E metres wrong [m]:

| E | Line, mean of ten | Card, mean | village, line | Cratefall, line |
| ---: | ---: | ---: | ---: | ---: |
| 16 m | 116 KB | 199 KB | 37 KB | 188 KB |
| 8 m | 300 KB | 534 KB | 225 KB | 199 KB |
| 5.7 m | 984 KB | 1.7 MB | 225 KB | 753 KB |
| 4 m | 1.4 MB | 2.5 MB | 606 KB | 777 KB |
| 2 m | 3.8 MB | 6.7 MB | 941 KB | 2.3 MB |
| 1 m | 8.5 MB | 15.1 MB | 2.5 MB | 6.5 MB |

**The 256 KB step is 5.7 m wrong in the village and 8 m in Cratefall**, with 359 and 356 KB on the card. One metre at 1 km is 1.9 pixels, so:

- **From 1 km on it is right:** about 10 and 14 px. Take it as the outer ladder.
- **It doesn't help a turn near the ground.** Half the pixels are nearer than 10 m at 2 m, 101 m at 30 m and 289 m at 100 m (village). There 5.7 m may be 950, 96 and 33 px. Cratefall: 995, 145 and 35 px [r].
- So the ladder must go on *inside* the zone, by groups, down to the feet. 5 x 5 whole zones at 5.7 m are 98 to 111 MB on the card [m], and still 100 px wrong nearby.

The ladder by groups, all round, today's bytes [m]:

| px | At 2 m: card | of it beyond 1 km | At 400 m: card | At 1,667 m |
| ---: | ---: | ---: | ---: | ---: |
| 27 | 56 MB | 2 MB | 37 MB | 3 MB |
| 14 | 102 MB | 16 MB | 76 MB | 20 MB |
| 6.8 | 289 MB | 125 MB | 249 MB | 116 MB |
| 1.7 | 3,370 MB | 2,888 MB | 3,283 MB | 2,761 MB |

I took 27 px, and 14 px once shapes are 3 times smaller. The films changed that: see 2.4, "The films".

### 2.4 What is seen, a sudden turn, and a wall

**"Not hidden" is not "seen".** Boxes of groups that the ladder's depth doesn't hide are 424 of the 649 MB (line) wanted in view, mean of 14 views. Nothing needed was missed, but that saves only a third. So I went down from the ladder step by step and fetched only the group that is finer than a seen cluster. MB on the card for full detail, beyond the ladder, mean (worst) of three places [m]:

| "Seen" means | 2 m | 30 m | 100 m | 400 m |
| --- | ---: | ---: | ---: | ---: |
| Won any pixel | 34 (47) | 62 (75) | 209 (233) | 432 (475) |
| Won 1 in 256, 1 frame | 21 (28) | 35 (47) | 105 (113) | 266 (297) |
| Won 1 in 256, 8 frames | 29 (40) | 50 (64) | 158 (177) | 373 (412) |
| Not hidden (`cover.rs`) | 148 (249) | 212 (255) | 433 (456) | 506 (553) |

All four reach 99 to 100% of the pixels up to 30 m, 96 to 97% at 100 m and 94 to 96% at 400 m; the rest shows the step above. The ladder comes on top: 51 to 74 MB at these places. With the ladder, in *whole pages of today's files* (near pages add 8 to 21 MB up to 100 m) [m]:

| In whole pages | 2 m | 30 m | 100 m | 400 m |
| --- | ---: | ---: | ---: | ---: |
| 1 in 256, 1 frame | 133 (155) | 140 (174) | 235 (251) | 414 (459) |
| 1 in 256, 8 frames | 144 (168) | 161 (193) | 306 (322) | 552 (604) |
| `cover.rs`'s rule | 301 (391) | 371 (397) | 657 (692) | 725 (788) |

It has to be the cluster: all finer groups of the winning *page* are 1.3 to 2 times as much, of the winning *group* 2 to 3 times. A group's points move towards points of all groups above it, so those must be there too: 13 to 20 MB more, not in the tables [m]. The test draws in software, supposes that all of a step has come before the next is asked, and knows leaves and glass exactly.

**What the answer costs [m].** An empty frame with a copy of 256 KB back to the page: 2 ms after sending it, 5.7 ms after a heavy frame, so it is there for the *next* frame. When each frame also loads 8 MB from a cold disk it takes 2 frames, 4 at worst. That was headless Chrome at 60 frames a second; at 120 I reckon 2 frames. How the card finds the winner is open: a second target in the main pass is dear (4 samples a pixel), a small pass of its own draws all vertices again. `webgpu-virtual-mesh` reports 29 to 66 ms from request to picture; mine is 25 to 60 ms for one step [r].

**A turn of 180 degrees.** Four steps from 27 to 1.7 px, each 3 frames for answer, read and copy, and 4 MB a frame to the card (480 MB/s at 120 frames a second; the disk gives 590), one frame of samples for each step [r from the test above]:

| After | 2 m | 30 m | 100 m | 400 m |
| --- | --- | --- | --- | --- |
| 1 frame | 27 px, no hole | the same | the same | the same |
| 5 frames | 14 px | 14 px | 14 px | 14 px |
| 20 frames | full | 3.4 to 1.7 px | 6.8 px | 6.8 px |
| Full detail | 17 to 19 | 21 to 24 | 38 | 79 frames |

5 frames bring about 8 MB (500 pieces of 16 KB), 20 frames 21 to 45 MB. In frame 0 the brain already knows the new direction and asks by box, coarse first; that can save the first round. Fetching two steps at once isn't faster and misses more. New detail eases in over 0.2 s as it does today.

**The films, and the rule from them.** The real engine turned by 180 degrees in half a second, 61 pictures, at 2 m in the village and at 60 m in Nalati, held at 27 px, 14 px and full detail. First impressions [b], from single pictures, not from the turn in motion:

- **2 m, 27 px: one sees it.** Trees are large flat shards; houses, path and hills are nearly right. **14 px: milder,** the leaves are still shards.
- **60 m, 27 px: one sees it.** Far mountains are wedges, near trees balls, some towers are missing. **14 px: much better,** one mountain is still half a wedge.
- Grass and wheat got thinner only through my test's switch. In the design they don't wait for the disk.
- **Rule: a quick turn never falls below about 7 px.** Everything down to that size stays on the card, in all directions. Only finer steps come from disk: about 9 more frames at 2 m, 23 at 60 m [r].
- **That 7 px doesn't show is not filmed yet.** 6.8 and 3.4 px belong in the films of the next world, when coarse trees and far mountains, the weak link, are mended.
- **Price [m]: 289 MB on the card at 2 m and 249 at 400 m, instead of 56 and 37,** ten zones mixed, today's bytes; the winners come on top. A world of one kind, with the streamer's new boxes, at 60 m / 400 m: Village 143 / 88, Nalati 339 / 268, Cratefall 436 / 355, Sky Reach 1,063 / 955. Tighter boxes save a quarter at most.
- **Where it can't hold yet:** Sky Reach alone is larger than today's pool of 805 MB, so `q` must still be allowed to go below 7 px there. On a first flight 50 Mbit/s carries 7 px only from 1,667 m up (2.10).

**Out from behind a wall [m].** Share of the pixels whose group had not been seen yet (mean of four places, worst in brackets), if only what is seen is loaded, and if also what is seen 0.25 s ahead is:

| Height, speed | 5 frames | 20 frames | 5, ahead | 20, ahead |
| --- | ---: | ---: | ---: | ---: |
| 2 m, 10 m/s | 0.0% (0.0) | 0.2% (0.7) | 0.0% | 0.0% |
| 2 m, 100 m/s | 1.4% (2.2) | 4.2% (7.3) | 0.1% (0.3) | 0.1% (0.2) |
| 30 m, 100 m/s | 1.3% (3.7) | 4.8% (14.7) | 0.0% (0.0) | 0.0% (0.1) |
| 60 m, 500 m/s | 3.4% (8.0) | 40.8% (100) | 2.7% (7.4) | 9.0% (16.6) |
| 400 m, 500 m/s | 1.0% (1.3) | 6.1% (9.4) | 0.1% (0.2) | 0.2% (0.4) |

Those pixels show the ladder meanwhile. At 60 m and 500 m/s one flies through houses; the eye 0.1 s ahead is for that.

### 2.5 A table from the cook: "from this block these groups can be visible"

**For the inner loop: no.** I took blocks of 16 and 32 m in two zones and listed what is seen from the middle and corners [m]:

- 17 to 47% of a zone's groups are in a block's list. Packed ideally that's 640 to 1,040 bytes. Blocks of 32 m in four heights are 1,296 a zone: 0.8 to 1.3 MB, 1 to 2% of a file [r].
- **38 to 56% of the groups seen belong to other zones.** The cook doesn't know what will stand next door, so half the table would belong to the world, and one new zone would mean cooking all round it again.
- A list for a block is 1.5 to 1.7 times what one place sees, and it doesn't know movers.
- Rooms and caves are the exception: the format has their openings already. What lies behind no opening isn't asked for.

**For the line a small form of it pays:** one number a group, "how often is it seen where it's wanted", learned from 160 views anywhere. Share of the pixels at full detail after so many MB, first flight, 14 other views [m]:

| Order of the line | 5 MB | 10 MB | 20 MB | 40 MB | 80 MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| By error and distance, as today | 0% | 3% | 26% | 43% | 55% |
| With the number (1 byte a group) | 26% | 40% | 49% | 61% | 77% |
| If one knew the winners | 95% | 98% | 99% | 100% | 100% |

It costs 6 KB a zone, crosses borders and knows no neighbours. Testing boxes against the ladder's depth adds 1 to 3% to it.

### 2.6 The index

A **node** is one square of the world: 1 zone, 3 x 3, 9 x 9 and so on. It has a far shape and nine **links**. A link is all one must know of something not loaded, in 40 bytes: its name (16, a hash of the content, also the check on arrival), file, place and length (10), lowest and highest point (4), error and bytes of the next step (6), flags for rooms, movers, shaders, sky (4). A zone's own node links to its *parts*: tree of groups, tables, solid shapes in tiles, movers, sky, shader text, plants, name. Each has a reach, a cost and a **stand-in**, so nothing ever has to wait.

| For 6,561 zones | Raw | Packed |
| --- | ---: | ---: |
| Far shapes of zones, 4 KB each | 26.9 MB | 17.0 MB [r from m] |
| Shapes of 3 x 3 and 9 x 9 | 6.6 MB | 2.7 MB |
| Links | 0.3 MB | 0.2 MB |
| **The page holds** (49 nodes a level at most) | 2.0 MB | 0.6 MB |

- One zone changed: its file and the 4 nodes above it are new. All other names stay, and so do caches.
- Never one level per round trip: links lie in **bricks** of three levels (91 nodes, about 30 KB), asked for by distance, 10 s ahead. A million zones are 7 levels or 3 bricks; the page then holds 2.8 MB.
- 49 nodes a level are enough for the links, not for the shapes. A block of 3 x 3 is 48 m wrong, so it may stand in from 3 km on at 27 px (91 zones are nearer), from 12 km at 6.8 px (1,431), from 48 km at 1.7 px. A far record fills a quarter of a page: three to a page make 6,144 in 32 MB [r].
- At 6.8 px 449 zones want more than their far record, at 27 px 45 [m]. Far out only coarse groups count: 186 a zone have an error over 1 m, 657 over 0.5 m [m]. So their trees come in two parts, the coarse one first.
- The same inside a zone: its whole tree of groups comes at once (157 KB packed, 6,200 groups on average [m]), before it is within 2 km, and stays with the disk worker, 49 zones at most, 10 MB. The brain only gets the finer groups of what is loaded.

### 2.7 The levels, and what the browser allows

| Level | Use | What I found |
| --- | --- | --- |
| CDN | one file a zone, read in ranges | files up to 512 MB cacheable |
| HTTP cache | only code and bricks | pieces: `no-store`, or saved twice |
| Cache API | no | 0.3 to 0.8 ms a piece [m]; 53 MB/s at 16 KB |
| IndexedDB, Blobs | no | 0.07 to 0.7 ms [m]; size not ours |
| **OPFS** | the store | 0.09 ms cold, 0.002 warm [m] |
| WebAssembly memory | small rings only | never shrinks |
| Shared memory | disk ring, if isolated | as fast as plain [m] |
| Upload | `writeBuffer`, 4 MB a frame | 8 MB of cold pieces: 22 ms [m] |

OPFS in a worker, synchronous access, Chrome 159, a busy Mac [m]:

| Piece | Cold, 1 worker | Cold, 4 workers | Warm |
| ---: | ---: | ---: | ---: |
| 4 KB | 41 MB/s | 136 MB/s | 2.9 GB/s |
| 16 KB | 155 | 589 | 7 to 8 |
| 64 KB | 480 | 1,745 | 13 |
| 256 KB | 1,429 | 5,520 | 17 to 18 |

One worker that reads 16 KB pieces and hands them to the card gets 24 MB there in 155 ms [m]. So there have to be four.

- **The store:** 64 files of 64 MB. New things go to the end; the file unused for longest is emptied whole, and what is still in use in it moves first. An index of 16 bytes an entry, 150,000 entries, 2.4 MB. The hash is checked once, on arrival.
- **How much:** Chrome lets an origin have [60% of the disk][mdn]; `estimate()` now always says 10 GiB more than used, so one can't plan with it [m]. [Safari][webkit]: 60%, and it may throw it out when space is short, or [after seven days without a visit][itp]. So the store is a cache and never the only copy.
- **When refused** (private window, no space): RAM ring of 64 MB, HTTP cache for the rest, coarser finest detail. The page works, and says so. **When full:** it empties a file.
- **iPhone:** Safari has the synchronous handles, but only one per file at a time: one disk worker. I found no speed for it and couldn't measure one. The page dies at about 2 GB, and a graphics process has been killed at 300 MB (`platform.md`). At a quarter of the pixels: shapes 48 MB, tiles 16, screen 40, all else halved: about 130 MB on the card [r].

### 2.8 Everything else that a zone has

| Thing | A zone | Fixed budget | Goes first | Stand-in |
| --- | ---: | ---: | --- | --- |
| Light tables | 24 KB | 256 zones, 6 MB | furthest | far shape |
| Full tables | 0.4 MB | 24 zones, 10 MB | furthest | land without copies |
| Texture tiles | 10 MB | 4,096, 64 MB | unseen longest | colour in points |
| Own shaders | to 20 | 80 pipelines, 38 MB | least used | shared shader |
| Sky and colours | 118 KB | 8, 1 MB | furthest | blend of nearest |
| Solid shapes | 3.5 MB | tiles, 16 MB | furthest | coarse ground |
| Movers | 84 KB | 8 MB | furthest | still, then gone |
| Plants (rules) | 0.6 MB | 16 MB | furthest | ground's colour |
| Lamps | 6 KB | 4,096 lamps | dimmest | glow in colours |

- **Tables:** the two sizes are the streamer lane's, and its counts: 24 zones reach 1.2 km if all differ. The far record is about 76 m wrong, 108 px at 1.2 km, so coarse land has to go on beyond it, and that needs only the light tables. Two things reach further than the seats: the picture of the ground (3 to 18 km), and copies in Nalati and Pine Hollow, where 58 and 76% are shown past 1.2 km, most until 2.0 and 2.9 km [m]. Models need a longer line of their own.
- **Shaders** (given: every zone is right with shared shaders that are always built). A zone's own are only built if one stays: below about 150 m/s, and 3 s in the zone. Compiling takes 1/11 to 1/16 s each, a zone is crossed in 1.1 s, and from 1,000 m up a flight at 500 m/s would ask for 32 a second [r]. The ladder uses only shared shaders.
- **Textures:** today's rule asks for 82,000 tiles all round and 28,000 in view. Groups that win a pixel ask for 1,150 to 4,400 from 2 to 100 m [m] (19 to 72 MB) and 11,000 to 12,700 from 400 m up. A picture can't show more than about 535 tiles' worth of texels a layer [r], so the card should say which sharpness it *sampled*.
- **Near pages** (finer data within 240 m) are 41% of all pages. For seen groups they are 8 to 21 MB up to 100 m [m].

### 2.9 Byte layout

**On the card,** slots of 16 KB go. A group takes one run of whole KB out of the 160 MB; a group is 16 KB on average, so half a KB is lost. A free list by size finds room in constant time; if none fits, the unseen neighbours of the smallest gap go. The list of triangles is 4 bytes each: 17 bits cluster in the list, 7 bits triangle; 8 million are 32 MB instead of 164. **On the line** the unit is the group: one packed piece, about 12 KB, its links and texture list inside. Groups lie along a space-filling curve within a step, so that neighbours come in one request.

### 2.10 Arrival: what each line carries

A thing that is E metres wrong is wanted at 1,000 x E metres, and asked for at `reach + speed x lead`. Lead is round trip + queue + its bytes over the line. What a first flight needs, all directions, whole pages, today's files, in MB/s [m]:

| px | 60 m, 500 m/s | 400 m, 500 | 1,667 m, 500 | 30 m, 100 |
| ---: | ---: | ---: | ---: | ---: |
| 1.7 | 192 | 144 | 80 | 35 |
| 3.4 | 113 | 66 | 26 | 21 |
| 6.8 | 62 | 27 | 6.0 | 11 |
| 14 | 37 | 13 | 1.5 | 7.6 |
| 27 | 26 | 8.4 | 0.4 | 6.0 |
| 54 | 21 | 6.3 | 0 | 5.0 |
| 109 | 18 | 5.1 | 0 | 4.5 |

So each line carries this ladder, today / if every step shrinks as the whole files do (589 to 236 MB, another lane's figure) [r]:

| Line | 60 m, 500 m/s | 400 m, 500 | 1,667 m, 500 | 30 m, 100 |
| --- | ---: | ---: | ---: | ---: |
| 4 Mbit/s | none / none | none / none | 24 / 15 px | none / none |
| 50 Mbit/s | none / none | 54 / 12 px | 7 / 4.3 px | 24 / 5 px |
| 500 Mbit/s | 7 / 2.2 px | 3.5 px / full | 2 px / full | full / full |

- "None" means more than 109 px, which is worse than the far shapes: then only those come, and one should fly higher or slower.
- **The ladder doesn't get cheaper with coarser pixels as it should:** from 27 to 109 px low down saves 30%. That isn't the steps' weight but their width, see below.
- What will be *seen* is far less: at 60 m 46 MB/s at full detail and 6.5 at 27 px, at 400 m 55 and 3.6, at 1,667 m 35 and 0.1 [m]. That is the floor for a line that knows. By error and distance alone it doesn't know (2.5).
- The camera's own law (0.3 x height a second, at least 100 m/s) gives 500 m/s at 1,667 m. Low and fast is the exception.
- When late: the parent. Never a hole, never a wait, and `q` shows it in the numbers.

**Boxes are too wide [m].** Three quarters of the 109 px ladder's shape bytes at 60 m are groups whose box is over 400 m wide. At the 1 to 2 m step a group's own points span 57 to 290 m, its box 384 to 745 m, so it is wanted almost anywhere in the zone. Two reasons: the streamer takes the box around the file's ball, two radii high on flat land; and a ball must hold all that is finer, while groups drift sideways from step to step. The 27 px ladder with whole pages, card and new bytes on the line:

| Distance to | 60 m, 500 m/s | 400 m, 500 m/s | 30 m, 100 m/s |
| --- | ---: | ---: | ---: |
| Box round the ball, today | 79 MB, 27.5/s | 57 MB, 9.5/s | 96 MB, 5.7/s |
| The file's ball | 64 MB, 21.7/s | 35 MB, 5.6/s | 78 MB, 4.2/s |
| Own points only (floor) | 33 MB, 14.1/s | 19 MB, 2.3/s | 42 MB, 3.5/s |

The second row needs one change in the streamer and today's files. Towards the third row: **the cook stores a grown box.** Wherever a finer group is wanted, all above it must be wanted too. That needs no box round the finer one: the coarser is wanted from further away, by (its error - the finer's error) x 1,000.5 m x `q`. So the cook takes the group's own box, and adds only what a finer box sticks out by more than that at 27 px. It is then right at every finer setting too. The walk from the top stays as it is. The streamer has these boxes since 31874a7. A world of one file each, 27 px, 60 m / 400 m, MB on the card [m]:

| Box | Nalati | Village | Cratefall | Sky Reach |
| --- | ---: | ---: | ---: | ---: |
| Round all finer, then | 97 / 65 | 64 / 26 | 96 / 67 | 257 / 209 |
| **Grown for 27 px** | 62 / 29 | 45 / 9 | 54 / 28 | 166 / 118 |
| Own box, wants passed up | 51 / 19 | 42 / 8 | 48 / 24 | 145 / 101 |

Coarser than 27 px a few groups are wanted without all above them (37 to 426 at 109 px, 60 m); they must wait, as today. Grouping by squares was tried by the cook's lane on Nalati: 2 MB less, 16% more triangles at the 4 m step. Dropped. 4 to 7 MB/s of the first column are near pages, which today come for everything within 240 m; they should come below winners only. A cap on the bytes of a step helps against one dear zone, not here.

### 2.11 The start

| Until | Bytes | 4 Mbit/s | 50 Mbit/s | 500 Mbit/s |
| --- | ---: | ---: | ---: | ---: |
| Far world, flying | 1.0 MB | 2 s | 0.5 s | 0.4 s |
| 27 px in view | +3 to 4 MB | 10 s | 1 s | 0.5 s |
| Full view, shapes | +16 MB | 42 s | 4 s | 1 to 2 s |
| Ladder all round | +33 MB | 108 s | 9 s | 2 s |

Code is 0.42 MB packed [m], first brick and far shapes 0.6 MB [r]; the times add 0.35 s for round trips and suppose a line that knows what is seen. Textures (19 to 24 MB raw at 2 m) come on top, after the shapes. With 500 Mbit/s the shaders set the time [r]. A second visit reads the disk.

### 2.12 As a native program

The brain, the format and the store's index have no browser code. What touches the outside goes behind three traits: **Disk** (OPFS / `pread` or Metal's file loading), **Line** (`fetch` / any HTTP client), **Card** (WebGPU / wgpu, MIT or Apache-2.0). Same budgets, no copy through WebAssembly.

## 3. The budget

Memory at rest, 3456 x 2234. "Cheap" is steps 1 to 3 of section 6, all [r]:

| MB | Today | Cheap | All steps | With B's 3x |
| --- | ---: | ---: | ---: | ---: |
| Shapes | 805 | 268 | 160 | 56 |
| Texture tiles | 268 | 64 | 64 | 32 |
| Lists of triangles | 164 | 164 | 32 | 32 |
| Plants | 50 | 50 | 16 | 16 |
| Parts | 42 | 42 | 8 | 8 |
| Shaders | 90 | 90 | 38 | 38 |
| Tables, sky, uploads | 52 | 52 | 20 | 20 |
| Screen (3 canvases, light, depth) | 170 | 170 | 170 | 170 |
| **Card, explained** | **1,641** | **900** | **508** | **372** |
| Not explained (not mine) | 1,760 | ? | ? | ? |
| Brain and page (WebAssembly) | | | 48 | 40 |
| Disk and line workers | | | 64 | 48 |
| Chrome's own for a page [b] | | | 80 | 80 |
| **Page and workers** | **2,600** | **500** | **192** | **168** |
| **Sum without the unexplained** | 4,240 | 1,400 | 700 | 540 |

What shapes need, ladder and winners (8 frames of samples) together, in groups, today's bytes, mean [m]. `q` closes the gap to the 160:

| Detail | 2 m | 30 m | 100 m | 400 m |
| --- | ---: | ---: | ---: | ---: |
| 3.4 px | 92 MB | 95 MB | 148 MB | 179 MB |
| 1.7 px | 103 MB | 115 MB | 228 MB | 424 MB |

From 400 m up the triangles are smaller than pixels: 8 to 14 million for 7.7 million pixels. That's a matter for the cook (question B).

Bytes, today and after all steps: always loaded for the world up to 40 MB, then 0.6; a low flight at 100 m/s over new land 57 MB/s, then 21, or 6 to 8 if only what is seen is fetched; the same land again 0; 6,561 zones on the server 501 GB, then 510; on disk 4 GB, a setting.

**With the 7 px rule (2.4) the tables above are too low:** they were reckoned with a ladder of 27 px. Near the ground shapes then take about 320 MB after all steps instead of 160, and about 110 with B's 3x; both sums grow by as much, to about 860 and 590 MB [r]. Higher up `q` has to give more.

## 4. What I measured, and how to repeat it

Ten real files of `out/v2/roads/look` (764 MB with all files, copied at 13:29), placed as 6,561 *different* zones: no two share anything. The Mac was busy with others all the time (load 30 to 100): speeds are lower bounds, counts are exact. The programs are in [tools/probe](../../tools/probe/README.md): `need` walks today's rule; `seen` draws in software and finds winners; `win` goes down from the ladder; `turn` turns and passes walls; `floor` and `middle` are the ladder; `wide`, `coarse`, `tight` and `close` its boxes; `again` how long a group stays out of sight; `line` what a flight sees for the first time; `score` orders the line; `round` lists for blocks; `tiles`, `heads`, `pack`, `tree` tiles, tables and packing; `store/` Chrome's storage and the card's answer. Leaves and glass never hide anything in `seen`, and grass isn't counted. The replay is the engine's own, with a counter for requests added:

| Unit on the line | Mean | Worst second | Unpacked but unused | File size |
| --- | ---: | ---: | ---: | ---: |
| 16 pages | 57.1 MB/s | 130.3 | 3.1 x | 0 |
| 4 pages | 29.6 | 48.3 | 1.4 x | +1.1% |
| Group | 21.2 | 27.8 | 0.9 x | +1.9% |

It needs 853 requests a second, 677 if gaps of 16 pages are read too (46% more bytes). The replay itself fails with these zones today: 113% of the pool, quality 0.04.

Web sources: [Nanite's talk][nanite] (loading by group, two forms, coarse root always there), [Cloudflare's limits][cf], and those in 2.7.

## 5. What it costs, and what could go wrong

| Risk | Early test |
| --- | --- |
| 7 px is seen in a turn (27 and 14 are) | films of the next world at 7 px |
| The 7 px ladder doesn't fit | one-kind worlds of all ten files, `close` |
| Finding the winner is dear on the card | a trial build with timers |
| Card's answer late under load | log its age in frames; over 4: ladder only |
| Dropped shaders stay in memory | build and drop 2,000; watch the process |
| Cold disk of a cheap Mac is slower | `store/run.sh` on an 8 GB Air |
| Safari's store is slow | the same page on an iPhone |
| 850 requests a second | replay against the real CDN; join on the curve |
| Free room falls apart (runs) | an hour's flight in the simulator, 95% full |
| Grown boxes open a crack | `cook check`: no group wanted without parents |

- The picture now depends on what the card saw. Tests that compare pictures need a switch: "wait until nothing is missing".
- What is seen only in a reflection or shadow counts as unseen. The ladder has to do for it.
- The largest cost is one change of the format, once: ladder, groups and links together.

## 6. The build order

| Step | Work | Pass mark |
| --- | --- | --- |
| 1. Unpacked pages on disk, 4 readers | small | 24 MB cold in under 60 ms |
| 2. Winners, ladder, balls for boxes | medium | no turn below 7 px; no hole |
| 3. Tables by zone, two sizes of seat | medium | 100 kinds, same memory +-2% |
| 4. New files: groups, links, own boxes | large | 21 MB/s in the replay |
| 5. Tree in bricks | medium | 6,561 kinds: under 3 MB held |
| 6. Runs, not slots; 4-byte triangles | medium | shapes 160 MB, lists 32 |
| 7. Own shaders only for those who stay | small | 80 at most, none at 500 m/s |
| 8. Phone budget and "storage refused" | small | an iPhone for 10 minutes |

- **Better by themselves with today's files: 1, 2, 3 and 7.** 1 comes first since 2 leans on it. 1 also ends all unpacking on a second visit.
- **Step 2 could take the pool from 805 to 268 MB** if the card names winners: full detail up to 30 m, and `q` gives a little at 100 m. That was with 27 px; with 7 px it is about 320 MB near the ground [r]. With `cover.rs`'s rule it takes 400 MB.
- 3 is what makes the world possible that was asked for: today 32 kinds don't fit. 4 changes the files for good, once.

**Thrown away:** page slots of 16 KB, segments, the table of pages, `.wsworld` as one block in memory, `Facts` for every kind for good, files in RAM, and the finest detail in all directions and a second ahead on the card. **Kept:** clusters, groups, the reach rule, `q`, easing in, the brain's shape, the hidden-surface pass for drawing, far records.

## 7. Looked at and turned down

- **Only what is seen, without a ladder:** 41% of the pixels at 60 m and 500 m/s would be missing after 20 frames.
- **The hidden-surface pass as the judge of the finest:** 3 to 5 times the bytes of the winners up to 100 m; the way back if winners are too dear.
- **Ladder of whole zones only:** 100 px wrong and more near the eye, and 100 MB for 5 x 5 zones.
- **Finest detail all round, better packed:** 3,370 MB; no packing makes up for that.
- **Packed in RAM, unpacked at each use:** 330 MB/s a core against the disk's thousands. Unpacking *on the card* is question B's.
- **Cache API, IndexedDB, Blobs as the store:** 3 to 100 times slower for small pieces, or memory we can't bound.
- **A service worker:** one more process and copy, and nothing it could do that the disk worker can't.
- **One file for the whole world, or one for each group:** 500 GB isn't cacheable; 40 million files are no better.
- **Pictures sent from a server:** delay, cost for each player, and no flying without a line.

[mdn]: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
[webkit]: https://webkit.org/blog/14403/updates-to-storage-policy/
[itp]: https://webkit.org/tracking-prevention/
[nanite]: https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf
[cf]: https://developers.cloudflare.com/cache/concepts/default-cache-behavior/
