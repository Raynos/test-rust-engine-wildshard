# Streaming worlds: how the best ones do it, and what we should build

Research date: 22 December 2026. Unreal Engine (World Partition, HLOD,
Nanite, its virtual textures) is covered by another report and is left out.

**How to read the claims.** Plain statements with a link come from the linked
source. "Estimate" marks a number I worked out or chose. "Community" marks
facts found by modders, not published by the studio. The last section lists
what I could not verify.

**What this is for.** First demo: a free-flying camera over the whole
81 x 81 grid (45.6 km a side), from the ground to tens of kilometres up. No
loading, no pop-in, steady frames. Collision and the hoverboard come later.

---

## 1. The short answer

1. **Keep the whole far world in memory, always.** Spider-Man holds a
   low-detail version of its entire city in about 231 MB. For us, everything
   further than 5.6 km fits in **68 MB** (estimate) and matches the
   resolution we draw at. Above 5.6 km up, the camera streams nothing at all.
2. **Use a quadtree of same-size tiles.** Far Cry 5 covers 10 x 10 km with at
   most about 500 tiles loaded. Flight Simulator covers the Earth this way.
3. **Always draw the best tile you already have.** The parent stays loaded
   until all four children are ready. A slow network then gives softer ground,
   never a hole and never a stop.
4. **Make the detail change happen before the swap.** Morph the fine tile
   into the shape, light and colour of its parent as distance grows. When the
   swap comes, the two are identical, so there is nothing to see.
5. **Tie camera speed to height.** Then a dive costs the same bandwidth at
   every height. GTA V slowed its planes for the same reason.
6. **Two browser facts can sink the plan.** Safari still limits pages to
   60 FPS by default, and one report shows an iPhone 17 Pro page killed at
   2,048 MB. See section 6.

---

## 2. What each game does

### 2.1 Marvel's Spider-Man (PS4, 2018): the best-documented case

Source: Elan Ruskin's own slides, GDC, March 2019 [S1]. Insomniac also gave
the tile size and count to the PlayStation Blog in September 2018 [S2].

| Item | Published value |
|---|---|
| Tile | 128 x 128 m; the slides count 700 |
| Loaded at once | About 3 x 3 tiles |
| Top speed | 32 m/s |
| Tile budget, 2015 | 20 MB |
| Tile budget, 2016 | 20 MB first, then 20 MB more |
| Tile budget, April 2018 | 11.75 MB |
| Main-thread streaming cost | About 3 ms of a 33 ms frame |
| Whole-city background | 109 MB of models, 85 MB of textures |
| Small far objects | About 600,000 at 40 bytes each, 24 MB |
| Shapes for those objects | 13.3 MB, always loaded |

- **Speed arithmetic (theirs).** Crossing a tile takes 128 / 32 = 4 s. Five
  new tiles per crossing leaves 0.8 s each. Loading only the three ahead
  leaves 128 / (32 x 3) = 1.33 s each. At 20 MB a tile that needs about
  15 MB/s (my division).
- **Order.** Shape, ground, actors and the smallest textures come first.
  Middle textures follow. The largest load on demand. Shop fronts and small
  props wait until the disc is idle. The rule was "always be streaming".
- **Detail levels.** Full tile, then building "impostors" (simple boxes that
  share one 4K texture per zone), then the always-loaded city. Water towers
  and roof units stay as real shapes because they form the skyline.
- **What broke.** The disc plan reached 66,850 MB, too big for one Blu-ray.
  Copying shared assets beside each tile, to avoid disc seeks, turned 0.91 GB
  into 11.05 GB. They stopped copying anything over 4 MB, anything copied more
  than 400 times, and middle textures. They also gave up on having no load
  screens for interiors.
- **Spider-Man 2 (PS5).** Mike Fitzgerald says open-world streaming data is
  "maybe a third of the disk". Buildings in the first game "got a bit flat in
  the distance", so they added a light bake for the whole world that loads in
  one go [S3, a repost of the Digital Foundry interview]. I found no published
  tile size or bandwidth for it.

**Lesson for us:** a permanent, cheap copy of the entire world is what makes
fast travel safe. Build that first, then stream detail over it.

### 2.2 Horizon Zero Dawn and Forbidden West (Decima)

Sources: Guerrilla's slides on streaming (file dated March 2023) [H1],
placement (GDC 2017) [H2] and vegetation (GDC 2018) [H3].

- **Unit.** Tiles around the player at four levels: 9 high, 9 medium (medium
  shapes plus the physics mesh), 9 low (baked shapes) and **12 very low that
  are always loaded**. The tile size is not given.
- **Memory.** Fixed pools: about 800 MiB heap, 500 MiB video pool, 300 MiB
  shared pool. The rest is one pool for textures and shapes. When it runs
  short, it drops the least important detail levels.
- **Spread over frames.** Memory is tidied continuously, with at most 16 MiB
  copied per frame. Long jobs run only in the idle time of frame jobs.
- **Sharing.** Files are counted by use. Nothing is loaded twice.
- **Bandwidth.** About 60 MiB/s measured from the shipped package. Around
  200,000 small files are packed into 4 large ones, in 256 KiB blocks, sorted
  in the order they are needed.
- **Placement data.** About 4 MB per square km of painted maps drives over
  100,000 objects in a scene, at roughly 0.25 ms of GPU time.
- **Trees.** Five levels: about 10,000, 2,600, 1,200, then 200 triangles
  **while the flat billboard fades in**, then 12 triangles. The last normal
  shadow map covers 1.5 x 1.5 km; height-based shadows take over beyond it.
- **What broke.** Loading whole file graphs was coarser than they wanted, and
  tidying memory was "expensive and complex".

**Lesson:** use fixed-size slots so memory never needs tidying. Overlap the
last real tree with its flat stand-in.

### 2.3 Far Cry 5 (2018): the closest match for our terrain

Source: Jeremy Moore's slides, GDC 2018 [F1].

| Item | Published value |
|---|---|
| World | 10 x 10 km, height every 0.5 m |
| Smallest tile | 64 x 64 m |
| Tree | 6 levels; the 2 km tiles never unload |
| Tiles on disc | Tens of thousands |
| Tiles loaded | **At most about 500** |
| Tile contents | Height 129 x 129; colour and normal 132 x 132 |
| Tree and culling work | About 0.1 ms on the GPU |
| Whole terrain | About 1.5 to 2 ms on consoles |

- **Order.** A ring of the finest tiles, then a ring twice as far of the next
  level, and so on.
- **Safety rule.** They assume nothing about what has arrived. A tile splits
  only if all four children are loaded.
- **Hiding seams.** Edge vertices move onto the coarser neighbour's grid.
- **Far shading.** Far tiles use their baked colour and normal directly. Only
  near tiles pay for layered ground materials.

**Lesson:** 500 small tiles are enough for any view, whatever the world size.
Our design is this one with more levels and a better blend.

### 2.4 Microsoft Flight Simulator: a camera at any height

Source: Lionel Fuentes, Asobo, "Designing the Terrain System" (file dated
March 2022) [M1].

- **Unit.** A quadtree over the Earth. Source images exceed 2 petabytes.
- **Choosing detail.** By a tile's estimated size on screen **and** the
  measured network speed, corrected all the time.
- **Drawing.** "Draw tiles using the best currently available data." A tile
  can borrow its parent's colour image. They cut parents into pieces so one
  late child does not block its three siblings.
- **Trees.** One view shows 23 million generated trees, 6.3 million of them on
  screen, as 3D impostors with one vertex each. Each tree takes its colour
  from the aerial photo below it, so "trees fade out naturally to the aerial".
- **Shadows.** Mountain shadows come from marching through one height map
  covering 300 x 300 km.
- **Precision.** Positions use 64-bit numbers on the CPU. The GPU works in a
  space centred on the camera, with a reversed depth buffer.
- **What broke.** Flattening water at run time caused "some popping when LoD
  changes". Hiding tile edges by discarding pixels worked "but expensive".
  On Xbox, with fixed memory, they lower detail when memory runs short. On PC
  they changed memory systems because flights got slower the longer they ran
  [M2, June 2024].

**Lesson:** colour far trees from the ground below them. Edit the land before
building its detail levels, never after.

### 2.5 The Witcher 3 and Cyberpunk 2077

**Witcher 3.** Source: Marcin Gollent, GDC 2014 [W1]. The Novigrad map is
46 x 46 tiles of 512 x 512 samples, about 74 square km. Memory holds five
nested windows of 1024 x 1024, each covering twice the distance of the last.
That costs about 53 to 63 MB before ground textures. Grass takes its colour
from a top-down picture of the ground (a "pigment map"), and far grass takes
slightly more of it.

**Cyberpunk 2077.** The world loads in "sectors". Loading starts as soon as
the camera position is known. Unpacking runs at the lowest priority, the
amount in progress is limited, and "no frame dependent job chain can wait on
any resource streaming" (Charles Tremblay, GDC 2024) [C1]. Community notes say
each place has overlapping sectors, one set per detail level [C2]. The studio's
sizes and bandwidth are in a 2023 talk whose slides I could not open.

**Lesson:** make "no frame ever waits for a load" a hard rule in the code.

### 2.6 GTA V and Red Dead Redemption 2

- **GTA V detail tree.** Community tools show up to six levels. The root is a
  few large models that cover the whole map, and each level splits into
  smaller, finer objects [G1].
- **Hiding the switch.** Objects are drawn with a dotted pattern of missing
  pixels while they change level ("alpha stippling") [G2, November 2015].
- **What broke.** Planes outran the streaming, so their speed was cut and they
  fly over lower-detail models. Some pop-in remained [G2].
- **Red Dead 2.** Rockstar has published no streaming figures that I found.
  The studio's 2019 talk does confirm "stippled LOD transitions" [R1].
- **Red Dead 2 haze.** Near fog is computed in a 3D grid fixed to the camera.
  Far fog is marched along rays. Terrain shadows cut through both [R1].

**Lesson:** Rockstar chose to control vehicle speed rather than show gaps.
Dotted fades work, but they rely on later smoothing to hide the dots.

### 2.7 Zelda: Breath of the Wild

Nintendo has not published its streaming design that I could find. The
following is community work on the shipped files [Z1, Z2]. The map is split
into lettered sections. "Dynamic" objects load for the player's section and
its eight neighbours. "Static" objects for the **whole map** stay in memory
and appear when close enough. Ground is stored in 256 x 256 height tiles at
several detail levels. Nintendo said its detail models were built
automatically (CEDEC 2017, translated notes) [Z3]. I found nothing solid for
Tears of the Kingdom.

**Lesson:** even a 2017 handheld kept every landmark in memory. Landmarks are
cheap; losing one from the skyline is not.

### 2.8 Forza Horizon

No talk with tile sizes, distances or bandwidth turned up. What the team has
said on record:

- The volcano in Forza Horizon 5 lets you "see across the entire map", so
  they had to make the biomes blend from above [FH1].
- Fast drives let texture detail go higher "because we don't have to factor
  in the limitations of a spinning disk". Extra textures sit outside the
  normal streaming [FH2].

**Lesson:** the high viewpoint is a separate art problem. Check every zone
border from 5 km up, not just from the ground.

### 2.9 Death Stranding

It uses the Decima engine, so section 2.2 applies. The studio's technology
chief said in February 2026 that sandstone terrain needed three data types,
each with its own detail stages, switched by viewing distance. They also added
a separate shading map for medium and long distance [D1]. No sizes or budgets
are given.

**Lesson:** far land needs its own shading, or it looks flat.

### 2.10 Ghost of Yotei (added: strong evidence on far land)

Sucker Punch, October 2025 [Y1]. Distant mountains are improved by "baking
models and detailed terrain materials into textures". In one view, over a
million trees, rocks and bushes are cut down to **about sixty thousand** items
drawn. Loading takes only a handful of reads per tile, with one read per
texture level.

**Lesson:** 60,000 drawn items is a sensible ceiling to beat on a phone.

### 2.11 No Man's Sky

Hello Games gave a talk on continuous world generation (GDC 2017) [N1], but I
could not open the slides. Release notes for the 2018 NEXT update list better
draw distance and fog, improved terrain detail "when flying in from space",
impostors lit "to better match nearby objects", and a geometry streaming
system [N2]. In July 2024 an engine programmer showed a free debug camera
crossing three planets in 50 seconds on PS5. Pop-in was still visible [N3].

**Lesson:** they had to relight impostors to match real objects. In my
judgement a brightness jump shows more than a shape jump.

### 2.12 Call of Duty's large terrain (added: it runs on phones)

Source: Activision, SIGGRAPH 2023 [A1]. Terrain up to 16.8 x 16.8 km.

- Ground materials are painted once into 256-pixel pages, then reused.
- Weak phones paint **at most 4 pages per frame**; strong PCs up to 20.
- The page store is 13 x 13 pages on the weakest setting.
- They ask for no more than a third of the store at once, to avoid churn.
- A page unused for 3 frames may be reused, oldest first.
- Fine pages get lower priority as the camera speeds up.
- The six coarsest levels are painted in advance.
- **Terrain shapes slide into the next coarser shape** as distance grows, then
  swap.
- **What broke.** On slow storage the camera could outrun the pages and the
  ground looked "like a PS1 game". They now show a rough page at once and
  repaint it after 15 frames, then 30. They are always told in advance where a
  camera jump will land.

**Lesson:** copy this list almost word for word.

### 2.13 Minecraft: Java, Bedrock, Distant Horizons, Sodium

- **Unit.** A chunk is 16 x 16 blocks, split into 16-block-high sections.
  Loading is driven by "tickets" with a level from 22 to 44. Levels fade
  outward from each ticket, and anything above 44 unloads [K1].
- **Bedrock.** Microsoft gives default view distances from 4 chunks on weak
  devices to 96 on PC [K2]. I found no official account of its memory use.
- **Sodium (Java).** Sections are grouped 8 x 4 x 8 for drawing. Uploads get a
  **time** budget of 30% of a frame and a separate **size** budget. It learns
  how long uploads take and predicts the next ones. The nearest sections go
  first [K3].
- **Distant Horizons (Java).** A quadtree of 64 x 64 sections. Its source says
  "fill the world with the lowest detail LODs first" and "parents load first".
  If a child is missing, the parent is drawn. Each detail level covers twice
  the distance of the last at normal quality. It fades with a dotted pattern
  into normal chunks [K4].
- **What broke.** Vanilla Minecraft simply ends at a fog wall. A comment in
  the Distant Horizons source warns that drawing the root while moving causes
  flashing.

**Lesson:** Distant Horizons reached the same rules as Asobo and Ubisoft on
its own. Fill coarse first; never remove a parent early.

### 2.14 Cesium, 3D Tiles and Google Earth: planets in a browser

- **Unit.** A tree of tiles. Each stores its error in metres. The client turns
  that into pixels and splits the tile if the error is too large [E1].

  `error in pixels = error in metres x screen height / (2 x distance x tan(half the view angle))`

- **Thresholds.** Cesium's default is 16 pixels for 3D Tiles and 2 pixels for
  terrain. Its tile cache is 512 MiB, plus up to 512 MiB when a view needs
  more [E2, E3].
- **Order.** Coarse tiles covering the view come first, then the middle of the
  screen. The edges wait until the camera has been still for 0.2 s. Requests
  likely to be useless by arrival are dropped. Flight destinations load early.
- **Haze as a tool.** Tiles in fog are allowed a larger error, and fully
  fogged terrain is not drawn [E4].
- **Hiding the switch.** By default tiles just swap. Cesium called the result
  "LOD popping" and added a dotted fade [E5]. NASA's three.js tile renderer
  fades for 250 ms, with at most 50 tiles fading out; past that they pop [E6].
- **Google.** Its photorealistic tiles use the same 3D Tiles format [E7]. I
  found no published streaming budget for Google Earth on the web.

**Lesson:** measure error in pixels, not distance. An error of 16 pixels is easy
to see when a tile swaps, so aim for 1.

### 2.15 Unity

Entity scenes load without blocking, but a loaded scene may not be seen by
some systems until the next frame [U1]. No size or time budget is published
there. The Addressables page I tried is gone.

**Lesson:** background loading alone does not make a streaming world.

### 2.16 Slow Roads: a browser world that never hitches

Source: web.dev case study [B1]. Endless driving in WebGL.

- It knows the road ahead, so it builds land gradually before it is needed.
- Fine ground exists only in a corridor along the road.
- Old ground is recycled into new ground from fixed pools.
- No new memory is requested inside the frame loop. That removed stutters.

A second example draws 200,000 trees on a 3 x 3 km terrain in the browser. It
uses real models to 100 m and octahedral impostors beyond [B2].

**Lesson:** fixed pools matter even more in a browser. A God camera has no
road, so we need speed limits instead.

---

## 3. The techniques behind them

### 3.1 Nested windows against a quadtree

Geometry clipmaps (Losasso and Hoppe, 2004 [T1]; GPU version, 2005 [T2]) keep
square rings of height data around the viewer.

- A 216,000 x 93,600 map of the United States ran in 355 MB at about 90 FPS on
  a 2004-era graphics card.
- Triangles were about 3 pixels wide, and the average height error stayed
  under 1 pixel.
- The outer tenth of each ring slides into the next coarser one. **This
  depends on position, not time.** Shading must blend as well; blending shape
  alone left visible lines.
- When the viewer climbs, the finest rings are switched off.
- If data is late, fine rings are dropped and the land gets softer.

CDLOD (Strugar, 2010 [T3]) does this with a quadtree and measures the true
**3D distance** to every vertex. The older method uses horizontal distance
first and corrects for height.

**Choice: the CDLOD quadtree.** Our camera climbs and dives, so 3D distance is
exactly what we need. It also fits separate files for hand-made zones.

### 3.2 Virtual textures and page pools

One huge imaginary texture is split into pages, and a small table says which
pages are loaded and where. Ubisoft (Far Cry 4, GDC 2015 [V1]) and Activision
([A1]) both paint pages from ground materials at run time. We do not need this
for far land: each tile carries its own picture. It is a good later step for
near ground.

### 3.3 Impostors

An octahedral impostor stores pictures of an object from many directions and
blends the closest three. It works from above. A simple upright billboard does
not: seen from a high camera it turns into a thin line. **For a God camera,
upright billboards are ruled out.**

Research on whole forests (Bruneton and Neyret, 2012 [T4]) uses individual
trees near and a ground shader far, joined without popping.

### 3.4 Six ways to hide a change, compared

| Method | Strength | Weakness |
|---|---|---|
| Slide by distance | Nothing to see | Needs matching grids |
| Dotted cross-fade | Works on anything | Draws both; dots show |
| Timed fade | Hides late arrival | Visible if slow |
| Impostor | Very cheap trees | Lighting must match |
| Under 1 pixel of error | No trick needed | More triangles |
| Haze | Hides distant change | Little help near |

Best results stack them. Slide the ground, keep errors under a pixel, fade
objects, and use haze only as a bonus.

**How much haze helps** (estimate: standard fade law, contrast left over):

| Clear-day visibility | 5.6 km | 10 km | 23 km | 45 km |
|---|---|---|---|---|
| 40 km | 58% | 38% | 11% | 1% |
| 60 km | 69% | 52% | 22% | 5% |
| 100 km | 80% | 68% | 41% | 17% |

At 5.6 km most contrast remains, so **haze cannot hide our main switches**. It
does soften the far edge of the world. The haze itself is cheap: a published
method uses a 32 x 32 x 32 table reaching 32 km, and its far-haze step took
0.11 ms on an iPhone 6s at a smaller table size [T5]. We must stretch it past
64 km.

---

## 4. Recommended design

All numbers here are estimates unless linked. They need testing on the phone.

### 4.1 Assumptions

- Phone screen: 2622 x 1206, up to 120 Hz [P1].
- We draw at two thirds of that: 1748 x 804, then scale up.
- View angle: 60 degrees tall, about 103 degrees wide.
- One pixel then covers 1.4 m at 1 km, 8.1 m at 5.6 km, and 65 m at 45 km.
- World: 45,562.5 m a side, 2,076 square km, 64.4 km corner to corner.
- Network: a steady 5 MB/s (40 Mbps). Not measured.

### 4.2 The tile tree

One zone is 562.5 m. Halving it three times gives the smallest tile, 70.3 m.
Going up, we double. The tree is sized for 128 x 128 zones, and places outside
our 81 x 81 are marked "does not exist".

Every tile, at every level, holds the same three things:

- height, 129 x 129 samples of 16 bits;
- colour, 256 x 256 plus a 4-pixel border, compressed (ASTC 6x6), one
  smaller copy;
- surface direction and roughness, same size and format.

That is **110,722 bytes** on the GPU, and about 80 KB to download (estimate).

A tile of size S is used from 2.5 x S to 5 x S away:

| Level | Tile size | Height step | Used from-to | Tiles in world |
|---|---|---|---|---|
| 0 | 70 m | 0.55 m | 0-352 m | 419,904 |
| 1 | 141 m | 1.1 m | 352-703 m | 104,976 |
| 2 | 281 m | 2.2 m | 0.7-1.4 km | 26,244 |
| 3 | 562.5 m | 4.4 m | 1.4-2.8 km | 6,561 |
| 4 | 1.1 km | 8.8 m | 2.8-5.6 km | 1,681 |
| 5 | 2.25 km | 17.6 m | 5.6-11 km | 441 |
| 6 | 4.5 km | 35 m | 11-22.5 km | 121 |
| 7 | 9 km | 70 m | 22.5-45 km | 36 |
| 8 to 10 | 18 km up | 141 m up | 45 km up | 14 |

At the moment of a switch, one colour dot covers 1.09 pixels. So the ground is
as sharp as the image we draw.

**Baked error.** The offline tool stores each tile's true height error. If it
would show as more than 1 pixel, the tile splits into finer ones sooner.
Cliffs therefore get more detail without any hand tuning.

### 4.3 What is always loaded

Levels 5 and up: 612 tiles, **67.8 MB** of GPU memory, about 49 MB to download.

- The first 50 tiles (levels 7 and up) are 4 MB. They cover the whole world
  in under a second at 5 MB/s.
- The first 171 tiles (levels 6 and up) are 14 MB, about 3 seconds.
- Also always loaded: about 20 landmarks per zone (towers, big trees, cliffs).
  131,000 at 16 bytes is 2 MB, plus their simple shapes.

"No loading" is honest only if this set arrives before control is handed over.
Allow about 10 seconds on a first visit and store it on the device after that.

### 4.4 Detail tiers for objects

An object stops mattering when it is about 2 pixels tall. At our settings that
is **348 x its height**: 3.5 km for a 10 m tree, 10.4 km for a 30 m tower.

| Tier | Distance | What is drawn |
|---|---|---|
| Full | 0-150 m | Real models, real materials |
| Reduced | 150-500 m | Simpler models, under 1 pixel of error |
| Impostor | 500 m to 348 x height | One quad, coloured from the ground |
| Baked | Beyond that | Part of the tile's colour and height |

- A 10 m tree is 14 pixels tall at 500 m, small enough for an impostor.
- **Cap: 60,000 impostors on screen.** At 2,000 objects a zone (a guess),
  about 628,000 lie within 5.6 km and some 180,000 are in view. We thin them
  with distance, and grow the rest slightly to keep the same cover.
- The baked colour must be a picture of the finished zone from above, trees
  and roofs included, with no sunlight baked in. The baked height includes
  tree tops. Without this step, forests vanish at the switch.

### 4.5 Fixed memory for the phone

| Pool | Size |
|---|---|
| Ground: 1,536 tile slots (612 fixed, 924 streamed) | 170 MB |
| Near models | 128 MB |
| Near textures | 128 MB |
| Impostor pictures, 64 kinds at 1.24 MB | 80 MB |
| Screen buffers | 80 MB |
| Shadows | 48 MB |
| Object lists | 16 MB |
| Upload buffers | 8 MB |
| **GPU total** | **658 MB** |
| WebAssembly memory | 192 MB |
| **Total** | **850 MB** |

- Every pool is created at start-up. Nothing is created or freed later.
- Slots are all one size, so memory cannot break up into gaps.
- A full set of streamed tiles is about 100 per level x 5 levels = 500. With a
  safety ring it is 690. The pool has room for 924.
- Throw out the slot unused the longest, fine levels first. Never throw out a
  tile whose child is on screen, or anything used in the last 3 frames.
- Ground tiles sit in 6 texture layers of 4,224 x 4,224, 256 tiles each. That
  avoids needing over 1,000 separate layers.

### 4.6 Making every change invisible

1. **Ground slides.** Over the last 30% of a tile's range, move its points,
   colour and surface direction to match the parent. Use 3D distance. The swap
   then happens between two identical pictures.
2. **Late tiles ease in.** A new tile starts looking exactly like its parent
   and moves to its own look over 0.25 to 0.5 s. The parent is already loaded,
   so this needs no second drawing. Only this case uses time.
3. **Objects spread their changes.** Each object gets its own fixed random
   offset, so a forest never changes in one line. Cross-fade over 10% of the
   distance with a dotted pattern locked to the object.
4. **Smooth the dots.** Use 4x anti-aliasing with alpha-to-coverage. Test this
   first: dotted fades normally rely on blending past frames.
5. **Match the light.** Near models, impostors and baked ground must use the
   same sun, sky and haze code. Compare them side by side in a test scene.
6. **Shadows reach the horizon.** March through one height map of the whole
   world for hill shadows, as Flight Simulator does. A shadow that stops at
   1.5 km draws a visible ring from above.
7. **Hide the world's edge.** Add sea out to the horizon. Haze alone leaves 5%
   to 17% contrast at 45 km on a clear day.
8. **Do not shimmer.** Points use positions relative to the camera. A 32-bit
   number at 45 km is only good to 4 mm, which is visible up close. Use a
   reversed 32-bit depth buffer.

**A pop-in test we can automate.** Fly a fixed path twice: once streaming, once
with everything at full detail. Compare the frame-to-frame change in small
blocks. Fail the build if any block jumps more than the full-detail run does.

### 4.7 Frame budget and upload limits

At 120 FPS a frame is 8.33 ms.

| Limit per frame | Value |
|---|---|
| Ground tiles uploaded | 2 (221 KB) |
| Total upload | 256 KB, or 30.7 MB/s |
| Streaming work on the main thread | 0.5 ms |
| Tiles easing in at once | 64 |
| Downloads in progress | 16 |
| Ground triangles | 1.5 million |
| Frames allowed to wait for data | 0 |

- About 160 tiles are in view. At 64 x 64 squares each that is 1.3 million
  triangles, within the limit. Flat tiles should use fewer.
- Unpacking runs in a background worker. The main thread only copies.
- If a frame runs over 7 ms, upload one tile next frame. If it runs over 8 ms,
  upload none. The parents are already on screen, so nobody sees the wait.
- WebKit once copied whole buffers between processes when uploading a small
  part, and pages were killed. It is marked fixed [P5]. Keep uploads small.

### 4.8 Loading order

1. Any missing coarse tile on screen.
2. Then the tile that will be needed soonest: distance left before the switch,
   divided by closing speed, up and down included.
3. Then the one with the largest error in pixels.
4. Then object lists, near models, and finally large textures.

**Looking ahead.** Allow 1.5 s for network, unpacking and queueing (a guess).
Load around where the camera **will be**: 45 m ahead at 30 m/s, 90 m at 60 and
150 m at 100. Keep loading around the present position as well, in case the
player turns. Always load a small patch under the point the camera faces.

**At high speed,** let level 0 wait. That halves ground traffic. This is what
Activision does.

### 4.9 Arithmetic at 30, 60 and 100 m/s

**Ground.** Each level is a disc 10 tiles wide. Moving one tile forward adds
about 10 tiles. Over levels 0 to 4 that is 0.276 x speed, in tiles a second.

**Zones.** A zone's near pack (unique models, small textures, object list) is
capped at **2 MB**. We keep 3 x 3 zones. Straight flight needs 3 new zones per
crossing, and a diagonal needs up to 5.

| | 30 m/s | 60 m/s | 100 m/s |
|---|---|---|---|
| Movement per frame | 0.25 m | 0.5 m | 0.83 m |
| Time to cross a zone | 18.8 s | 9.4 s | 5.6 s |
| Time per zone, 3 new | 6.25 s | 3.13 s | 1.88 s |
| Time per zone, 5 new | 3.75 s | 1.88 s | 1.13 s |
| New ground tiles per second | 8.3 | 16.5 | 27.6 |
| Ground download | 0.66 MB/s | 1.32 MB/s | 2.20 MB/s |
| Zone download, 5 new | 0.53 MB/s | 1.07 MB/s | 1.78 MB/s |
| **Total** | **1.2 MB/s** | **2.4 MB/s** | **4.0 MB/s** |
| **As a connection** | **10 Mbps** | **19 Mbps** | **32 Mbps** |
| Total without level 0 | 0.9 MB/s | 1.7 MB/s | 2.9 MB/s |
| GPU upload per frame | 14 KB | 29 KB | 48 KB |

The upload limit is five times the worst case here. **The network is the
bottleneck, not the GPU.** At 100 m/s we use 80% of the assumed connection, so
100 m/s near the ground is about the limit for hand-made detail.

A zone may also have up to 4 MB of optional detail, loaded only below about
40 m/s. This copies Spider-Man's split budget.

### 4.10 Climbing and diving

- **Above 5.6 km up, nothing streams.** Every tile needed is always loaded.
- Diving from 5.6 km to 100 m needs about 485 tiles, or 39 MB.
- Each halving of height needs about the same number of new tiles. So if speed
  is **proportional to height**, the download rate stays roughly level.

| Camera speed rule | Dive takes | Average | Peak, 1 s |
|---|---|---|---|
| 1.0 x height per second | 4 s | 77 Mbps | 104 Mbps |
| 0.5 x height per second | 8 s | 39 Mbps | 55 Mbps |
| **0.3 x height per second** | **13 s** | **23 Mbps** | **40 Mbps** |

Use 0.3, with a floor of 30 m/s and a ceiling of 2,000 m/s. The peak then just
equals the assumed network. The rule depends only on height, never on the
network, so the camera always feels the same. Below about 330 m up, let the
player choose up to 100 m/s.

A straight 100 m/s dive through the last 350 m needs about 57 tiles a second,
or 36 Mbps. Loading the patch under the camera early spreads that out.

### 4.11 If the network falls behind

The player always sees complete land with the right shape and colours. It only
gets softer near the camera. If the connection **dies completely**, this is
how long each level still covers the ground under the camera:

| Ground still has detail of | 30 m/s | 60 m/s | 100 m/s |
|---|---|---|---|
| 0.55 m steps | 12 s | 6 s | 3.5 s |
| 1.1 m steps | 23 s | 12 s | 7 s |
| 2.2 m steps | 47 s | 23 s | 14 s |
| 4.4 m steps | 94 s | 47 s | 28 s |
| 8.8 m steps | 188 s | 94 s | 56 s |
| 17.6 m steps | Forever | Forever | Forever |

Rules: no hole, no loading sign, no slowdown. Zones without their near pack
show impostors and baked ground. Tiles arriving late ease in as normal.

### 4.12 Collision (later, for the hoverboard)

- Collision data is its own small file, loaded before anything pretty.
- Height every 1.1 m is 0.53 MB a zone in memory, plus simple solid shapes.
- Keep 5 x 5 zones: about 13 MB. The nearest unloaded zone is then always at
  least 1,125 m away: **37 s at 30 m/s, 19 s at 60 and 11 s at 100**.
- Last resort: the always-loaded land as a floor. A CPU copy of those heights
  is 20 MB. The rider may float slightly, but never falls or stops.

### 4.13 Files

- One pack for levels 5 and up. One pack per 8 x 8 zones for level 4. One file
  per zone, ordered coarse to fine so part of it can be requested.
- Shared trees, rocks and materials live in a common library, loaded once.
  Zones refer to them. This avoids Spider-Man's 10 GB of copies.
- Store two ready-made texture versions, one for phones and one for desktops.
  That avoids converting on the phone.
- **Storage is large.** All levels come to about 45 GB. Level 0 alone is
  34 GB. If zones can build levels 0 and 1 on the device from their own
  height and material maps, the rest is only 2.8 GB. This is the biggest open
  design choice.

---

## 5. What to build, in order

1. The offline baker: all levels, true errors, colour from finished zones.
2. The always-loaded world and the camera, from the ground to 20 km up. Check
   colour, haze, the sea and the world's edge before any streaming.
3. Levels 0 to 4 with sliding. Run the automated pop-in test.
4. Impostors matched to baked ground. This is the riskiest part for "no
   pop-in at all".
5. Near models and zone packs.
6. Collision and the hoverboard.

---

## 6. Browser facts that affect the plan

- **120 FPS is not on by default in Safari.** MacRumors, May 2026: Safari is
  "locked to 60fps page rendering by default". A user must switch off "Prefer
  Page Rendering Updates near 60fps" in Settings [P2]. The Safari 27, 27.2 and
  27.3 release notes I searched do not mention a change. The engine should run
  well at 60 and use 120 when offered.
- **Memory.** One developer reports an iPhone 17 Pro page killed at 2,048 MB.
  An Apple engineer replied that iPhones "do indeed have stricter jetsam
  limits than iPads" but did not confirm the number [P3]. That was the page's
  own process. WebKit uses a separate GPU process, and I do not know its limit.
- **Large buffers are risky.** A WebKit bug says iOS is "too likely" to kill a
  page at a 1 GB buffer; that app went down to 256 MB [P4].
- **Render bundles.** Safari 27.2 fixed a "severe frame rate drop" when they
  contain indirect draws, and 27.3 fixed device loss on some GPUs [P6]. Test
  on the oldest Safari we support.
- **Uploads from WebAssembly.** `writeBuffer()` is the recommended path [P7].

---

## 7. Sources

All read on 22 December 2026.

**Spider-Man**
- [S1] Ruskin, "A Technical Postmortem", GDC, March 2019.
  [Slides](https://www.dropbox.com/s/cngcqlvb8zoqxq5/ElanRuskin_gdc2019_marvels_spider-man_preliminaryexport.pdf),
  linked from [these notes](https://tylerayoung.wordpress.com/2019/04/01/marvels-spider-man-a-technical-postmortem/).
- [S2] [PlayStation Blog](https://blog.playstation.com/2018/09/06/insomniac-interview-the-tech-behind-marvels-spider-man),
  6 September 2018. It says about 800 tiles; the slides say 700.
- [S3] [Digital Foundry interview, forum repost](https://icon-era.com/threads/inside-marvels-spider-man-2-the-digital-foundry-tech-interview.6815), 2023.

**Horizon, Death Stranding, Ghost of Yotei**
- [H1] [Streaming the World of Horizon Zero Dawn](https://www.guerrilla-games.com/read/Streaming-the-World-of-Horizon-Zero-Dawn),
  file dated 22 March 2023.
- [H2] [GPU-based Procedural Placement](https://www.guerrilla-games.com/media/News/Files/GDC2017_VanMuijden_GPUBasedProceduralPlacementInHorizonZeroDawn.pdf), GDC 2017.
- [H3] [The Vegetation of Horizon Zero Dawn](https://media.gdcvault.com/gdc2018/presentations/gilbert_sanders_between_tech_and.pdf), GDC 2018.
- [D1] [Automaton interview](https://automaton-media.com/en/interviews/we-ask-kojima-productions-why-theyve-stuck-to-decima-for-nearly-ten-years-chief-technology-officer-on-what-makes-death-stranding/), 17 February 2026.
- [Y1] [Ghost of Yotei tech deep dive](https://blog.playstation.com/2025/10/23/ghost-of-yotei-tech-deep-dive/), 23 October 2025.

**Terrain talks**
- [F1] [Terrain Rendering in Far Cry 5](https://media.gdcvault.com/gdc2018/presentations/TerrainRenderingFarCry5.pdf), GDC 2018.
- [M1] [Designing the Terrain System of Flight Simulator](https://www.asobostudio.com/files/inline-images/Designing_Terrain_System_Fuentes_Lionel.pdf), file dated March 2022.
- [M2] [Developer stream transcript](https://forums.flightsimulator.com/t/june-2024-developer-stream-transcript/644684), June 2024.
- [W1] [Landscape Creation and Rendering in REDengine 3](https://media.gdcvault.com/GDC2014/Presentations/Gollent_Marcin_Landscape_Creation_and.pdf), GDC 2014.
- [A1] [Large-Scale Terrain Rendering in Call of Duty](https://advances.realtimerendering.com/s2023/Etienne(ATVI)-Large%20Scale%20Terrain%20Rendering%20with%20notes%20(Advances%202023).pdf), SIGGRAPH 2023.
- [V1] [Adaptive Virtual Texture Rendering in Far Cry 4](https://media.gdcvault.com/gdc2015/presentations/Chen_Ka_AdaptiveVirtualTexture.pdf), GDC 2015.

**Other games**
- [C1] [Anatomy of a Frame in Cyberpunk 2077](https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Tremblay_Charles_Anatomy_of_a.pdf), GDC 2024.
- [C2] [Streaming sector notes](https://wiki.redmodding.org/cyberpunk-2077-modding/for-mod-creators-theory/files-and-what-they-do/file-formats/the-whole-world-.streamingsector), community, January 2025.
- [G1] [CodeWalker readme](https://github.com/dexyfex/CodeWalker), community.
- [G2] Courreges, GTA V Graphics Study, 2 November 2015:
  [part 1](https://www.adriancourreges.com/blog/2015/11/02/gta-v-graphics-study/),
  [part 2](https://www.adriancourreges.com/blog/2015/11/02/gta-v-graphics-study-part-2/).
- [R1] [Red Dead Redemption 2 atmosphere slides](https://advances.realtimerendering.com/s2019/slides_public_release.pptx), SIGGRAPH 2019 (238 MB).
- [Z1] [Map units](https://zeldamods.org/wiki/Map_unit), community.
- [Z2] [Terrain files](https://zeldamods.org/wiki/TSCB) and
  [height files](https://zeldamods.org/wiki/HGHT), community.
- [Z3] [CEDEC 2017 talks, translated](https://gist.github.com/idbrii/e39fe96279aa1670319bfa521d907399).
- [FH1] [TechRadar interview](https://techradar.com/news/why-forza-horizon-5s-mexico-promises-to-be-the-most-exciting-locale-yet).
- [FH2] [PCGamesN interview](https://www.pcgamesn.com/forza-horizon-5/gaming-ssds-graphics-design).
- [N1] [Continuous World Generation in No Man's Sky](https://gdcvault.com/play/1024265/Continuous-World-Generation-in-No), GDC 2017. Listing only.
- [N2] [NEXT update notes](https://www.nomanssky.com/next-update/), 2018.
- [N3] [GamesRadar on the debug camera](https://gamesradar.com/games/open-world/no-mans-sky-dev-proves-its-not-all-smoke-and-mirrors-in-space-games-by-zipping-across-3-planets-in-50-seconds-to-show-how-powerful-the-engine-really-is), July 2024.

**Minecraft**
- [K1] [Chunk](https://minecraft.wiki/w/Chunk), community wiki.
- [K2] [Render distance guide](https://learn.microsoft.com/en-us/minecraft/creator/documents/simulationrenderdistanceguide),
  Microsoft. Read through a search summary only.
- [K3] [Sodium source](https://github.com/CaffeineMC/sodium):
  `RenderSectionManager.java`, `RenderRegion.java`.
- [K4] [Distant Horizons source](https://gitlab.com/jeseibel/distant-horizons-core):
  `LodQuadTree.java`, `FullDataSourceV2.java`, `Config.java`.

**Browser and tiles**
- [E1] [3D Tiles specification](https://github.com/CesiumGS/3d-tiles/tree/main/specification).
- [E2] [Cesium3DTileset source](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/Cesium3DTileset.js).
- [E3] [Cesium Globe source](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/Globe.js).
- [E4] [Cesium Fog source](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/Fog.js).
- [E5] [Smoother LOD Transitions](https://cesium.com/blog/2022/10/20/smoother-lod-transitions-in-cesium-for-unreal/), 20 October 2022.
- [E6] [NASA 3DTilesRendererJS plugins](https://github.com/NASA-AMMOS/3DTilesRendererJS/blob/master/src/three/plugins/API.md).
- [E7] [Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/3d-tiles), updated 16 December 2026.
- [B1] [Slow Roads case study](https://web.dev/case-studies/slow-roads).
- [B2] [A forest of octahedral impostors](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735), 1 August 2025.
- [U1] [Unity scene streaming](https://docs.unity3d.com/Packages/com.unity.entities@1.3/manual/streaming-overview.html), Entities 1.3.

**Methods**
- [T1] [Geometry Clipmaps](https://hhoppe.com/geomclipmap.pdf), Losasso and Hoppe, 2004.
- [T2] [GPU-Based Geometry Clipmaps](https://hhoppe.com/gpugcm.pdf), GPU Gems 2, 2005.
- [T3] [CDLOD](https://github.com/fstrugar/CDLOD), Strugar, 11 July 2010.
- [T4] [Rendering and Lighting of Forests](https://diglib.eg.org/handle/10.1111/v31i2pp373-382), 2012. Abstract only.
- [T5] [Sky and Atmosphere Rendering](https://sebh.github.io/publications/egsr2020.pdf), Hillaire, 2020.

**Phone and Safari**
- [P1] [iPhone 17 Pro specifications](https://support.apple.com/en-us/125090).
- [P2] [MacRumors on 120 Hz](https://macrumors.com/how-to/enable-smoother-120hz-browsing-in-safari/), 5 May 2026;
  [WebKit bug 173434](https://bugs.webkit.org/show_bug.cgi?id=173434).
- [P3] [Apple forum thread 823061](https://developer.apple.com/forums/thread/823061), 2026.
- [P4] [WebKit bug 275958](https://bugs.webkit.org/show_bug.cgi?id=275958).
- [P5] [WebKit bug 275422](https://bugs.webkit.org/show_bug.cgi?id=275422), fixed.
- [P6] Safari [27.2](https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes)
  and [27.3](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes) release notes.
- [P7] [WebGPU buffer uploads](https://toji.dev/webgpu-best-practices/buffer-uploads.html).

---

## 8. What I could not verify

**Talks I could not watch or open.** YouTube refused automated access, so
these rest on slides, notes or listings:
- No Man's Sky, "Continuous World Generation" (2017). I have no region size,
  detail distances or memory figures.
- Cyberpunk 2077, "Building Night City" (2023). It probably holds the sector
  sizes and bandwidth.
- Ghost of Tsushima, "Zen of Streaming" (2021).
- The PS5 hardware talk about disc limits in Spider-Man.

**No reliable source found.**
- Forza Horizon: tile sizes, detail distances, memory, bandwidth. This is a
  real gap, since it is the closest match to the hoverboard.
- Red Dead 2 and GTA V: official streaming sizes or budgets.
- Tears of the Kingdom: anything technical on streaming.
- Death Stranding: tile sizes or budgets.
- Bedrock: memory use and how it loads sections.
- Google Earth on the web: its streaming budget.
- Horizon: the tile size in metres.

**Weak or second-hand sources.**
- GTA V, Zelda and Cyberpunk file details come from modders.
- The original octahedral impostor article returned an empty page. My
  description comes from later write-ups.
- The forest paper was read only as an abstract.
- The 2,048 MB iPhone limit is one developer's report.
- Whether 120 Hz is still off by default in Safari 27 is inferred from release
  notes that do not mention it.

**My own numbers that need testing.** Tile download size (80 KB), objects per
zone (2,000), zone pack size (2 MB), a 5 MB/s network, a 1.5 s delay, pool
sizes, triangle limit, upload cost on the phone, and 4x anti-aliasing with
dotted fades at 120 FPS. No code was run on a phone for this report.
