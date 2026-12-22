# The whole world in 250 MB on disk

2026-12-22. Marks: **[m]** measured here on the real files, **[r]** reckoned from measured numbers,
**[g]** guessed. MB are millions of bytes. A step is the error in metres that a group of clusters
stands for: 1/32 m, then doubling. "Ten zones" are the ten kinds with solid shapes.

## 1. The answer

1. **The 2.5 GB were mostly padding and unpacking**: 948 MB of near pages held 56 MB of content [m].
   That is decided and being built: each piece packed alone, the player's disk a cache.
2. **All ten zones, complete: about 295 MB** with what I measured and believe nobody sees [m, r]. Two of those losses still need a look at pictures.
3. **250 MB is not reached yet.** Two more steps, which I only reckoned, lead to about 267. The last
   17 have to come from the far steps, which hold more triangles than the cook's own rule allows.
4. **A fixed budget of 250 MB works for a world of any size**, because a place needs about 110 MB [r].
   What is on disk is then the last places, not the world.
5. **The smallest zone is its program:** about 81 MB for all ten with their pictures and models [r], and
   10 KB for Glowfen [m]. A visitor can't use it: the village takes 4 minutes of processor time to cook [m].
6. **What stays is what the authors made.** 56% of the triangles are the authors' own [m], and
   three ways to store them less often all brought little (section 4).

## 2. Where the megabytes were

The ten zones as cooked on the morning of 2026-12-22 [m]:

| MB | Packed | As pages of 16 KiB |
| --- | ---: | ---: |
| Land up to 1/4 m | 86 | 231 |
| Land 1/2 m | 130 | 348 |
| Land 1 m and coarser | 97 | 257 |
| Models | 151 | 411 |
| Near pages (live values) | 56 | 948 |
| Placements | 10 | 81 |
| Textures, finest size | 73 | 188 |
| Textures, smaller sizes | 27 | 85 |
| Solid shapes | 36 | 130 |
| Tables, plants, the rest | 22 | 22 |
| **Together** | **688** | **2,701** |

**What was plainly wasteful:**

- **Empty ends of pages:** 803 MB of the 2,701 are zeros: 508 in near pages, 226 in shape pages, 69 in
  placements [m].
- **Digits nobody sees:** places finer than the step's error, and light, normal and texture place kept
  apart where only their product shows. The new file form drops them.
- **Not wasteful, against my own expectation:** byte-equal pages are under 1%, equal texture tiles 7%.
  Copies merged into the land are 5% of all triangles [m].

**The new file form with zstd 19**, which others are building, is my starting point. All ten zones in it are
**532 MB** [m]: shapes 363, textures 114, solid shapes 37, placements 8, the rest 10. Shapes fell from 520.
Textures rose from 100, because each tile is now packed alone. (Driftwood is a trial cook.)

## 3. The steps, with the sum after each

| Step | Saves | Leaves | |
| --- | ---: | ---: | --- |
| New form, zstd 19 | | 532 | m |
| 1. Coder with fixed tables | 119 | 413 | m |
| 2. Textures as AVIF, at most 1 dB worse | 78 | 335 | m, r |
| 3. Solid shapes with the same coder | 11 | 323 | m |
| 4. Places on 1/512 m, looks one step off | 19 | 304 | m, r |
| 5. Placements by column: the new form has it | 0 | 304 | m |
| 6. No live values for stand-ins | 9 | 295 | m, r |
| 7. Solid shapes taken from the drawn ones | 22 | 273 | r |
| 8. Very clean pictures only to 38 dB | 6 | 267 | r |
| 9. Far steps with 30% fewer triangles | 16 | 251 | **g** |

"m, r" means partly measured, and the rest scaled from it. Take the steps in this order: the first
three lose nothing that shows and bring 208 of the 281 MB. Steps 1 and 3 are written and tested.

What the 295 MB after step 6 consist of: shapes 216, textures 36, solid shapes 25, placements 8, the
rest 10.

### Step 1: a coder whose tables are not in the pieces

A piece must open alone, so zstd meets every group knowing nothing. But all groups are alike. So the
tables of how often each number occurs are made once, for all zones, and stand outside the pieces.

- **What is stored** is how far each number is from a guess: a corner from the parallelogram beside it,
  a normal from the faces round it, a texture place from the flat picture going on, a colour from its
  neighbours or from the last 48 colours of the group.
- **16 sets of tables** for each of ten kinds of numbers. A group names one set for each kind, in 5 bytes.
  All sets together are 49 KB packed and take about 9 MB of memory, once.
- **Checked:** all 75,538 pieces of the ten zones, solid ones too, were written and read back equal [m]. They
  also come out the same in WebAssembly as on the Mac [m]. My trial had used a logarithm in a guess, which
  may differ in its last bit from machine to machine; that is gone.

| Ten zones, MB [m] | zstd 19 | Fixed tables |
| --- | ---: | ---: |
| Base | 296.7 | 200.8 |
| Near parts | 66.7 | 43.5 |
| Together | 363.3 | 244.3 |

| Zone, MB [m] | zstd 19 | Fixed tables | With step 4 |
| --- | ---: | ---: | ---: |
| Village | 21.7 | 14.8 | 13.1 |
| Sky Reach | 84.6 | 56.0 | 51.6 |
| Glowfen | 3.0 | 2.0 | 1.8 |
| Nalati | 28.4 | 19.0 | 17.6 |
| Brasscap | 51.9 | 33.8 | 31.2 |
| Pine Hollow | 12.2 | 9.2 | 8.7 |
| Mossgate | 22.0 | 14.2 | 12.8 |
| Signal Dunes | 38.7 | 25.8 | 24.2 |
| Cratefall | 47.9 | 33.1 | 30.6 |
| Driftwood | 53.0 | 37.0 | |

**Zones it has never seen.** I trained on eight zones and packed the ninth: Glowfen came out 1% larger,
Sky Reach 3%, Pine Hollow 4% [m]. Driftwood was in no training at all and
shrank by 30%, like the others. So one set of tables can serve every zone, also later ones.

**Speed, and it misses the goal.** One worker in WebAssembly, in Node on a busy Mac [m]:

| From packed to | Triangles a second | Card form |
| --- | ---: | ---: |
| The group in memory | 3.5 million | |
| Checked, in card form | 1.5 million | 26 MB/s |

- 24 MB of card form take about **230 ms with four workers** [r], where the goal was 60. More than half
  of it, 130 ms, is checking and writing the card form. It would be there with any packer. If the 24 MB
  are today's pages, which hold fewer triangles, it is about 100 ms [r].
- The Mac was very busy, so I counted processor time and took the best of eight runs.
- **On a quick turn** the coarser shape stands about 0.2 s longer. There is no hole: a group is drawn only
  when its coarser one is there.
- **In flight** it is enough: at 100 m/s a flight needs about 4 MB of packed data a second [r], roughly
  0.8 million triangles, or half of one worker.
- The writer of the card form is the first thing to make faster. The coder's own 100 ms can shrink too:
  nothing in it was tuned.

### Step 2: textures

The finest size of all pictures is 132.8 million texels. The player's machine opens the AVIF and makes
the ASTC blocks that the card reads; smaller sizes are made there too [m, but for the last line]:

| Finest size, all ten zones | MB |
| --- | ---: |
| ASTC blocks with zstd, a picture at a time | 65.6 |
| **A:** at most 1 dB worse than today, or over 42 dB | 35.5 |
| **B:** at most 3 dB worse, or over 38 dB | 17.1 |
| Without any loss | 111.2 |
| A, but 38 dB for pictures that are over 41 dB today (r) | 29 |

- Both were compared after the ASTC blocks, so today's own loss is in the numbers.
- **I looked at five pictures** at double size beside their source: A can't be told from today.
- **B shows.** The normal map of pine bark loses its fine grain, and the boughs of Pine Hollow blur. But
  ground and flagstones, which are very clean today, look the same at 38 dB. That is step 8.
- **Making the blocks:** 7 to 16 million texels a second with two threads, native [m]. A picture of
  1024 x 1024 takes about 0.1 s. Not measured in the browser.
- **Pine Hollow** gains most: 41 MB of tiles become 11 [m].
- A picture is now one piece. A far view needs a small copy first: about 1 MB in all [g], in the sum.

### Steps 3 and 7: what is solid

- **Today** 36 MB: 34 for 7.5 million triangles, the rest for copies.
- **Same coder:** 34.3 MB become 23.0, plus 2.3 for the copies, read back equal and in the same leaves [m]. A
  grid twice as coarse would save another 7%, four times as coarse 15% [m, in a trial].
- **Better: don't store them.** The solid shape is the drawn one, made simpler to within 8 cm. Near the
  player, the drawn groups are there anyway, and their error is smaller. So a worker can build the boxes
  for hits from the drawn groups within some 30 m [g]. A cluster needs a few bits: solid or not, which kind
  of surface, one side or both.
- **What it needs first:** a rule for what is hit before the fine groups are there (the coarser ones), and
  another look at trunks, whose solid shape comes from the author. Not built, so the 22 MB are [r].

### Step 4: small losses

| Loss | Largest change | Saves, nine zones [m] |
| --- | --- | ---: |
| Places on 1/512 m, not 1/1024 | 1 mm an axis: 0.6 pixels from 1.7 m | 3.4 |
| All four together | see below | 16.3 |

- **Pixels** are at 1,000 pixels to the unit of view, the measure the engine's rule for detail uses.
- **Looks:** the writer may take a guess that is one step off. Baked colours and finished light: 1 of 63.
  Authors' colours: 2 of 255. Normals: 1 of 63, about 1.3 degrees.
- **Not looked at in pictures.** Smooth walls in low light are the place to look for steps in colour, and
  polished floors for the normals. If one shows, drop that one alone.

### Step 6: live values only where they are needed

From half a metre of error on, a group has finished light, and its live values lie in a near part for
when one is closer than 240 m.

- **Most of it must stay.** At the 1/2 m step 63% of the triangles are the authors' own, with nothing
  finer [m]. A plain wall appears there first, since nothing between was worth storing. One stands right
  before it, so it needs normal, texture and the author's shader.
- **Stand-ins can do without:** the coarser forms of something finer. That saves 7.4 MB in nine zones [m].
- **What shows:** at full detail the first of them come in from about 66 m [r]. From there on their
  shaders and shine fade out, not from 160 m. The change has to hang on the group's own change of shape,
  so that no line shows.
- **With land detail at half** they come in from about 33 m [r]. There it would show on anything that
  moves or glows. So keep these parts as long as the land's detail may go below about 0.8.

### Step 9: the far steps

This is where the last megabytes are, and it is the least certain. The cook has a rule for how many
triangles can be seen at a step: 160,000 divided by the square of the error.

- **It is missed by far:** at the 1 m step 1.7 to 10.7 times that number stand in nine zones, at 2 m 1.4 to
  18 times [m]. Only Glowfen keeps to it, at 1 m.
- **Why:** 44 to 48% of the places at these steps are on the rim of their group, where nothing may move. And
  at 1 m 26% of the triangles are in loose pieces of at most 12, which can't become simpler, only go [m].
- **What to try:** larger groups at these steps; pieces up to the size of the error go, and the ones that
  stay grow by as much, so that a field of small things doesn't thin out. Leaves are already done so.
- **What it can bring:** coarser forms from 1/2 m up are about 54 of the 216 MB [r]. 30% fewer is 16 MB.
  It pays more in flight, where these steps are most of the download. Another lane is measuring it.

## 4. What I tried and would leave

| Idea | Result |
| --- | --- |
| Triangles nobody can see | 0.3 to 2.0% lie wholly inside something [m] |
| A library of repeated pieces | 5 to 19% of triangles, few bytes each [m] |
| 8 sets of tables, not 16 | 1.2% larger [m] |
| Fixed tables for placements | 0.4 of 7.1 MB at most [m] |
| Finer guesses for places | 1% of a group [m] |
| Places on 1/256 m | 1.6 MB more than 1/512 [r], but 2 mm off |

- **Unseen triangles:** village 0.9%, Sky Reach 1.0, Glowfen 1.6, Nalati 0.7, Brasscap 2.0, Pine Hollow
  0.6, Mossgate 1.1, Signal Dunes 0.7, Cratefall 1.2, Driftwood 0.3. The authors build clean.
- **The library:** in the packs, 36% of the loose pieces' triangles repeat another's shape and size. But
  the cook cuts clusters through them, and most repeated pieces are boxes of some 8 triangles. Such a
  box costs about 60 bytes, and saying which box, where and in what colour costs most of that again.
- **A better packer than this one:** at the end each further kind of guess brought 0.2 to 3% of the numbers
  it was for. I take that as near the floor for this content.

## 5. The three numbers

### 5.1 All ten, complete, and a first visit

- **On disk:** 295 MB [m, r], 267 [r] with steps 7 and 8, about 251 if the far steps lose 30% [g].
- **A stand in the village at full detail** took 247 MB in the old files (another lane's count). With steps 1 to 6 it takes about
  **110 MB** [r]: shapes 202 to 93, textures 46 to 16.
- **5 km at 100 m/s** downloaded 489 MB; about 220 [r].
- The first picture needs far less: it comes from the coarse steps, and the rest follows.

### 5.2 A fixed 250 MB for any world

A disk that holds whole zones fills up after ten. As a cache it never does:

| Kept | MB |
| --- | ---: |
| What the present place needs | 110 |
| Steps from 2 m up, of the last 36 zones | 60 |
| Everything else, longest unused goes first | 80 |

- **Why the coarse steps stay longest:** a zone's groups from the 2 m step up are 1.7 MB on average, from
  1 m up 4.3 [m]. They are what one sees of a zone from far away and when one comes back.
- **Flying back** to one of the last three zones or so: nothing is fetched. To one of the last 36: the zone
  stands at once in its 2 m form, right from 2 km on and 4 pixels off at 500 m. The finer steps come
  over the line. Further back: as on a first visit.
- **6,561 different zones** are about 160 GB on the server [r] at 25 MB each. The player's disk doesn't
  notice. What must not grow is the list of what is there: 7 bytes a piece, for held pieces only.
- **Throw away by piece, not by zone**, and never a group before the finer ones that hang on it.

### 5.3 The smallest a zone could be

| Kept | Ten zones | Cost |
| --- | ---: | --- |
| Finished, as in section 3 | 251 to 295 MB | opens in milliseconds |
| Program, pictures, models | 81 MB [r] | minutes a zone |

- The 81 MB are 3.9 of program code with zstd 19 [m], 50 of pictures and models in the zones' folders [m],
  and about 27 that Pine Hollow and Cratefall read from elsewhere [r: files their code names]. The
  village is 42 KB, Glowfen 10 KB [m].
- **Time for the program alone:** Glowfen 1.1 s, village 14 s, Cratefall 77 s [m]. The village then takes
  242 s of processor time to cook [m]. At 100 m/s one crosses a zone in 6 seconds.
- **So not on the visitor's machine.** A half-way form would store the finest step and let the machine make
  the coarser ones. It fails too: far zones would need their finest data first, which is the opposite of
  what a view needs.
- **Where the recipe does pay:** an author who places copies of a model, not merged pieces, stores each
  shape once up to the 1/4 m step. That is a choice in the zone, not in the engine.

## 6. What the file form needs for this

- **A way of packing with fixed tables** (number 3), for bases and near parts. The writer takes the shorter
  of this and zstd for each piece.
- **The tables are built into the reader**: 57 KB. The number of the way of packing is their version, so an
  old reader refuses what it can't read. The page's program grows by 155 KB, 87 with brotli [m].
- **Points in the order of their first use.** Where a cluster can't, the coder says so and still works.
- **A near part opens after its base**, because its guesses come from the shape. Alone it would be about
  a quarter larger [m].
- **Damaged pieces**, with the checksum left out: every cut length is refused. A changed bit gives an error, or
  another group that is good to draw, and never a crash [m]. Only the checksum finds every changed bit.
- **Not final:** the tables. They must be made once more from the final files.

## 7. What is still open

1. Driftwood's final cook.
2. Pictures of step 4, close up, and of step 6 at half detail.
3. The far steps with 30% fewer triangles, with the crack check and pictures.
4. The writer of the card form in WebAssembly: 45 MB a second on one worker is too slow for a quick turn.
5. AVIF and ASTC in the browser: time, and what it does while one flies.
