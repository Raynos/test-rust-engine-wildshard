# Size: how small the world can be (question B)

2026-12-22. Every number is marked: **[m]** measured here on the real files, **[r]** reckoned from measured
numbers, **[b]** believed. "Older files" are the ten zones cooked at `71ddb246` (764 MB); "newer files" are today's cooks from the queue (688 MB). A step is the metres of error a group stands for: 1/32 m, doubling.

## 1. The answer in ten lines

1. **60 MB for the whole page is impossible at any screen size.** Chrome with an empty page takes 266 MB, with a WebGPU device 452, with a cleared canvas of 3456 x 2234 it takes 555 [m].
2. **About 60 MB is what one picture needs of the world.** Near the ground in Cratefall, everything held was 39 to 59 MB [m]. The village on a fast turn held 97 to 111 MB, a view from 400 m filled all of the 150 I allow [m].
3. **Shapes on the card: 150 MB instead of 805**, for a world of any size, and a fast turn shows no hole.
4. **The whole page: about 1.2 GB instead of about 5** [r]. 400 MB of today's sum have no explanation yet; if they stay, it is 1.6 GB. A small Mac at 1728 x 1117: about 0.9 GB [r].
5. **Files: shapes 589 to 299 MB [m]** with new points and the packing the engine already has. No new method, and 14 million triangles a second unpacked on one core [m, native].
6. My own entropy coder gets them to about 208 MB [164 m + 45 r], but unpacks 20 times slower. Only for slow lines.
7. All files together: 764 to about 350 MB [r], 260 with the coder. **That is 2.2 to 2.9 times, not 100.**
8. A form that the card reads as it is: **14 bytes a triangle** with light and colour, against 71 in pages of 16 KB [m]. Every corner of all ten zones reads back right on its own [m].
9. **The far world in every direction, 0.5 to 8 km: 28 MB** at 7.7 pixels of error at each ring's near edge [r from m]. In a world of nothing but Sky Reaches it is 54 MB.
10. **100 times smaller files** would be 0.8 MB a zone. That buys a zone with 1 to 2 m of error: right from 1 km away, mush at your feet. Nothing I found gets round that without giving up the authors' shapes.

## 2. The design

### 2.1 Zoomed out: three forms, each made for its place

Today one form, the 16 KB page, serves the line, the memory and the card, and it is right for none of them.

| Form | Where | Made for | Bytes a triangle |
| --- | --- | --- | ---: |
| Page of 16 KB (today) | card, memory | equal slots | 71 [m] |
| Page packed (today) | file | nothing special | 16.9 [m] |
| **Line form** | file, network | few bytes | 8.6 [m] |
| **Card form** | browser's store, card | being read in place | 14.2 [m] |

- A group is unpacked **once**, on arrival, from line form to card form. The card form goes to the browser's store on disk. Coming back, turning round or starting the game again is a copy, not work.
- The unit is the **group**, everywhere. A page is an accident of slots; the picture is chosen by groups.
- Three kinds of data were stored that no picture shows: digits far below the error of the step, points that exist only as aims of the morph (28% of points at the 1/2 m step [m]), and light, normal and uv apart where the shader only ever multiplies them together.

### 2.2 What one picture needs

3456 x 2234, today's rule for detail, 13 x 13 zones that all differ, 8 views a row, mean [m]:

| Height | Pages asked for, all round | In view | That show |
| ---: | ---: | ---: | ---: |
| 2 m | 99,728 (1.93 GB) | 16,072 | 360 |
| 60 m | 99,362 | 15,877 | 2,276 |
| 400 m | 87,758 (1.62 GB) | 14,899 | 8,853 |
| 2,000 m | 48,567 (0.82 GB) | 8,071 | 6,588 |

So the pool of 49,152 slots is not too small. It is asked for the wrong things: up to 99.6% of what is loaded near the ground doesn't show. Two layers replace it:

- **The ladder:** a coarse form of everything in every direction, chosen by distance alone, never by what shows. It is what a sudden turn sees for a few pictures.
- **The detail:** what shows, down to 1.7 pixels of error, and everything in and beside the view to 6.8 pixels.

A group is drawn only when its parents are, so data that is late gives a coarser shape and **never a hole**. That rule exists today, and it is why this can work at all.

### 2.3 The ladder, by the bytes

KB of a whole zone in card form at each error: land, joined leaves, models, placements, light, group records, all coarser steps and the 4 KB far record [m, newer files]. A 4 means the far record alone.

| Zone | 0.5 m | 1 m | 2 m | 4 m | 8 m | 16 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Village | 4,002 | 1,580 | 529 | 130 | 23 | 4 |
| Sky Reach | 11,734 | 4,432 | 1,637 | 667 | 122 | 19 |
| Glowfen | 895 | 563 | 249 | 76 | 18 | 4 |
| Nalati | 8,780 | 2,586 | 842 | 316 | 52 | 4 |
| Brasscap | 8,071 | 2,705 | 757 | 175 | 34 | 4 |
| Pine Hollow | 3,822 | 2,743 | 1,031 | 649 | 96 | 21 |
| Mossgate | 5,857 | 2,460 | 738 | 225 | 37 | 4 |
| Signal Dunes | 5,958 | 2,143 | 664 | 151 | 31 | 4 |
| Cratefall | 9,397 | 3,645 | 1,209 | 487 | 115 | 23 |
| Driftwood | 4,449 | 2,127 | 696 | 185 | 80 | 31 |
| **Mean** | 6,296 | 2,498 | 835 | 306 | 61 | 12 |

| Ring | Step | Pixels near / far | Zones in it | MB |
| --- | ---: | ---: | ---: | ---: |
| 0.5 to 1 km | 2 m | 7.7 / 3.9 | 7.5 | 6 |
| 1 to 2 km | 4 m | 7.7 / 3.9 | 30 | 9 |
| 2 to 4 km | 8 m | 7.7 / 3.9 | 119 | 7 |
| 4 to 8 km | 16 m | 7.7 / 3.9 | 477 | 6 |
| **All** | | | 634 | **28** |

- Pixels are for 2,234 rows at 60 degrees. They are the rule's error: shapes joined far away really stray 1.2 to 1.5 times as far at 8 m, and 3 to 4 times at 16 m in Sky Reach, Cratefall and Pine Hollow [m].
- Twice as sharp (3.9 pixels near) costs 106 MB, twice as coarse 11 MB [r].
- **One number for all.** If the budget is short, every ring gets coarser by the same factor. Never the dearest zone first: the eye sees error in pixels, and one coarse zone among fine ones shows its border.
- **Ten Sky Reaches side by side: 34 MB instead of 28.** Nothing has to give in a budget of 64. A world of only Sky Reaches: 54 MB. On the older files these were 59 and 108, so the cook decides this, not the streamer.
- So **the cook refuses** a zone that takes far more than others at a step; the limits are in 8.5.
- What fills the zones that are dear: in Sky Reach, Cratefall and Driftwood their own land. In Pine Hollow at 4 m it is 329 KB of land, 150 of leaves and 163 of models, trees that aren't joined yet.

### 2.4 Points as fine as the step needs, and no finer

Today a place is stored to 3.9 mm (models: 0.2 to 0.7 mm) at every step, also where the shape is 8 m wrong.

- **Places** are rounded to 1/16 of the error their step may have, the finest to 1/1024 m. The mean error this adds is 1 to 7% of the step's, by zone [m]; no axis moves by more than 1/32 of it.
- **Borders** keep the bits of the finest group that can stand beside them, so both sides round alike. The lines at 250 and 281.25 m aren't rounded at all.
- **Light is finished** from the 1/2 m step on: sun, sky and glow are multiplied into the colour. The base of a group holds no normal, light, uv or author's values any more. The 1/4 m step holds both.
- **The near part** gives them back where they can be seen. Of 21.6 million triangles from 1/2 m on, 10.8 million can be drawn within 240 m, because big plain shapes have no finer form [m]. Their live data is a piece of its own, loaded only there: 63 MB on the line, 101 on the card [m]. If it is late, one sees finished light. The ladder never needs it.
- **Aims are points of the parents**, named by number, and not copied into every cluster.
- Normals 7 bits an axis: 0.6 degrees off on average, 1.9 at worst [m]. Colours 6 bits a channel, light 5.

### 2.5 Whole approaches compared

| Approach | Gain | Why, or why not |
| --- | --- | --- |
| **Fit points to the step** | 1.7 x | chosen; looks not yet seen |
| **Finish light far away** | 1.15 x | chosen; the ladder gains most |
| **Hold only what shows** | 5 x on the card | chosen; biggest win |
| Entropy coder | 1.4 x more | later, if the line is short |
| Run zones' programs in the page | 200 x | not in flight, see below |
| Small pieces stored once | 1.05 x | late or never |
| Sharing between zones | about 1 x | 1 to 2% of tiles; shapes [b] |
| Coarse mesh + displacement | none proven | fits ground, not what we have |
| Far views as pictures | for the ground only | chosen there, 4 to 16 KB |
| Far views as small cubes | maybe 3 x in the ladder | open, see below |

- **Programs.** The TypeScript of twelve zones is 3.7 MB packed, against 764 MB of files [m]. It is the only way to 100 times. But a zone must run, then be simplified, proved and baked; the cook takes minutes on a fast Mac, and a flight crosses a zone in 1.1 s. It could make sense for one zone you stay in, or on the server. Not timed [b].
- **Pieces once** [m, points compared one by one and corrected to the bit]: Sky Reach saves 2.2 of 17.3 MB, Cratefall 1.3 of 7.4, Signal Dunes 1.9 of 11.1. A later use still costs about 19 bytes, and uv and colours don't repeat.
- **Displacement** [b]: most of our triangles are planks, beams, leaves and rocks. A coarse mesh with a height map can't hold their edges, and the ground alone is a small part.
- **Cubes** (sparse voxels) for the outer rings: cells of 8 m are 4 m wrong, and a zone has perhaps 15,000 at its surface. At 4 to 6 bytes that is 60 to 90 KB against the 306 KB of our 4 m step [b]. It needs its own way of drawing and a blend into triangles. The best open idea for the ladder; not tested.
- For comparison, places and connectivity alone take 3.1 to 3.7 bytes a triangle in AMD's DGF (gpuopen.com/download/DGF.pdf). Ours takes 8.6 with colour, light, uv, normals and the morph.

### 2.6 The rest

- **Textures (100 MB).** AVIF at quality 65 takes 0.4 to 1.7 bits a texel at 35 to 42 dB for most, up to 3.7 for relief and metal, against 8 in memory [m, a quarter of the pictures of six zones]. All: 17 to 25 MB [r]. The browser unpacks AVIF; a worker or the card must then make ASTC. That encoder is the work, and its quality is open.
- **Solid shapes (35.5 MB).** 6.95 million triangles of land at 4.6 bytes [m]. Larger zstd frames gain 2% [m]. Rounded like the points above, without look: about 13 MB [r].
- **Tables (16.9 MB).** Stored by column as differences: 4.2 MB [m]. `PTAB` (7.5 MB) goes with the pages.
- **Triangle list:** 4 bytes each instead of 20, as `big-streaming-opus.md` 2.9 has it.
- **Corners.** The card keeps every corner it hands on until the picture is done. We hand on 144 bytes. A page with the scene has 1,373 MB "unmapped" in the graphics process, without it 23 [m, by the lane that weighs]. 4.7 million triangles x 3 x 160 bytes x 0.6 facing us is 1.36 GB [r]. That fits, but it isn't proof. Handing on two numbers (cluster and triangle) and fetching the look per pixel would make it about 100 MB [r]. A first try in the engine with 48 to 50 bytes a corner, one Chrome for each on a busy Mac, took 113 to 868 MB less in five of six places and 227 more at rest [m, by the lane that weighs]. The process swings by hundreds of MB in a still picture, and only 8 of 117 pipelines can be lean so far. So it is a hint, not proof.
- **The canvas.** Writing it from a compute shader costs 250 MB more than drawing to it [m]. Always draw.

## 3. The budget

Memory in MB, nine zones, 3456 x 2234. "Cheap" is steps 1 to 3 of section 6.

| | Today | Cheap | All |
| --- | ---: | ---: | ---: |
| Chrome, device, canvas [m] | 555 | 555 | 555 |
| Targets | 103 | 103 | 103 |
| Shapes | 805 | 268 | 150 |
| Texture tiles | 268 | 64 | 64 |
| Triangle list | 164 | 32 | 32 |
| Plants and parts (not looked at) | 92 | 92 | 92 |
| Corners handed on [r, unproven] | 1,370 | 460 | 100 |
| Page and workers [r] | 1,160 | 200 | 100 |
| No explanation yet | 400 | 400 | 0 to 400 |
| **Sum** | **4,900** | **2,200** | **1,200 to 1,600** |

A smaller Mac, everything done, 1728 x 1117: Chrome 480 [m], targets 26, shapes 80, tiles 32, list 16, plants and parts 92, corners 50, page 100: **about 880 MB** [r].

Bytes of ten zones in MB, older files:

| | Today | Cheap | All | With coder |
| --- | ---: | ---: | ---: | ---: |
| Shapes | 589 | 390 [r] | 299 [m] | 208 [r] |
| Placements | 16 | 16 | 8 [r] | 8 |
| Textures | 100 | 100 | 20 [r] | 20 |
| Solid shapes | 36 | 36 | 13 [r] | 13 |
| Tables, plants, rest | 23 | 23 | 11 [m] | 11 |
| **Sum** | **764** | **565** | **351** | **260** |

## 4. What was measured, and how to repeat it

The Mac was busy all the time: load average 155 at first, 30 to 75 later. Sizes don't care. Speeds are the thread's own working time, best of five in WebAssembly, and may still be 1.5 times too slow. Programs lie in the scratchpad under `big/opus-size`; `env.sh` sets the paths, `size/src/bin` has one file per question.

**Shapes of each zone** (MB, older files, without placements; base + near part) [m]:

| Zone | File | Line form | Coder, base | Card form |
| --- | ---: | ---: | ---: | ---: |
| Village | 31.3 | 13.8 + 0.9 | 9.6 | 25.0 + 1.5 |
| Sky Reach | 142.6 | 51.6 + 20.2 | 36.9 | 82.5 + 29.6 |
| Glowfen | 4.5 | 2.3 + 0.1 | 1.3 | 4.2 + 0.2 |
| Nalati | 53.1 | 24.4 + 1.7 | 16.5 | 40.6 + 3.0 |
| Brasscap | 75.7 | 29.6 + 11.6 | 19.8 | 48.7 + 19.4 |
| Pine Hollow | 19.1 | 8.1 + 1.2 | 5.4 | 13.9 + 2.7 |
| Mossgate | 32.4 | 14.7 + 2.0 | 10.4 | 23.2 + 2.8 |
| Signal Dunes | 60.3 | 26.1 + 4.6 | 18.7 | 43.3 + 7.2 |
| Cratefall | 69.7 | 26.4 + 10.4 | 20.1 | 46.8 + 17.5 |
| Driftwood | 100.2 | 39.1 + 10.7 | 25.7 | 64.8 + 17.0 |
| **All** | **589.1** | **236.1 + 63.1** | **164.4** | **392.8 + 100.8** |

34.8 million triangles. All three forms of the base were unpacked again and compared with what went in: equal in every group, except that
the card form may set a colour one step of 63 aside (1 to 16% of corners). `plain --lit`, `pack --lit`, `bits`. The near part's sizes come from the same writers (`nearpart`), but were not read back.

The newer files have 30.5 million triangles: base 206 MB in line form, 216 with each group in a frame of its own, 347 in card form [m].

**Unpacking on one core** [m]:

| | Triangles a second | Card form made |
| --- | ---: | ---: |
| Line form to points, native | 14 million | |
| Line form to card form, WebAssembly | 3.0 to 5.3 million | 35 to 39 MB/s |
| Coder to points, native | 0.6 million | |
| Coder to card form, WebAssembly | 0.65 to 1.2 million | 7 to 9 MB/s |

- A mean zone (3.5 million triangles, all steps) takes one worker about 1.1 s in line form, 1.3 with near parts [r], and 5 s with the coder. In WebAssembly a third of it is zstd, half is my writer of the card form, which nobody has tuned.
- zstd over the card form, to save that writing: 20.3 MB for the village against 14.6. Turned down.
- The coder saves 7 MB a zone. At 50 Mbit/s that is 1.2 s less waiting for 4 s more work.

**Turning and stepping out** [m, a simulation on the processor with the real shapes, real sizes and a real depth picture; finer data comes 4 pictures late; ladder at 27 pixels, 6.8 in and beside the view; pool 150 MB]:

| Camera | Held at most | Too coarse, mean / worst | Longest |
| --- | ---: | ---: | ---: |
| Village, 2 m, 360 degrees/s | 97, 111 MB | 0.6, 1.2 / 3.4% | 16 |
| The same, 12 pictures late | 89 MB | 2.5 / 6.0% | 27 |
| 400 m up, 180 degrees/s | 150 MB | 1.5 / 3.3% | 22 |
| Cratefall, 10 m aside at once | 39 to 59 MB | 0 to 1.4 / 6.1% | 4 |
| 400 m up, flying 500 m/s | 129 MB | 1.0 / 2.5% | 10 |
| Village turn, 1728 x 1117 | 48 MB | 1.0 / 3.9% | 8 |
| 400 m turn, 1728 x 1117 | 77 MB | 0.8 / 2.4% | 6 |

- "Too coarse" is the part of the picture past the 1.7 pixels that the engine allows. "Longest" is how many pictures in a row more than 1% of it was. **Never a hole, and never over 4 times the limit** (6.8 pixels) in any picture.
- Cratefall: eight places, each time 10 m to the side from one picture to the next, far worse than walking out from behind a wall. Seven showed 0.4% or less. The eighth had 6.1% too coarse for 4 pictures, 0.9% for 4 more, then nothing.
- Older files, without near parts: they add up to 10 MB near the ground [r]. The ladder of 2.3 is finer than the one here and adds about 15.
- 41 to 145 MB/s came in while turning, 24 in flight. From the store that is a copy; from the network it is out of reach.
- Textures aren't in the simulation. It knows what shows at once. In the engine that answer comes from the card 1 to 3 pictures later, which is inside the 4.

**Empty Chrome** [m, `tab/floor.ts`, whole browser, after 5 s]: device only 452 MB, canvas cleared 555, drawn 554, written by a compute shader 809. About 200 MB of each are "unmapped (graphics)" and come with the device.

## 5. What it costs, and what could go wrong

| Risk | The test that shows it early |
| --- | --- |
| **Nobody has seen the new points yet** | step 2: same views, old and new |
| Bands in finished light, 6 bits a channel | dusk and fog in Pine Hollow |
| The seam between 1/4 m (live light) and 1/2 m | a slow walk over 240 m |
| Reading bits in the vertex shader is slow | early: one zone, card timer |
| Rounded borders open somewhere | `cook check` on rounded files |
| A cluster lacks its near part | flat light at your feet; count them |
| A moving sun: finished light can't follow | ask before step 4 |
| Runs of 6 KB split the memory | replay of an hour's flight |

- **Borders are right by how they are made, not by proof.** `cook check` could not run on my files, since full pages have no room for the new aims. The cook must round first, and then prove.
- **Reading bits.** A corner takes about 30 reads of 4 bytes instead of 5 [r], twice while it morphs. I have not timed it on the card. If it is too slow, a compute pass writes the groups that show into plain points once, about 50 MB more [r].
- **The aims are too cheap in my sums.** I count a number in the group's own list. A direct address takes up to 16 bits: up to 35 MB more over all ten card forms, or 9% [r].
- A shiny thing beyond 240 m loses its shine. It already fades to baked light between 160 and 240 m today.

## 6. The build order

Each step makes the live page better alone.

| Step | Where | Pass mark |
| --- | --- | --- |
| 1. Corners hand on little | shaders | "unmapped" under 500 MB |
| 2. Points fit the step, old pages | cook | shapes a third smaller, proof |
| 3. What shows orders the finest | streamer | pool 268 MB, no hole on turns |
| 4. New files by group | format, cook | 299 MB of shapes, proof passes |
| 5. Card form in runs | client, shaders | 150 MB, no slower than now |
| 6. Ladder and ground pictures | cook, streamer | 64 MB all round, 8 km |
| 7. Tables by column, solid shapes | format, cook | 49 to 24 MB |
| 8. Textures as AVIF | cook, client | 100 to 25 MB, looks equal |
| 9. Entropy coder | format | only if lines need it |

- 1 could be the biggest win for the least work, but the first try is only a hint (2.6). Measure it steadily before building on it: 30 s still, lowest, middle and highest, several fresh Chromes each. If it fails, the page stays about 1.3 GB larger than the table says. 2 needs no new reader: the same page format with rounder numbers simply packs better. With live light everywhere my line form takes 341 MB [m]; old pages also copy aims, so I expect about 390 [r].
- 4 changes the files for good, so 2 comes first: it shows the looks before the format is cast.
- **Thrown away:** the 16 KB page and its slots, near pages as pages of their own, `PTAB`, `SEGS`, aims copied into clusters, live light from the 1/2 m step on. **Kept:** clusters, groups, the tree, both rules of what is drawn, the morph, the far record, zstd.

## 7. Looked at and turned down

- Stronger zstd on today's pages: under 1%.
- A prediction from the coarser step for the line form: helps only the coder (307 to 242 MB there), and binds the order of unpacking.
- No morph: saves 11%, and brings back popping.
- Neural shapes and splats: no proof of borders, no solid shapes, and dear for each pixel. Read about, not tested.
- Unpacking the line form on the card: zstd doesn't run well there, and arrival happens once.
- A cap in bytes per zone in the streamer: makes the richest zones the ugliest, with a border you can see.

## 8. The contract: the one change of the files

For whoever builds it. Little-endian, 4-byte alignment. "Bits" are filled from the low end of each u32. The prototypes are `size/src/bits.rs` (card) and `size/src/plain.rs` (line); where this text adds something they lack, it says **new**.

### 8.1 Points, the same in both forms

Step t has the error e = 2^(t+1) / 64 m. T3 is 1/4 m, T4 is 1/2 m.

| Value | Steps | Stored |
| --- | --- | --- |
| Place | all | i32 x 3, in units of e / 16, never finer than 1/1024 m |
| Place, extra bits | borders | `fb` bits an axis below the unit |
| Aim | all with parents | place and look of a point of a parent |
| Normal | T0 to T3 | 2 x 7 bits, octahedral |
| Colour, baked | T0 to T2, no own shader | 4 x 6 bits |
| Colour, author's shader | T0 to T3 | 4 channels, square root x 255 |
| Extra values | T0 to T3 | 4 x 10 bits over the group's range |
| Light: sun, sky | T0 to T3 | 2 x 5 bits |
| **Finished light** | T3 and up | 3 x 6 bits, `sqrt(v / (1 + v)) x 63` |
| How much is ground | T3 and up | 0 to 30 in `u` |
| uv | T0 to T3 | in steps the size of the point's error |
| All of T0 to T3's live values | T4 and up | in the **near part** |

- `v` is colour x (sun x cosine x sun's share + sky x sky's share) / pi + glow, as `shade.wgsl` has it, times the exposure, **before fog**. Take it from the shader, not from my `reduce.rs`: that copy was made by hand and never compared in a picture. Fog, haze and the far colour stay in the shader. A cluster that is `UNLIT` is `v` = colour x glow.
- **T3 holds both**, and so does every cluster with a near part. Both blend from live to finished between 160 and 240 m, as today; on a smaller canvas these distances shrink with K.
- **Who gets a near part:** from T4 up, each cluster that can be drawn within 240 m: `source` is none, or the source's error x 1000.5 is under 240. So wherever a fine point morphs within 240 m, its aim has live values too. This matters: 40% of the groups below T3 have a parent from T4 up [m]. The proof compares normals exactly there, on both sides, and nowhere else.
- **Rounding comes before the proof.** Order in the cook: simplify, choose what stays, round, drop triangles of no area, then measure `own_error` with the rounding in it, then prove. The largest rounding is 1/32 of e an axis.
- **Border rule.** A place used by several groups of which none is above another keeps the finest unit among them; it may only get coarser one step later, inside the coarser form. On the lines at 250 and 281.25 m the place keeps every bit it has.

### 8.2 Card form of a group: one run of whole KB

First the rows, then the words of each cluster. Today's `Cluster` of 64 bytes becomes a row of 36:

| Word | Bits |
| ---: | --- |
| 0 | points 7, triangles 7, bits of x, y, z 3 x 5, bits of a corner 3 |
| 1 to 3 | lowest x, y, z of the cluster, i32 in the step's unit |
| 4 | group 16, source 16 (65,535: none), numbers in the zone |
| 5 | material 16, flags 16 |
| 6 | ball: centre in the box 3 x 8, radius 8 (rounded up) |
| 7 | cone 3 x 8, `fb` 4, spare 4 |
| 8 | **new:** place of its words in the run 16, parts 8, log2 of unit 8 |

"Parts" says which parts follow, one bit each in the order below. The prototype keeps word 8's content in 4 and 6; the row costs 3 MB more over all ten zones than my sums [r]. The ball must enclose the cluster at every weight of the morph, as `Cluster::center` does now.

A cluster's words: one head per part, in this order, then the bits.

| Part | Numbers | Head |
| --- | ---: | --- |
| normal, light, uv, aim | 2, 2, 2, 1 | kind, widths, lowest values |
| colour or finished light | 4 | the same, or a line of colours |
| author's colour; extra values | 4; 4 | the same |

- The order is normal, colour, light, uv, aim, author's colour, extra.
- **Head word:** kind 2 bits, then 4 widths of 5 bits. Kind 0: two words with the lowest value of each number follow (i16 x 4; uv: i32 x 2), and each point has its differences. Kind 1, a palette: 5 bits width of the index, bit 21 for wide entries of 4 x 16 bits, 10 bits count; the entries follow, and each point has an index. Kind 2, colour only: two colours follow, and each point has 4 bits for its place between them, `(a (15 - t) + b t + 7) / 15`. The cook takes the smallest, and kind 2 only if no channel ends more than one step off.
- **Bits:** corners (3 a triangle), places, then if `fb` > 0 one bit a point and the extra bits of the points that have it, then the parts. Points of one part lie side by side, so a corner finds its value by multiplying. The extra bits need a count of ones before the point: at most two words, `countOneBits`.
- **The aim, new:** 16 bits: parent 3, cluster in it 7, point 6. The shader finds the parent's run by the group's record. The cook splits a group of over 128 clusters; today there are 4 in 57,345 [m]. The parent is always there, by the rule. A point that doesn't move has no aim: all ones.
- **Triangle list:** cluster 17 bits, triangle 7, as in `big-streaming-opus.md` 2.9.
- **Memory:** runs of whole KB from one buffer of 150 MB, a free list by size. Groups take 6 KB in the middle, 9 at 90%, 21 at 99%, 63 at most [r].

### 8.3 Line form of a group: one zstd frame

A frame holds **one** group; one alone costs 6% more than four together [m, village], and buys that any group can be fetched and kept by itself.

| Part, in this order | Bytes |
| --- | --- |
| Head: clusters u16, parents u8, children u8, textures u8, spare | 8 |
| Parents, then children: group numbers in the zone | 2 each |
| Textures: number u16, finest mip that can show u8, spare | 4 each |
| Cluster: points, triangles, material u16, source, step + bits | 6 each |
| **New:** flags u16, ball 4, cone 3, spare 1 | 10 each |
| Corners: how far below the next new point | 1 each |
| 26 columns of numbers, one after the other | see below |

- `source` is a place in the list of children, plus 1. "Step and bits": step 5, has near data 1, has uv 1, has aims 1.
- **Columns:** place 3, extra bits 3, `fb`, normal 2, colour 4, light 2, uv 2, aim, near data 8. Each number is the difference from the point before, across clusters, zigzag. A column starts with a byte that says how many bytes a number takes (0 to 4); then come all lowest bytes, all second ones, and so on. A column of zeros is one byte.
- **Near part, new:** a frame of its own with the same columns, places and aims left out, for those clusters only. In the head: their numbers in the group, u8 each. On the card it is a run of its own: one u32 a cluster of the group (where its words start, 0: none), then the parts normal, light, uv, author's colour, extra.
- Points are in the order in which triangles first use them. The cook orders triangles so that neighbours follow each other (`brick::order`).
- Check: the first 8 bytes of the sha256 of the frame, in the group's record. The reader never trusts a number: every count is checked before a write.

### 8.4 The group's record, and the file

One record of 32 bytes a group, all of a zone's at once, stored by column as differences, then zstd:

| Field | Bytes |
| --- | ---: |
| Ball around it and all that is finer | 16 |
| Error; own error (f16, rounded up) | 4 + 2 |
| Step, flags (as `group_flags`) | 1 + 1 |
| Place in the file, in 16 bytes; the near part follows at once | 4 |
| Length on the line in 16 bytes; on the card in KB, up to 255 | 2 + 1 |
| Clusters (up to 255) | 1 |

- A second column gives the near part's two lengths (2 + 1), 0 if there is none. The checks (8 bytes for each part) stand in columns of their own.
- **Links** to other zones and to a zone's parts are those of `big-streaming-opus.md` 2.6, 40 bytes each. Inside a zone the record is the link.
- Groups lie coarse first; within a step along a Hilbert curve over x and z, so that neighbours come in one request.
- Placements are groups as today (`BATCH`), 16 bytes each on the card: place 3 x 16 bits in the group's box, turn 3 x 16, size 16, rank 16. **New**, my sums use that size but no prototype writes it. Uneven sizes need 4 bytes more.

### 8.5 Ladder and ground pictures

| Ring | Step | Cook refuses a zone over | Picture of the ground |
| --- | ---: | ---: | --- |
| 0.5 to 1 km | 2 m | 2,000 KB | none, points carry it |
| 1 to 2 km | 4 m | 800 KB | none |
| 2 to 4 km | 8 m | 160 KB | 256 x 256, 16 KB |
| 4 to 8 km | 16 m | 32 KB | 128 x 128, 4 KB |

- The limits are 2.5 times today's mean, in card form with all coarser steps. All ten zones pass; Driftwood (31 KB at 16 m) and Sky Reach (1,637 at 2 m) are closest.
- Pictures are ASTC 8 x 8, 2 bits a texel, one layer a zone and no gutter. A texel is 2.2 or 4.4 m, about 2 pixels at each ring's near edge. Both rings: 4 MB [r], instead of 96 KB a zone. **How ASTC looks at 2 bits here is not tested**; 4 x 4 blocks would cost 15 MB.
- Beyond 8 km the far record of nodes takes over, as in `big-streaming-opus.md` 2.6.

### 8.6 Which crate, in which order

| | Crate | What changes | Done when |
| ---: | --- | --- | --- |
| 1 | `format` | both forms, writer, reader, tests | every group equal |
| 2 | `cook` | rounding, aims, light, order, limits | `cook check` passes |
| 3 | `stream` | groups by bytes, ladder, one number | replay: no hole |
| 4 | `client` | line to card form, store, runs | second start unpacks 0 |
| 5 | `gpu` | cull rows, read bits, 4-byte list | same picture, same time |

- `format` keeps the reader of old files until all ten zones are cooked anew. The new kind gets a new number in the header, so an old page refuses it by name.
- In `format`, the writer of the card form is shared: the cook uses it for its limits, the client on arrival. So both always count the same bytes.
- **Before 2 is finished, do a small 5:** one zone in card form, timed on the card. It is the only part that could still turn the design over.
