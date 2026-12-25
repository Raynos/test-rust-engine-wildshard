# Engine 2 master plan: an endless world in Rust

> Written by: Claude

> **State:** approved by Jake, 2026-12-22, and being built. Progress is in section 10.
> **This plan is alive.** The goal is fixed, the parts are not: when something here
> doesn't work in practice, change it and say so in section 14. Sections marked
> **settled** come from Jake or were checked. **Proposed** ones are my design, based on
> the reports in `docs/research/`. No speed here has been measured unless it says so.

## 1. The goal (settled)

Fly a free God-mode camera over a world of 81 x 81 zones, in the browser, on
Jake's laptop. Steady frames, no loading, no pop-in, and distant zones always in
view. The client is Rust compiled to WebAssembly.

**The engine is generic, closer to Unreal than to a game.** It knows pages, shaders,
lights, movers and spaces. It doesn't know what a Pine Hollow is. A zone author can
build any world the budgets allow, with their own shaders and their own logic. It is
designed as if all 6,561 zones came from different people.

**The first demo holds** the eight clean rooms, the village and Nine Dragon V1 (the
nine stacked levels), each fixed at its best time of day.

Why Rust, in Jake's words: huge performance, stable memory, no garbage
collector, no memory issues "because you control the memory".

**Later, in this order:** phone checks, other players, then the spirit, the heroes,
the hoverboard and all the ways to move. The first demo must not block any of them.

**Left out:** quests, NPCs, enemies, levels, and the VPS for now.

### What changed from version 1

| Version 1 | Version 2 |
| --- | --- |
| About eight engine materials | Every zone brings its own shaders |
| Rooms exported from a browser | Zones are TypeScript, built by a command |
| One sun for the whole world | Each zone has its own sun, sky and halo |
| Movers left for later | Movers run in the first demo |
| Eight rooms | Eight rooms, Nine Dragon V1, live zones as tests |
| Copies with a stamped number | 6,561 zones that are really different |
| Tests on a real iPhone | All phone tests run on this Mac |

## 2. How we know it works

One command starts the demo on the laptop. One key starts **the long flight**:
an automatic route over the whole grid that climbs until tens of kilometres are
in view, dives to the ground, and crosses zones fast. It writes a report.

| Check | Pass mark in desktop Chrome (proposed) |
| --- | --- |
| Frame rate | 120 FPS; 99.9% of frames shown on time |
| Worst hitch | never two missed frames in a row; every miss listed |
| Memory | within 5% from lap 2 to the last lap, and not climbing |
| Browser's graphics memory | levels off, even with endless new shaders |
| Holes in the world | none, in any frame |
| Pop-in | none seen by eye, or by the pop test in section 7 |
| Late shaders | none; every zone's own look is ready in time |
| Quality | the detail rule never had to be loosened |
| Honest run | still passes with 6,561 different zones |

**The honest run matters most.** The demo repeats nine zones, so a cache could make
bad streaming look good. So a generator, written with the same tools as real zones,
makes 6,561 different ones:

- Each seed picks a kind of land and makes new shapes, 5 to 64 new shaders, new
  pictures, a new sky and new movers. Nothing is shared, and a program checks that.
- Sizes follow the real zones: 70% light, 25% middling, 5% heavy. The worst nine are
  also put side by side on purpose.
- That is about 96 GB of files, and this Mac has 1.6 TB free. We start with 81
  zones, then 729, then all.

The picture is fixed for every test: the laptop's full screen, 1,964 pixels high,
with a 60 degree view. An hour is 432,000 frames, so even 99.9% allows 432 misses.
The report shows the worst minute as well as the total.

## 3. The world (settled)

- 6,561 cells, 562.5 m apart, about 45.6 km a side. A zone is 500 m square, with
  a 62.5 m strip of road and verge between neighbours, as in the alpha.
- The village from the trailer is the centre. The eight squares round it are
  the trailer's own map, once.
- **Everything else is shuffled.** I tested it with nine kinds: every cell filled, no
  zone touching a copy of itself even at a corner, 728 to 730 copies of each, and no
  3 x 3 block that appears twice anywhere.

```text
  CRATEFALL    | PINE HOLLOW | MOSSGATE
  SIGNAL DUNES | THE VILLAGE | NALATI
  BRASSCAP     | SKY REACH   | DRIFTWOOD
```

- **Seams are wanted.** Each zone keeps its own sun, sky and haze, with a halo round
  its edge, so from the air you can see where one world ends and the next begins.
- **The grid is only one layout.** The world file gives each zone a position, a
  height and its real bounds. A bigger or different world is a different file.
- **Nine Dragon V1 reaches 310 m from its centre,** past its 500 m square. It hangs
  over the road but stops 2.5 m short of a neighbour that keeps to its own square.
  The build refuses a layout where two zones overlap.
- Positions are a cell number plus metres inside the cell. Plain 32-bit numbers
  lose precision 22 km from the centre, and this avoids it.

## 4. The engine's five rules (proposed)

1. **The engine takes its memory once, at the start.** Every pool has a fixed size. New
   detail overwrites old detail. What the browser holds for us, such as compiled
   shaders, has a fixed limit and is watched.
2. **The whole world is always there in simple form.** Detail is only ever added
   on top, so a slow load looks soft and never leaves a hole.
3. **Nothing is ever waited for.** A zone's shapes, pictures, shaders and logic all
   start loading long before they are needed. Until each is ready, you see a simpler
   version that already looks right.
4. **Every frame has a budget for loading work.** What doesn't fit waits for the
   next frame.
5. **The engine has no zone in it.** Anything only one zone needs lives in that
   zone's file. Today 41 of 46 server hosts serve a single zone; that is the trap.

**How can zones with completely different shaders load without a freeze?** A shader
is data in the zone's file, like a shape. The slow part is the browser compiling it,
so that starts in the background at 1,000 m. From far away you see a baked picture of
what the shader does, painted onto the shapes by the build tool. Between 240 m and
160 m the real shader blends in. If it is late, you keep the baked look. Section 8
has the details.

## 5. From clean room code to shard file (proposed)

**A zone is a folder of TypeScript.** It imports three.js, builds an ordinary scene
and hands it over. No browser is involved. This is how the live zones are already
built, and Engine 2 keeps that shape and replaces what is behind it.
Details: [authoring-pipeline.md](../research/authoring-pipeline.md).

```text
zone.ts + three.js  ->  Node  ->  scene pack  ->  Rust cook  ->  .wshard
```

- **`zone.ts`** makes the world: meshes, groups, instances, maths, any library that
  runs in Node.
- **A small SDK** adds what three.js has no word for: ground, spaces, openings,
  movers, solid shapes, and the zone's own sun, sky and shaders.
- **The scene pack** is plain arrays plus a table. It replaces GLB as the hand-over.
- **The Rust cook** makes the detail steps, bakes the far look, compresses, and
  writes the file with a report of what each part costs.

| Command | Does |
| --- | --- |
| `wshard new` | Makes a small working zone |
| `wshard watch` | Live preview in the real engine, under a second |
| `wshard build` | Writes `.wshard` and the report |
| `wshard check` | Checks edges, builds twice, compares pictures |

**What is better than today's SDK:** it takes a zone's own shaders, solid shapes other
than boxes, and interiors. Preview and build use one cook, because today's two drifted
apart. The build never imports the engine. The same input always gives the same bytes.

### Moving the rooms over

**All eight clean rooms already build their world in plain Node, with no browser and no
graphics card.** I had each one run twice, and both runs gave the same shapes and
placements. Details: [rooms-as-code.md](../research/rooms-as-code.md).

| Room | Seconds, two runs | Unique triangles | Copies placed |
| --- | ---: | ---: | ---: |
| Nalati | 4 / 5 | 1.08 million | 12,336, no bushes yet |
| Brasscap | 5 / 5 | 4.99 million | 428,035, some hidden |
| Driftwood | 6 / 7 | 2.05 million | 48,847 |
| Sky Reach | 10 / 12 | 7.38 million | 522,340 |
| Mossgate | 12 / 14 | 2.90 million | 103,074 |
| Signal Dunes | 15 / 13 | 2.51 million | none |
| Cratefall | 26 / 18 | 4.85 million | 1,993 |
| Pine Hollow | 32 / 73 | 1.81 million | 135,875 |

- **What's left is colour.** Seven of the eight work out their ground colour in shaders,
  so those must be ported.
- **Small gaps:** seven Cratefall textures came out empty, Pine Hollow's far-tree
  pictures need drawing by the cook, and Signal Dunes needs a ground mesh made from its
  height map.
- **A trap:** some plants only appear as the camera moves. The build must read the full
  lists.
- **Nine Dragon V1 wasn't run.** Its own test tool builds all nine levels without a
  browser, so it should work.
- **Sky Reach goes first,** since version 1's browser export is there to check against.
  Cratefall goes last: its world is tangled up with about 38,000 lines of other code.
- **Each room is pinned to one commit,** because some are still being changed.

**The order of work for one room:**

1. Copy the room's world-building modules into a zone folder. Leave the game behind.
2. Pin its commit, and read its full lists, not what is near the camera.
3. Port its shaders to graphs (section 8). This is probably the largest cost.
4. Add its movers, spaces and openings through the SDK.
5. Compare pictures of the room and the shard from the same places, and list every
   loss. Nothing disappears quietly.

"Placed" is millions of triangles in the still world, every copy counted.

| Zone | Placed | What makes it hard |
| --- | ---: | --- |
| Sky Reach | 7.0 | Many shaders; far too dense; no ground |
| Driftwood | 5.1 | Two kinds of light, and a moving sea |
| Nalati | 3.6 | Ground colour exists only per pixel; grass |
| Brasscap | 4.0 | Newer shader type |
| Mossgate | 7.3 | Very large ground shader; big halls below |
| Signal Dunes | 2.3 | No ground mesh; rebuilt from its height map |
| Cratefall | 3.8 | 134 materials; the most movers |
| Pine Hollow | 57.1 | The forest: 44.8 million triangles of trees |
| Nine Dragon V1 | 22.5 | Almost no repeats; nine skies; past its edge |

- **Trees, plants and rocks stay as copies of one model,** never merged. Pine Hollow
  then needs far lighter trees at every distance: crowns made for each step, not the
  original simplified blindly. It is the first real test of the forest rules in
  section 7.
- **Nine Dragon V1 would be about 300 MB** at Sky Reach's size per triangle. Its parts
  are built by code and then merged, so keeping them as copies should shrink it a lot.
  That saving is a guess until one level is built.
- **The village** comes from the trailer's code the same way. From 1 km up its
  grass is only colour; real blades are needed within about 120 m. Details:
  [village.md](../research/village.md).

### The live zones are tests, not demo content

I measured 30 different places, including all 27 zones on staging:
[zone-samples.md](../research/zone-samples.md). None breaks the basic design.
Three jobs come from them:

- **Glowfen is the first zone built,** because it is small and touches every step.
- **Their 198 shader graphs, using 111 operations,** are the test for the new shader
  tools. If all of them convert, the language is wide enough for the live zones.
- **The 16 plain "open plots" are skipped.** One generator made them all.

### The travel version of each zone (settled)

Jake, 2026-12-22: you have to get *through* a zone to reach the next one, so each zone
gets a version that is easy to cross. The grid uses these. Rules, rides and the Sky Reach
redesign: [crossing-zones.md](../crossing-zones.md).

- **Two wide roads** join four gates, with no gaps and nothing in the way.
- **One clean ride in each zone,** waiting at every gate, for one button press. No quests.
- **Sky Reach gets the biggest change:** free flying ships, two sky roads, and far less
  clutter. It has 38 designed islands, buried in 128 random ones and 548 loose rocks.

### Joining zones together

- **Borders don't match in height,** and some edges are cliffs of 45 to 100 m. The
  62.5 m road strip slopes where it can. Sky Reach, Driftwood and the steep edges get
  a bridge, a causeway or an honest cliff.
- **Most rooms are open sheets** seen from the side or below. The cook adds side
  walls and an underside, because this camera goes everywhere.
- **Hidden places.** The mines of Pine Hollow and rooms in Cratefall, Signal Dunes
  and Nalati are reached by teleport today, and hang in empty space. In God mode
  you fly straight in through the rock, so they load by distance to the space
  itself. They are hidden from outside. Real shafts are cut when walking arrives.

## 6. The new shard file: `.wshard` (proposed)

Full design with byte layouts: [shard-format.md](../research/shard-format.md).
Where that report and this plan differ, this plan wins. **The layout is frozen only
after step 4,** when Nine Dragon V1 and an 81-zone flight have been through it.

**Why a new format.** Today's shard file is a tar of JSON, models, images and
scripts of any size. Each one becomes many objects of any size in memory, so
memory depends on the content. Pine Hollow alone has 16.7 MB of JSON. And what the
bytes mean is decided by about 230,000 lines of engine code, so nothing else can read
them. `.wshard` gets a written spec with test files.

**The idea: shapes come in 16 KiB pages.** All pages are the same size, so any
page fits any slot, memory never breaks into gaps, and the pools never grow.

- **A page holds triangles in full 3D,** not a height per spot. Caves, stacked
  floors, treetops and the undersides of islands need no special case.
- **Detail is a tree.** A page of fine triangles knows the coarser page it
  replaces, and how wrong that coarser page is in metres.
- **Every point knows where it goes in the coarser version.** That is what lets
  detail slide in without a pop. The file also lists exactly which fine pages
  replace which coarse ones, so no surface is drawn twice or left out.
- **A zone can add its own data to each point,** but only up close. Distant shapes always
  use the common 20-byte point. Extra data sits in separate pages that load only near
  you, because wide points everywhere would overflow the memory.
- **Bad files are refused.** Every part has a checksum, checked before use. If a
  part fails, the coarser version stays on screen.

**What one file holds:**

| Part | Holds |
| --- | --- |
| Pages | Shapes, coarse to fine, with the baked look |
| Shaders | The zone's own, already turned into GPU code |
| Textures | In tiles, so only what is on screen loads |
| Spaces | Each with its own sun, sky, haze and openings |
| Movers | Paths, clips, links and the box each can sweep |
| Live values | A few numbers shaders follow: tide, weather, fires |
| Logic | At most one small sandboxed WASM module |
| Traversal | Solid shapes, ziplines, ladders, water, mounts |

- **A space, not a zone, owns the light.** Most zones have one space. Cratefall has
  five and Nine Dragon V1 has nine skies, stacked, and you can see from one into the
  next. So every piece of a shape carries the number of its space.
- **Time of day is fixed for the first demo.** The live values are how it would come
  back later.
- `world.wsworld` holds the map, roads and the far view of all cells.

Textures ship as ASTC only at first, which Chrome on this laptop and iPhones both
read. Windows machines need a second build later.

**Size is a warning, not a wall.** About 26 MB is the aim for an average zone, and the
cook warns past 52 MB with the parts that cost most. Memory is protected by the fixed
pools, whatever the file size. A big file costs download time and disk.

## 7. Streaming and the far view (proposed)

### What broke on staging

From [engine-failures.md](../research/engine-failures.md). The crash itself
was not reproduced; this is the best-supported explanation.

| What happens today | What Engine 2 does instead |
| --- | --- |
| Entering a zone restarts the game | One start; crossing is not an event |
| One zone nearly fills a phone (1.33 GB) | Small pages in pools of fixed size |
| On the road, two whole zones are held | Detail by distance, never by zone |
| About 5 MB held for each 1 MB of data | No scene objects, no garbage |
| Shaders are built as you arrive | Built ahead; a baked look until then |
| Far zones are separate, uglier models | Far view is the same zone, coarser |
| Tested one zone at a time | Tested by long flights, from step 4 |

### What is on screen at each distance

The rule is one number: **how many pixels wrong would the coarser version look?**
The limit is 1.7 of the laptop's physical pixels, a bit under one ordinary pixel.
That gives ten steps of detail, each covering twice the distance of the last:

| Distance | Shape is right to within | Where it lives |
| --- | --- | --- |
| Under 31 m | everything the room has | page pool |
| 31 m to 1 km | 3 cm to 50 cm | page pool |
| 1 to 16 km | 1 m to 8 m | page pool |
| Past 16 km | 16 m | **always loaded** |
| Past 32 km | 32 m, in 3 x 3 blocks | **always loaded** |

- **Every cell has a tiny record that never unloads,** 40 MB for the whole world with its
  big movers and lights. It is on screen first, so there is always land.
- **Better far shapes are rationed.** One extra page for each of 6,561 different zones
  would cost 103 MB, so only zones that need one get it. They live in the page pool and
  never unload. The cook prints the exact total and refuses to go over.
- **That record alone is too crude for some rooms.** With 224 triangles, Sky Reach
  could look about 7 pixels wrong at 16 km, and Pine Hollow would lose its skyline.
  So those get better far shapes, always loaded: about 2,100 to 4,700 triangles for
  Sky Reach, and separate tree crowns for Pine Hollow. Nine Dragon V1, with nine open floors, needs one
  too. Step 2 picks the cheapest
  ones that pass, compared from 16, 24, 32 and 45 km.

### Fixed memory

| Pool | Laptop |
| --- | ---: |
| Pages | 768 MB |
| Whole-world records, big movers, lights | 40 MB |
| Textures, in tiles | 256 MB |
| Draw lists and tables | 48 MB |
| Download and unpack | 32 MB |
| **Total, never grows** | **1,144 MB** |

Screen buffers, compiled shaders (a guess of about 100 MB), the page's own memory and
the browser come on top, and are measured separately. Here 1 MB is 1,048,576 bytes.

- **Why 768 MB for pages.** Astra modelled the honest run with Sky Reach's real
  numbers. It needs 405 to 538 MB before any spare, and distance is what costs: the
  far steps are most of it. The pool must stay under 85% full, which is 41,779 pages.
- **Point size decides whether that holds.** With 20-byte points the model needs 24,741
  pages. With 48-byte points everywhere it needs 45,011 and fails. That is why extra
  point data only loads up close.
- **Why textures come in tiles.** Pine Hollow and Nalati need about 70 MB each, so
  loading whole zones can't work. Only the tiles near you load, on all sides, at the
  sharpness you could see them at. A tile is 16 KiB, like a page. 256 MB is a first guess; the replay below checks
  it together with the shapes, since both share the loading budget.
- **Checked before it is locked.** A small program replays the flight over the real
  layout, page by page, and prints the peak. That needs no engine.
- **Lists of what is in each file are streamed too.** Holding them for every nearby
  cell would take 1 GB by itself in the honest run.
- **If a pool still runs short,** detail gets slightly coarser everywhere at once.
  No land goes missing, but the flight counts as failed.
- **The phone needs its own lighter build.** Shorter distances alone aren't enough:
  the same model needs 199 MB of pages there, and a safe graphics total may be under
  256 MB. Phone mode on the laptop enforces those limits.

### Zero pop-in

1. **Detail slides, it doesn't switch.** A fine page first appears in exactly the
   shape and colour of the coarse one, then moves to its own shape as you
   approach. Only distance drives this, so stopping halfway shows a still picture.
2. **Neighbours move together.** If one page arrives before the page beside it,
   their shared edge could tear open. So a group only starts to slide when every
   page it replaces is loaded and settled, and a shared edge has one position that
   both sides use. Going back out follows the same order in reverse.
3. **Late pages ease in** over 0.4 seconds. Only this case uses time. On the laptop
   the count of late pages must be zero.
4. **Grass and trees thin out from one fixed list.** A plant never moves or changes
   kind; it shrinks away as others widen to cover for it. The ground beneath takes
   on the grass's colour at the same rate, or fields would visibly brighten.
5. **Far trees become pictures, then part of the land's shape and colour.** The
   pictures include views from above and below. This is one of the two riskiest
   changes, so step 2 tests it on a real grove.
6. **The world's edge is a sea of cloud,** as in the trailer, so there is no hard
   end.

**The pop test.** Ordinary movement changes the picture too, so comparing one frame
with the next can't find every pop. Instead, at each change of detail the test draws
both versions from the same spot and compares shape, depth and colour. It also
compares streamed frames with the same frames drawn slowly, with every page they need
already loaded. They must match. A separate check looks for holes.

### Loading order and speed

- A background worker downloads, checks and unpacks. The drawing thread only
  copies finished pages into free slots, at most 512 KB a frame.
- Order: missing coarse land first, then whichever page will be needed soonest at
  the current speed. Pages load on all sides, so turning round is safe.
- A page is only dropped when nothing finer depends on it.
- The camera's top speed is 0.3 x its height each second, from 100 m/s near the
  ground up to 2,000 m/s. "Height" means distance to the nearest surface, so a
  tower or the underside of an island counts too.

With every cell a different file, using Astra's corrected numbers:

| | Download | Copied per frame |
| --- | ---: | ---: |
| 100 m/s near the ground | 4.1 to 6.5 MB/s | 76 to 109 KB |
| Dive from 16 km, average | 7.9 MB/s | |
| Dive, worst moment | 23 MB/s or more | 476 to 656 KB |

- **The dive is the hard case,** not the flat run. It takes 18 seconds and brings in
  about 142 MB. Its worst moment can pass the 512 KB limit, so pages for a dive are
  asked for earlier. That moment comes about 5 km up, so slowing down near the ground
  wouldn't help.
- On the laptop the files come from the laptop itself, so download speed is no
  limit. Over the internet, a fast dive would look soft for a moment.

### Where Codex and I differed

Codex first proposed keeping all nine places fully in graphics memory, so that flying
needs no network. After seeing the real room sizes it withdrew that: the shapes alone
are about 450 MB before any coarser steps. We now agree on this:

- **Normal run:** copies share pages, and the far shapes of every kind of zone stay
  loaded. Astra put the first nine places at about 9 to 23 MB. Nine Dragon V1 adds more.
- **Honest run:** every cell is a different file. Nothing is shared, and the same
  pools must stream and evict for the whole flight.

## 8. Renderer, shaders and frame budget (proposed)

Evidence and sources: [platform.md](../research/platform.md),
[unreal.md](../research/unreal.md) and Astra's shader design,
[codex-custom-shaders.md](../research/codex-custom-shaders.md).

### What it is built on

- **Our own thin renderer in Rust.** Not Bevy, which takes over the frame loop and the
  memory, the two things this project must control.
- **It talks to the browser's WebGPU directly where it has to.** wgpu 31 can't compile
  shaders in the background, and rule 3 depends on that. wgpu stays for native tests if
  the two can share code; step 1 decides.
- **It draws from a background worker from day one,** so nothing on the page can
  hold up a frame.
- **No WebAssembly threads at first.** They still need nightly Rust. Separate
  workers download and unpack, then hand finished pages over without copying.

### Every zone's own shaders

**Authors write shader graphs in TypeScript,** in the style of three.js's own shader
language. They can move points, invent their own lighting, and make their own water,
glow, haze and sky. The cook turns each graph into GPU code.

**Why graphs and not raw shader code:** the cook must work out a shader's cost, bake its
far look and make a simpler version. It can only do that with code it can read. Both run
equally fast. **When a graph can't say something,** the author can drop in a small piece of
raw GPU code as one step of it, checked by the cook. If a shader still isn't allowed, the
build stops and names the line. It never swaps in an engine material quietly.

| Distance | What you see |
| --- | --- |
| Past 1,000 m | Baked look; nothing compiled |
| 1,000 to 240 m | Baked look; real shaders compile in the background |
| 240 to 160 m | The two blend, driven by distance only |
| Under 160 m | The zone's real shaders |

- **The baked look is alive.** Waves, wind and pulsing light keep moving at any
  distance, in step with the real shader, so the blend doesn't show.
- **Late means baked, not broken.** A shader that misses its moment waits until you
  leave and come back. It never pops in. The long flight counts it as a failure.
- **Up to eight shaders share one group,** compiled as one job. A zone gets at most 8
  groups and should aim for 4. At most four zones draw their own shaders at once.
- **Old shaders are dropped.** At most 192 groups are kept, about 100 MB, so 6,561 zones
  never pile up. At most 32 draw at once, counting every variant.
- **A mover far from home** could bring a fifth zone's shaders along. The cook checks for
  that, and gives such movers a shared shader or refuses the layout.
- **The old graph system cost 4 to 5 times more per draw** than plain shaders, because
  of work done for every object. Here nothing is done per object.

**What a zone may use (first guess, tuned in step 2):**

| Limit | Aim | Most allowed |
| --- | ---: | ---: |
| Shader groups in a zone | 4 | 8 |
| Shaders in a group | 8 | 8 |
| Graph steps in a group | 1,200 | 1,200 |
| Graph steps in one shader | 600 | 1,200, for one ground shader |
| Textures in one shader | 8 | 16, for the same one |
| How far a shader moves a point | | 2 m; more is a mover |

Heavy shaders therefore share a group with fewer others. The cook also times each group in
Chrome. If one is too dear, it splits it, simplifies it, or stops and names the line.
Tints and settings don't count: a hundred colours share one shader.

**The clean rooms should mostly fit.** Together they use 638 GPU programs today, but that
counts passes we don't need: only 25 of Sky Reach's 61 draw its world. Two thirds of all
638 converted to the new kind of shader code automatically.

**What a zone can't do:** its own drawing passes, its own depth, or its own simulation on
the graphics card. See-through water and mirrors are allowed, but must be declared.

**Can Chrome compile that fast?** Measured on this laptop, while it was busy with other
work, using real groups of eight shaders that were all different:
[custom-shaders.md](../research/custom-shaders.md).

| Question | Result |
| --- | --- |
| How many groups a second? | 11 to 16, with 16 going at once |
| Can it keep that up? | 12 a second for 4 minutes |
| Frame timer late meanwhile, no screen attached | 181 of 29,092 |
| Does graphics memory keep growing? | No: 515 MB, back to 516 MB after |
| First use of a new group | 1.5 to 3.3 ms usually, 64 ms at worst |

- **It is fast enough only by starting early.** Zones with 8 groups each need about 7
  groups a second at 100 m/s. Loading starts at 1,000 m, soonest-needed zone first.
- **The worst case is a dive onto a crossroads.** Four zones then need all 32 groups at
  once, with 4.6 seconds to go, and Chrome needs about 4.7. So a dive looks 5.35 seconds
  ahead, about 1,250 m, and asks for those first.
- **That is why a zone should aim for 4 groups.** Zones with 8 are allowed only after cold
  dives, sharp turns and diagonal flights pass with nothing late.
- **A slower computer** would show the baked look for longer.
- **Not proven yet:** if those late timers were real frames, 0.6% would be six times our
  pass mark, and a 64 ms first use is a visible hitch. Step 1 repeats the test on a quiet laptop, in a visible window,
  with each new group first drawn on a tiny hidden picture.
- **Compiling the ordinary way** held up frames by about 0.9 seconds per group, even in a
  background worker. So the background way is a must.

**A shader could still hang the graphics card.** Every one is tested in a throwaway
browser before it ships. If the card is lost anyway, the engine restarts it, shows the
baked world first, and keeps the suspect shader switched off.

### Suns, skies and halos

- **Every surface is lit by its own space's sun,** even when seen from another zone.
  That costs one 128-byte row for each space.
- **A halo and a thin haze** follow each zone's edge. Together they may cover at most a
  tenth of the picture. There is no solid dome, so you can always see in and out.
- **The sky behind you is the local one,** and blends as you cross the road. The road
  has its own neutral light.
- **Ink lines and other full-screen looks,** as in Nine Dragon V1 and Driftwood, move
  into the zone's surface shaders, since several zones share one picture. If that
  doesn't look right, one shared pass reads which zone each pixel belongs to.

### Things that move

I counted 93 kinds of moving part. Five building blocks cover 85 of them:
[movers.md](../research/movers.md).

| Block | Kinds | What it is | First demo |
| --- | ---: | --- | --- |
| Track | 28 | Position worked out from the clock | **moving** |
| Switch | 25 | A move that someone starts | at rest |
| Craft | 12 | Steered by a player | parked |
| Line | 11 | You ride or hold it | scenery |
| Flow | 9 | It pushes you | its look only |

- **Tracks run in the first demo,** because they affect the pages, the culling, the bake
  and the far view. Trains, airships and the whale move even kilometres away.
- **They need no network messages.** Everyone works out the same place from the same
  clock. I timed 19 billionths of a second each in native Rust.
- **They can cross zone borders,** and load by the whole box they sweep.
- **Solid riding, switches and steering** come with walking.

**Zone logic.** The other eight kinds need code: four in Cratefall (the crane, the
Drowned Locks, the ball run and the see-saws), the sandworm, the flying town, the
Maelstrom and the storms. Each zone may carry one small WASM module.

- **From WASM host V2 we keep** the script budget, the byte check, the replay test and
  Jake's rule that a call goes in once and comes out once, with no trips to JavaScript
  in the middle.
- **We add** scripts that can drive solid things, which V2 can't do.
- **We drop** commands made for one feature, such as horse taming.
- God mode doesn't run zone logic. The format has its place from the start.

**Physics is Rapier** (Jake: "i dont want to write our own physics"). `crates/physics` puts
it over the solid shapes that stream in, with fixed memory: walking, flying with collisions
and noclip now, climbing and the hoverboard later, loose tumbling things last. The same code
gave the same answers in Node as natively, which the server needs. Ours are only the
streaming, the speeds and the feel. `crates/touch`, our first own version, goes when Rapier
has passed in the page.

### How a frame is drawn

1. Pick the pages for this camera, and copy in the few that just arrived.
2. Work out where the nearby movers are. The graphics card does the distant ones from the
   clock, so their positions don't eat the loading budget.
3. The graphics card drops what is out of view, and writes one draw list per group of
   shaders.
4. Draw solid things, then leaves and grass, then water and glass.
5. Add sky, halos and tone, and show the frame.

If a list would overflow, the engine picks coarser detail before drawing; it never cuts
a list short. Nothing is drawn object by object, so more zones in view doesn't mean more
draw calls. In a test on this laptop, 10,000 separate draws took 4.8 ms, and one draw
with 10,000 copies took 0.5 ms.

### Budget for one frame

120 FPS allows 8.33 ms. These are targets, not results:

| Per frame | Laptop | Phone |
| --- | ---: | ---: |
| Graphics time | 4 ms | 5 ms when cold |
| Our own code | 3 ms | 3 ms |
| of which loading work | 0.5 ms | 0.5 ms |
| of which movers | 0.4 ms | 0.4 ms |
| Triangles drawn | 2 million | 600,000 |
| Draw calls | under 100 | under 100 |
| Screen scale | full | about 0.7 |

**The triangle budget is tight.** Astra's model puts about 2.1 million triangles in
front of a level camera, before hidden ones are dropped, and 1.5 to 2.6 million when
looking down from 25 km. That is before better tree crowns, stacked floors and movers.
Steps 2 to 4 measure how many really get drawn, and whether sorting them fits in the
4 ms. Four rooms draw more than 2 million today, even on phone
settings: Sky Reach 3.4 million, Mossgate 2.7, Nalati 2.4 and Brasscap 2.4.

## 9. Running it on the laptop (proposed)

One command builds everything, starts a small Rust server on localhost and prints
the address to open in Chrome. The server hands out the page and the shard files.
It can slow itself down on purpose to imitate a phone connection, and later grows
into the multiplayer server.

| Part | Job |
| --- | --- |
| `sdk` | TypeScript: what a zone author imports |
| `wshard` | The command that builds, previews and checks a zone |
| `format` | Reads and checks shard files; shared by all the rest |
| `cook` | Turns a scene pack into `.wshard`; builds the world file |
| `engine` | Pages, shaders, movers, streaming, camera and drawing |
| `client` | The WebAssembly page |
| `server` | The localhost server |
| `flight` | Flies the long flight in Chrome and writes the report |
| `zonegen` | Makes the 6,561 different test zones |

**The tools are installed.** rustup with Rust 1.100.1, its WebAssembly target,
wasm-bindgen 0.2.130 and wasm-opt 134. I built a small function with them and ran it.
They sit beside the Homebrew Rust, which other projects still use, and this repo pins
its own version.

**In flight:** mouse to look, WASD to move, Q and E for down and up, the wheel for
speed. One key each for the long flight, the honest run, phone mode, and an overlay
with frame time, memory, pages and shaders.

### Phone tests, all on this Mac (settled)

Jake, 2026-12-22: no test page on a real iPhone. Use the iOS Simulator, Safari, WebKit,
and Chrome slowed down to act like a phone.

| Tool | What it can tell us |
| --- | --- |
| iOS Simulator | Nothing: its Safari has no WebGPU (tried on 26.5, 27.0) |
| Safari on this Mac | WebKit's own limits and faults |
| Chrome with a slowed processor | Our code fits a phone's 3 ms |
| Phone mode in the engine | It fits a phone's memory and triangle limits |

**What none of them can prove:** they all draw with this Mac's graphics chip. So
a real phone's graphics speed, heat, memory limit and true 120 FPS stay unknown until
someone opens the demo on one. The plan says "ready for the phone", not "120 on the
phone", until then.

## 10. Order of work (proposed)

Each step has a mark to hit before the next one is trusted.

| Step | What you see | Done when |
| --- | --- | --- |
| 1 | A test page on the laptop | 120 FPS, also while compiling |
| 2 | Three small, hard pieces | No cracks, no pops |
| 3 | Glowfen, built from its code | The whole path works end to end |
| 4 | Nine Dragon V1, and 81 zones | It fits in 4 ms; format frozen |
| 5 | 6,561 different made-up zones | The long flight passes |
| 6 | Sky Reach, Pine Hollow, Nalati, village | They look right; no pops |
| 7 | All nine zones and the village | **First demo:** both runs pass |
| 8 | Phone checks on this Mac | Passes in WebKit and slowed Chrome |
| 9 | Other players, heroes, movement | Gets its own plan |

- **Step 1** is two small tests: a steady picture at 120 from a worker, and the real
  compile test with shaders that are truly different, counting frames that reach the
  screen. It also opens in Safari, to see what WebKit can't do.
- **Step 2 is the one that can sink the design,** so each piece is tested alone: the edge
  of one Sky Reach island with three steps of detail, one Pine Hollow grove, and one
  moving, glowing surface blending into its baked look. Pages arrive in every order, late,
  and while the camera reverses.
- **Step 4 freezes the format,** so it holds the worst cases: one detailed level of Nine
  Dragon V1 with all nine levels in simple form, a mover that crosses a border, and a
  flight over 81 made-up zones with the nine heaviest side by side.
- **If sliding detail fails in step 2,** detail swaps under the pixel limit instead.
  That can still flash on sharp edges, so Astra gets the problem first.
- **Beside step 2,** we write a small program that replays a flight page by page and tile by
  tile. It gets real data from step 3 on, and has to stay inside every pool.
- **Step 5** goes to 729 zones and then all of them. It also breaks things on purpose:
  lost, late and damaged pages, and a lost graphics card.
- **Moving the rooms over starts beside step 3,** as soon as the SDK can build Glowfen.
  Each room is separate work, so several Opus agents can do them at once.

### Progress

| Step | State |
| --- | --- |
| 1 | Engine's own work: 0.4% of frames over 8.3 ms in the quiet. Card: 10% over, |
|   | probably clocked down; the test that settles it is ready |
| 2 | Cracks are checked at every cook. Copies now grow in flight. Flicker of |
|   | see-through leaves: cure built, picture proof open |
| 3 | Done: Glowfen goes the whole way from its code |
| 4 | Full 81 x 81 online with ten kinds, 700 MB. Goal 240 MB: smaller file form |
|   | and lighter zones are being checked |
| 5 | Worlds of 9 to 1,000 kinds are made. 32 and 100 kinds fail on download |
|   | and disk, because every kind is loaded at the start |
| 6 | Ten built, crossable and online; being made lighter without a change in look |
| 7 | Not started: needs steps 1, 2, 4 and 5 |
| 8 | Loads and flies in Safari's engine at phone size; not smooth yet |
| 9 | Rook walks and rides; spirit, others not |

### What comes next (approved by Jake, 2026-12-23)

1. **The low-poly look in busy corners.** The pool for shapes is 92 to 98% full by Pine Hollow, so
   land stands at 0.39 and copies at 0.60 of the wanted detail at full screen. The way now: what is
   out of view gives way first, which needs no more memory and helps every size. A bigger pool
   (about 1,016 MB, only with 32 GB or more) comes only if it adds much on top. Zones that cost
   less there stay on the list.
2. **No zone is loaded before it is needed.** Everything in the 5 x 5 cells still comes ahead at
   full line speed. Done when 32 and 100 kinds pass the disk and download gates.
3. **The smaller zone form goes online,** when it looks the same and gets sharp as fast as today's,
   on the phone too.
4. **120 FPS proven in the quiet,** and the card's rest made cheaper, the glow first.
5. **The last jumps and flicker,** in release 28.

Then the spirit and the hoverboard, once 1 and 2 are online.

**In the plan for good (Jake, 2026-12-23: "We need all of this too"):**

- **Playing:** the spirit seen from behind, turning into each zone's hero at its border, the
  hoverboard, climbing, gliding, swimming, lifts and moving platforms, one ride per world (horse,
  camel, boar, elk, sailboat, flying ship), crates and barrels that tumble. First Cratefall's hero with the
  third-person camera, then the spirit with that hero's moves
  ([characters.md](../research/characters.md)).
- **Other people:** one Rust server on this laptop, then many walkers at once (1,000 cost 21 to
  27 ms a step today: several cores or fewer steps), then online for real.
- **A native app:** the same engine without a browser, on the Mac first, after the first demo.

**Only after the recook has closed the cliffs: getting off in tight places.** Whoever gets off a mount
is put to its left or right, behind or before it, or where the saddle was. If none of these has
room they stay up, and the page says "No room to get off here." On an elk in Pine Hollow that
happens in 1 of 100 tries, nearly always without need. A wider search (eight ways round, sliding
down a slope, under rock that is open behind) brought the refusals from 104 to 6 in 10,300 tries.
But more riders then passed a wall (13 instead of 4) or were trapped (14 instead of 8). They got off
in pockets in the rock, where they had been refused before. When the cliffs are closed there are
fewer such pockets, so the traps should shrink by themselves. Then look at the wide search again
(`a436ec84`), not before.

Who owns which folder, and the formats between them: [architecture.md](../architecture.md).

## 11. Who builds it (settled)

Jake, 2026-12-23: no more Astra, and at most seven Opus 5.6 subagents at once. Opus does the
engine, the SDK, the cook, the zones, the measuring and the reviews. Work that has no agent waits
with its state saved and is taken up when a place is free.

The benchmark never changes while a target is worked on, so a win is a real win.

## 12. Biggest risks

| Risk | What we do about it |
| --- | --- |
| Compiling makes some frames late | Step 1, on a quiet laptop; then Astra |
| Rooms use more shaders than allowed | Merge look-alikes; split or simplify |
| The blend to the baked look shows | Step 2, with water, leaves and glow |
| Sliding detail tears or can't be built | Step 2, before anything big |
| Porting every room's shaders is slow | Glowfen first; several agents at once |
| Room code is tangled with its game | Copy the world part; Cratefall last |
| Far trees and islands visibly change | Step 2, on real trees and rock |
| Too many triangles in view | Timed at full load in step 4 |
| Page or texture pool too small | Replayed with real data from step 3 |
| A steep dive outruns loading | Look further ahead when diving |
| Pine Hollow's forest is too heavy | Lighter trees; first room in step 6 |
| Nine Dragon V1 is too big | Tested in step 4, before freezing |
| A real phone behaves differently | Unknown until one opens the demo |

Astra's reviews: [version 1](../research/codex-plan-review.md) and
[version 2](../research/codex-plan-review-2.md).

## 13. Decisions from Jake

Nothing is open. All settled on 2026-12-22:

- **World:** each zone keeps its own light, fixed at its best time of day. Nine Dragon V1 is
  the nine stacked levels. The first demo is the eight rooms, the village and Nine Dragon V1.
- **Lighter zones come first,** and they must look the same. All ten go from 688 MB to under 240.
  All kinds stay close to the start: no regions. The `.tables` files may go online.
- **No download walls.** Everything in the 5 x 5 zones around the player comes ahead, at full line
  speed, never on demand; with ten kinds that is all ten. What is seen only sets the order. Play
  waits for all of it; a second button, "Fly early", works once every kind is there in simple form.
- **After the size:** the spirit with its hoverboard and multiplayer, then a smooth iPhone.
  Multiplayer runs on this laptop first, then on the VPS.
- **The 120 FPS test** opens a visible window on 2026-12-22 at night, while nobody uses the Mac.
- **Rides:** roads and village, hoverboard. Sky Reach, flying ship. Pine Hollow, elk. Cratefall,
  its own hoverboard. Signal Dunes, camel. Brasscap and Nalati, horse. Driftwood, sailboat, and
  a manta under water. Mossgate, boar. Nine Dragon V1, neon hoverboard.
- **Sky Reach** on the grid gets two wide sky roads, bigger and flatter islands, and about a
  third of the small filler islands. The original stays, to compare.
- **Testing:** phone tests run on this Mac. For the real 120 FPS test, Claude finds a quiet
  moment itself by asking the other agents on the Mac to hold their heavy work.
- **Code:** commit and push on `main`, early and often. The repo and this page are public.

## 14. What changed while building

Newest first. Each line says what the plan said, what happened, and what replaced it.

- **2026-12-25, why Signal Dunes looked like another game, four causes, all curable in the page.** One: light from sky
  and ground was multiplied by the cook's share of open sky, which the original doesn't do; houses in shade came out
  almost black. Two: the engine drew no shadow of one thing on another at all, the sun was one number per corner; now a
  picture of depth from the sun is drawn near the viewer. Three: beyond about 60 to 175 m every zone's own shader is
  switched off and far shapes have only a colour per corner, so cracks in cliffs vanish. Four: a corner's glow is stored
  as colour and strength, and the page blended both apart and multiplied afterwards, so folds in far rock shone. One and
  two are seen in a trial page; three and four are written. Release 43.
- **2026-12-25, the wood has two prices, and why.** Draw lists were handed out in the order files arrived, so boughs were
  drawn sometimes before trunks and sometimes after. Before costs 1.19 million clocks of the card more, about 0.8 ms.
  Now solid things come first, always: 8 of 8 jumps on the cheap level, where release 41 had 5 of 7 on the dear one.
- **2026-12-25, prices are given in the card's clocks beside milliseconds.** The card changes its speed while measuring,
  so milliseconds scatter ten times more than clocks do.
- **2026-12-25, eleven tests had never run,** because they stood in parts that are only built for the browser or in
  files nobody named. They run now, and the end run refuses a test that isn't on its list.
- **2026-12-25, release 41 is live, and from now on a release has one theme.** 41 began with about twenty things and six
  made it. So 42's list closed at 06:01 with five things that are all about looks (`docs/release-42-list.md`); lifts, the
  Deep, the sea of cloud, Brasscap and the sleeping zones go into 43, each once it is proven.
- **2026-12-25, trees don't work as cover in a wood.** Letting single trees hide what stands behind them left out 1 % of
  the pieces in Pine Hollow from above, 4 % on the ground, 4 % in Mossgate and 21 % in Driftwood's camp. The bar was a
  third. It is dropped before its price was measured. What the time in the wood is spent on is measured first.
- **2026-12-25, sleeping zones are written, not yet seen in a browser.** Computed from the ten real zones, what stays
  per kind falls to about 1 MB for 100 kinds and 10 MB for 1,000, where it was about 225 MB and 2,250 MB. The
  inhabitants' worker still loads its walking texts for the whole world, about 64 KB per kind, and follows.
- **2026-12-25, why a place sometimes looks coarser than a minute ago.** When a place comes into view, detail falls, the
  pieces load, and detail rises again, but only if the picture's list of triangles is then less than 84 % full. Pine
  Hollow's wood lands between 82 and 85 %, so the last per cent decides whether it rests at 0.78 or 0.85 of its detail.
  In the last comparison release 40 came out coarse in 2 of 6 openings and 41's page in 1 of 6. One mark for every rest,
  without such an edge, is the first item of 42. 41 keeps 40's rule.
- **2026-12-25, both cures for flickering leaves and ships wait for 42.** The page with both came to rest coarse in 8 of
  14 openings, release 40 in 4 of 19 over the night. Reading the code found no fault in the cures, and the difference
  isn't explained. The cure for 8 GB machines (the middle pool) also waits: its page was never tested as a whole.
- **2026-12-25, only Mossgate is new in 41.** Brasscap missed its price by 0.002 ms, Pine Hollow and Cratefall aren't
  through their checks. A zone goes in when it has all its yeses, not when a release is due.
- **2026-12-25, a hundred kinds of zones would still fill memory.** Three things stay for every kind that was ever open:
  about 2 MB of facts in the drawing worker, 222 KB of lists in the first loader, 38 KB of walking texts. The rule is the
  same memory for 9 or 1,000 kinds, so zones out of reach will fall asleep. The facts' part is written, its unit tests
  pass; the other two follow.
- **2026-12-25, about half of what the wood draws is hidden.** Counted once, at rest in Pine Hollow: something solid
  covers 49 to 57 % of the pieces drawn. How much of that can be left out, and whether it saves time, is measured after 41.
- **2026-12-25, page and people's server belong together.** Both carry a number made from the code for walking and for
  messages, and a server turns away a page of another release. So every release builds its server from the same commit.
- **2026-12-25, release 40 is live, with six new zones instead of ten.** All ten were cooked with one set of rules, but the
  last checks held four back, which stay as on 39.1: Sky Reach was a third heavier from 500 m, Pine Hollow had slabs of
  rock in the meadow, Cratefall's outer cliffs were nearly black, and Mossgate had two places nobody can walk out of. The
  causes are known. Two came from changes in the zones' sources and would have shown in minutes, so a small program now
  compares every painted picture and all newly drawn surface with the last pack before a cook. Mossgate's came from a rule
  in the cook that made moss solid; the walk that found it took an hour and came last. It comes first from now on.
- **2026-12-25, the price at the two dearest places is the first job of 41.** By turns on an M5 Max, 40 costs what 39.1
  costs, give or take 0.1 ms. The village's middle takes 4.5 ms, but Driftwood's camp 13.5 and Pine Hollow's wood 13.1.
  120 pictures a second need 8.3.
- **2026-12-25, the web host is slower per request than our test line.** On the live page the ground was missing for 2.5 s
  on foot in the village; the same visit against our own server, at 50 Mbit/s, missed nothing. The test line only had a
  speed. It gets the host's delay per request too, and the ground on the way moves to the top of 41.
- **2026-12-25, how the loading cure ended.** On the large pool, what is in view loads for the detail shown, below 90
  degrees a second, and turning looks again after 2 degrees instead of more; the phone gets the 2 degrees and its own
  rule for detail. Rests with something missing on the phone: 40 of 80 before, 1 now. The middle pool was left out by
  mistake of scope; its cure is ready for 41 (51 of 80 before, 0 with it).
- **2026-12-24, loading follows what is shown, not only what is wanted.** When the memory for land and models got nearly
  full, the goal turned coarser at once, but the picture kept its finer detail for a while. Whatever came into view just
  then was missing, for almost a second at one place in Sky Reach. The counter for such gaps had the same blind spot and
  found 40 of 477 pieces taken away on purpose; the new one finds all of them. So the earlier gap counts don't hold.
  The cure: what is in view loads for the detail shown, and only what is out of view follows the coarser goal. It is
  written and being measured; release 40 waits for the result.
- **2026-12-24, a fast flight can run into the web host's limit.** Flying off right after "Fly early" asks for about 6,000
  pieces in 160 seconds, twice a calm visit. In a test with a server that refuses after 1,500, the page went on by itself
  and was whole in the end, but it didn't say why it waited, and whoever landed hung in the air for 13 and 41 seconds.
  For 40: the page says so, and the ground comes first after a pause. For 41: fewer requests, and the ground fetched on
  the way. That last part was meant for 40, but a test on the ten real zone files was red: a landing needs up to 95
  pieces straight below, not a few, so they have to be asked for in groups.
- **2026-12-24, the server for other people goes onto Jake's own machine.** The plan had it as a late step with a machine of
  its own. It runs there now, not yet reachable from outside; its own address is still to come.
- **2026-12-24, whoever gets under the ground gets out again.** Closed models stop most of it; for the rest the walker is to
  be put back on the ground after a few seconds. Cratefall's crag blocks also got a bottom. Not tested to the end yet.
- **2026-12-24, all ten zones get cooked once more, together.** Late faults turned up one zone at a time, and each cure
  wanted a cook of its own. Instead every change to a zone went onto main first (`docs/next-cook.md` lists them), the
  zones are frozen at `fa63af48`, and one version of the cook makes all ten. Mossgate comes first, as proof. What the cook
  itself may still change: what makes a hole, and nothing else.
- **2026-12-24, from 500 m on, everything may be 2 pixels off.** The stricter rule of the recook made the far view
  heavier than 37's without anybody seeing a difference. In Brasscap the far rule brings it back to at most 3.4 % over
  37. Small plants in crowds take 37's rule from 60 m on.
- **2026-12-24, wide blocks went too early.** The distance at which a thing leaves counts from its middle, so whoever
  stood at the end of a wide block of small things saw them shrink beside them. No such block in Sky Reach starts to go
  nearer than 250 m from its outermost piece now, and Driftwood's walls under the road stay whole up to 1,600 m. The
  loose straws of the Village's roofs do the opposite: from 60 m on they are gone, because they looked like a noisy ring.
  Seen on the zone files before the cook only; the pictures from the cooked files are still to come.
- **2026-12-24, prices get measured in one shared quiet half hour.** With cooks running, the card keeps a low clock
  (540 to 860 MHz) that follows the scene, even when nobody else draws. So two versions measured in turns still can't be
  compared well. All prices for 40 wait until the last cook is done, and then run in one row with everything else at rest.
- **2026-12-24, release 39.1 online (18:34), engine `63bc7c7f`: when GitHub refuses, the page waits and goes on.** All
  zones share one pause (5, 10, 20, 40 s, with one single byte as the question whether it goes on), the people's files
  and the page's own files have one each, and the page says that it was asked to slow down. Whoever was here before gets
  the page from what the browser kept. Until the picture is sharp, small requests, after that larger ones.
  **Proof.** Whole visits at 50 Mbit/s until all of the world was there: 2,600 to 2,920 requests in Chrome and 2,480 to
  2,540 in Safari's engine, none refused. With a server that refuses after 1,500 in 60 s: 16 refused requests in 75 s,
  nobody asked twice within their pause, and all of the world came. Refused at seven different moments, in both engines:
  each time it waited, said so and went on. Somebody played the finished page for 162 s: after 30 s, everything near was
  sharp within 1.3 s of each landing, turn and jump.
  **Known faults.** In the first seconds after "Fly early" near things still get denser. The played visit made 6,030
  requests, twice a plain one; why is being counted. Whoever flies into a hill and mounts there falls under the land, as
  in 39.
  **What the checks taught.** Three of its reds were the check's own: it refused without being asked to, a name was
  wrong that only a real visit reads, and it took a refused request for a whole file. A type check over the page's tools
  is one of the tests from release 40 on.
- **2026-12-24, the recooked zones may not get heavier.** Closing holes and keeping thin parts also kept what nobody
  sees: Mossgate's daisies had 274,000 triangles at 250 m instead of 15,000, Nalati's shrubs 1.6 million at 500 m instead
  of 0.6. The first alarm was wrong by its measure: `cook compare` adds up a world of 6,561 copies of one zone, hidden
  things included, so its "261 % of the limit" for Sky Reach isn't what a card draws (37's: 13 %). The gate is now one
  zone alone, all round, at 250, 500 and 1,000 m: at most 15 % more triangles or clusters than 37, and more only after the
  card has measured it. A ring that opened from 64 m on brought a check for every ring-shaped thing.
- **2026-12-24, the card's room for hiders is too small, also online.** What hides other things has 8,192 places. Dense
  spots want 10,000 to 15,000, and the surplus was dropped at random. With room for all, Brasscap's middle draws 32,700
  clusters instead of 45,400 to 66,400. For 40, with the largest kept first should it ever be full again.
- **2026-12-24, GitHub refused the page (429), and the first cure made it slower.** After many scripted visits in a row
  GitHub Pages answered this Mac with "Rate limit exceeded" for about five minutes, also for `index.html`. A first
  visit with release 39 makes 6,200 (Chrome) to 7,700 (Safari's engine) requests in its first minute, counted at the
  server (the replay had said 4,400 and 5,300), because every small gap between two wanted pieces splits a request. What replaces it, for 39.1: all loaders share one pause when the server refuses, and
  the page itself is kept on the computer and says that it waits. The third part, fewer and larger requests, halved
  their number, but in ten clean visits in turns the picture was sharp after 20.3 instead of 16.2 s in Chrome and after
  26.5 instead of 18.6 s in Safari's engine: 29 and 47 MB came along that nobody needed yet. The replay had not shown
  it. So: small gaps until the picture is sharp, larger ones after that, and a real visit decides, not the replay.
  What was asked for before a turn moves up when it comes into view, and once the picture is sharp, what nobody sees
  comes in at most 8 requests at once. Measured in turns at 50 Mbit/s with equal load: 3,300 to 3,700 requests in
  Chrome and 5,000 in Safari's engine, the picture as early sharp as in 39 (17.6 against 18.4 s in Safari's engine), and
  after a sudden turn as soon whole (4.0 against 3.9 s). The first aim, 3,500 for a whole visit, is dropped: the
  shared pause and the kept page are the cure, fewer requests only make it rarer.
- **2026-12-24, "nobody gets stuck" has a yardstick.** At the end of a walk and wherever somebody counts as inside, eight
  directions are tried with and without a jump, for 10 s in all. Who doesn't get 3 m away is stuck, and none may be. In
  600 walks a zone, today's files: 0 in Brasscap, Glowfen, Mossgate, Nalati, the Village and Signal Dunes (the bottom of
  a cleft there is a trap that none of the walks reached; it gets a stone), 2 in Cratefall (plant cards that were solid by their name, cured in the zone), 6 in
  Pine Hollow (cliffs open at the back, 0 on the new file; by the final rule 3, all one walk), 4 in Sky Reach (whoever
  fell before they ever stood hung in the air; with the walker's cure 0), 0 in Driftwood with water. F frees everybody.
- **2026-12-24, the recook's gates.** Every model is compared with its source from twelve distances, worst first. A zone
  passes with fewer red things than release 37's file and none nearer than 200 m that isn't as red there. What is nearer
  than 60 m and no worse than online today goes on the list for afterwards; what is visibly worse is looked at. Pictures
  found what no number showed, and each became a rule: flower heads turned into flat scraps (fields are never made
  coarser than in the last release), pines lost their branches at 218 m (a branch goes only where it is under half a
  pixel wide), strips turned at an angle lost their edge, and Glowfen's big lanterns lost their glow (the check that
  a look doesn't change with distance now has to run; "not checked" counts as red). Until 500 m a missing piece over 10
  pixels long that 37 has stops a zone; farther out only if it is over 2 pixels wide or in over 100 copies.
- **2026-12-24, release 39 online (14:27), engine `81cb582c`: what stands behind you is there when you turn round.**
  On a computer, shapes that were let go behind the camera now come back when one looks that way again: in eight zones
  41 of 160 looks round had gaps before, none now. Phones and computers with little memory don't have it yet, because
  there it takes distance from other things. After a jump on the map the right sky comes soon, also where it was plain for
  up to 2.7 s. The people played by the computer ride lifts and no longer wait there for long. The list of the world
  takes 7 MB of memory instead of 36. Whoever got a coarser picture after a lost graphics card gets one fresh try at
  full quality. If a file of a zone is missing online, the page names the zone, goes on, and sends one report with the
  file's name. The ten zone files are those of the release before.
  **Proof.** 939 tests without the card on `81cb582c`, 42 on the card, 548 again after main was joined. 600 random walks
  in each zone, beside 38: 7 end inside something (38: 6), none is stuck for good (38: 1, in Driftwood; the 4 and 3
  counted in Sky Reach fell off right at the start and hung in the air), 94 put back out of a hole (75; 9 of these 19
  more in the Village, which was chance: 17.2 on average over 20 runs, 38 has 18). `early.ts` in both engines, with marks that change all the time: no whole
  file. Three lost cards in a row, and a zone's file that is gone, the latter with 20 inhabitants after 23 to 25 s.
  Played for four minutes: no gap, no message, no error.
  **Known faults.** Turning slowly in Signal Dunes costs 0.8 ms more on the mean, 0.3 at the 99th percentile. In
  Brasscap's Long Drop one sees only the cage's roof (the other half comes with the recook), and its Powder Hoist leaves
  without whoever stands in the middle. Who mounts the boar sees a second one until they look away. The mouse
  stands still for 175 ms when the music starts. A hitch of about 0.2 s soon after the start has another cause than we
  wrote at first: when Chrome paints the small map for the very first time on a computer, it builds its own drawing
  programs and holds the graphics process for 207 ms.
- **2026-12-24, release 38.1 online (13:19), engine `c6ba4d2b`: zones load to their end.** Twenty minutes after 38 went
  up, a visit to the public page found that it gave up Pine Hollow and Signal Dunes after a minute and said that a new
  version of the world was there. There was none. GitHub Pages keeps each file on several servers, each with a time and
  a mark (ETag) of its own, and every few minutes another one answers: four of the ten zone files changed their mark
  at 12:43:48, with the same bytes. The page asked for each piece "only if the file still has this mark" (`If-Range`,
  since `875606c5`), so the server sent whole files instead of pieces. 37 has the same fault. No check had seen it,
  because our own test server never changed a mark. Now the length of the whole file and the checksum of each piece
  decide. Proof: `early.ts` gives all files other marks from the first moment on. 38 gets 95 of 95 parts as whole
  files in Chrome and 112 of 112 in Safari's engine, 38.1 none. The rest of the page and the world's files are those of 38.
- **2026-12-24, release 38 online (12:20), engine `06a76f31`: life around you.** Up to 20 inhabitants walk, ride and
  climb in the zones around you, on a phone up to 6. Each has a name over their head and a small house beside it,
  which says that the computer plays them. They live in the page itself and wave. One can't talk with them yet. Real
  people don't meet yet either: that needs a server and Jake's yes. H calls an elk in Pine Hollow and a flying ship in
  Sky Reach. Who travels on the map while on the hoverboard stays on it. The board slides along a wall and no longer
  stops there, the ship and the boat no longer stop dead on level ground, and whoever hangs on a ladder beside the
  flying ship stays there. If the graphics card never answers at the start, the page opens itself again, and after
  three times it says what is wrong. The ten zone files are those of the release before.
  **Proof.** 334 tests of the parts that the last commit touched, and clippy, on `06a76f31`; all 911 on the commit
  before it, `3ba5dcb9`. The page's own program for the inhabitants takes the packed files that go online, and
  somebody is alive after half a minute. Played on those files: 20 inhabitants counted in the Village and in Mossgate,
  20 and later 14 in Brasscap, 6 at phone size; about eleven minutes of play in nine zones, the first five of them,
  with elk, horse and camel, on `3ba5dcb9`. 600 random walks in each of the ten zones end as with 37, number for
  number and at the same places: 6 inside something, 4 stuck for good. "Fly early" against 37, in turns on a
  busy Mac at 50 Mbit/s: 5.6 and 5.8 s instead of 9.0 to 9.7 in Chrome, 4.8 and 5.5 s instead of 6.9 to 10.2 in Safari's
  engine at phone size. What 200 people cost on the card has no number: the
  ones written here (1.67 ms, 2.49 with the old hero files) were taken while the card ran at a low clock.
  **Known faults.** Sky Reach has no floor: 478 of 600 random walkers run off its islands, the same as in 37. One can
  hang between steep rocks, most often there: jump while walking, or F, fly a little aside, F. A train in Brasscap can
  still push somebody through the track, 3 of 4,000 tries. On Cratefall's course lift, who waits until it stands at
  the top can't get off, probably because of the beam with its sign; walk while it still rises. After a jump on the
  map the sky is plain for up to 2.7 s in six zones. Inhabitants stand for long at Mossgate's lift and at Sky Reach's
  ferry. After looking round, distant mountains and islands can stay coarse until one moves: clear to see in Sky Reach
  from 60 m up, where far islands are loose triangles, and not in Cratefall. Leaves flicker. On a phone the loading text covers part of the WAVE button until all is here,
  and the inhabitants' program takes 36 MB there.
- **2026-12-24, release 38 was stopped twice before its upload.** First by the whole-zone check: all tests were green,
  but its walker couldn't go 8 ways in Brasscap, Driftwood and Sky Reach that 37 walks on the same files. A new rule
  that no train pushes anybody through a wall (`c89568fc`) also barred the way out of rock where nothing moves. Cured
  in `3ba5dcb9`, with a test. Then by the play test: with the files as they go online nobody lived in the world. They
  are packed, the engine unpacks the world file, and the inhabitants' own program refused it and ended without a word.
  All films of them had used the plain file. Cured in `06a76f31`: the program unpacks it, the page says so if it ever
  can't start, and the check before an upload looks whether somebody is alive. That check is red on the page from
  before.
  A third stop was the check's own mistake: `early.ts` took "the engine can fly" for "all is here". Cured in
  `38abff7f`.
  **What follows:** before a release everything is tried, filmed and played on the very files that go online, and the
  whole-zone check runs with every change of how somebody walks.
- **2026-12-24, three things stayed out of 38.** The cure for who hangs in the air: with it more people stay stuck in
  Sky Reach than without. The inhabitants' newest ways: more of them stand for long at the lifts. Mist before far land
  that hasn't its right outline yet: it is in, but off.
- **2026-12-24, tried and dropped: trees that hide what stands behind them.** Today only near ground and buildings hide
  things. A second small depth pass drew trunks, buildings and the leaf clusters seen in the last picture as well, and
  then sorted out once more. Measured in the wood of Pine Hollow, cell (34,35), 3456 x 1964, 8 rounds in turns, on a
  busy Mac (load 55 to 67), milliseconds on the card:
  - at 0.85 size: 10.16 without it, 11.99 with it. The main pass falls from 7.54 to 6.16, but culling with the new
    pass rises from 1.77 to 4.92. It saves 1.38 and costs 3.15.
  - at 0.25 size: 5.96 without it, 5.77 with it. It saves 2.03 and costs 1.83.
  - The best case was 1.70, measured with a list worked out beforehand, so without any price. The real pass reaches
    1.38 of it, as its list comes from the last picture and ends at 250 m. Its price, 0.76 million triangles, a second
    pyramid and a second round of culling, is larger than the best case at either size. How the price divides among
    the three wasn't measured.
  - The pictures were the same in 8 scenes at 3 places (wind, half turn, jumps, spoiled lists).
  Don't build it again unless its price falls below 1 ms at 0.85. The code is on the local branch `leaves-hide`,
  2842427d97afb87305dff4fdd989b0476d09118f, never pushed, off by default. Its last card test was never compiled.
- **2026-12-24, open: the list of zones and blocks still grows with the world.** The plan promises a fixed size for
  any number of zones. This list doesn't keep it. It has 7,680 rows, one for each zone and each block of 3 x 3 and
  9 x 9. Our 81 x 81 zones take 7,371, 82 x 82 would take 7,608, and 83 x 83 (7,773) doesn't start. So today's limit
  is 82 x 82. Nothing drops out below it, and a world above it is refused where it is packed. **The way out, not built:**
  a window of 81 x 81 zones that moves with the camera; a zone's row is what is left of its cell after dividing by 81.
  The card needs no more memory. The start, the rows of zones and blocks and the list of what is drawn all change. Not
  solved yet: which rows the far blocks of 9 x 9 beyond the window get. Not in 38.
- **2026-12-24, the morning release online.** The real horizon stands from the start: no coarse islands and no grey
  wedges. Three first visits a side, old and new in turns, 50 Mbit/s, medians: first picture 8.1 to 1.5 s in Chrome
  and 8.1 to 1.6 s in Safari's engine at phone size, "Fly early" 12.8 to 8.7 and 13.4 to 6.8 s, 77 to 50 and 80 to
  37 MB until then. Private windows keep what they loaded. The zones are 388 instead of 415 MB, by the small form
  alone. The Village's cart, haystacks and beehives are solid. The new Signal Dunes stayed behind: its check for
  places one can't leave wasn't finished in time, so 37's is online, and the new one comes with the recook.
  Known faults, all in 37 too: one can get stuck between steep rocks in Driftwood, Pine Hollow and Sky Reach; a train
  in Brasscap can push somebody through the track (268 of 4,000 tries; the cure for 38 leaves 3); the climber stops
  at the top of one ladder in Cratefall and at one edge of a ladder in Nalati; Brasscap's Powder Hoist can leave one
  behind; water gets folds after long play; thin things have gaps from far away; the board sticks to slopes.
- **2026-12-24, no cloud.** Cloud runs took old commits, piled up and lost their results with a change of login. All
  tests run on one Mac now, three heavy jobs at most, in one line.
- **2026-12-24, a check of all ways before every upload.** Old and new zone file are compared every half metre. Where
  they differ, a walker tries every step in both, and every narrow way there and back. With 600 random walks and a play
  test by hand it is the last gate.
- **2026-12-24, numbers only in turns.** A time for the start is written down only when old and new took turns at least
  three times in the same run. Otherwise the tool prints no number.
- **2026-12-24, release 37 online (01:31).** Ladders work up and down if you take them in the middle, Cratefall's course lift no longer loses you, and Mossgate's pond ends at its bank, and so does the lake in Cratefall. 415 MB for ten zones.
  Not in it: private windows in Safari, a faster "Fly early". Known faults: Brasscap's Powder Hoist leaves you behind if you stand in its middle (as in 36); ladders are right only if taken in the middle: from an edge 8 of 10 in Cratefall and 10 of 12 in Brasscap have starts that stop 2 cm under the top, and two climbs on Nalati's crag stop 1 to 2.5 m up; Nalati's brook still stands over its slope and Mossgate's mill
  wheel has water in the air (both cured in tonight's recook); after a very long fall one may hang in the air in parts of Driftwood and Sky Reach (F frees you); on Brasscap's trains the board slides off the tender, the flatcar and the coach.
- **2026-12-24, release 38 is the people release.** One release: elk, flying ship, crates that move for everybody,
  others that look right from far away, 200 players under 1 ms, names over heads, waving, and 20 bots that walk
  the world. One server on this laptop. The box for each is in docs/DONE.md.
- **2026-12-24, phone memory: 298 MB was too few.** Counted with the real streamer and ten real zones: 7,168 pages show
  coarse shapes in a half turn, and even today's 24,000 fall to 7% of the land's detail in Sky Reach. Plant maps by
  distance save 31 MB for nothing lost. Next: the smallest total that turns cleanly.
- **2026-12-24, "Fly early".** The page that loads the village first is ready after 4.2 to 5.3 s on a busy Mac, but
  the horizon showed grey wedges. It doesn't go online like that: the picture comes before the number.
- **2026-12-24, one recook of all ten zones, overnight.** No more cooks of single zones. In it: walls that get too
  bright from far away, texture positions stored once, the smaller form, floating water, Sky Reach's wall foot,
  bending cloth. Sources and cook are frozen at 01:45; it starts when the Mac is empty. Goal: 380 MB or less, same
  look, pictures checked once per zone.
- **2026-12-24, copies with their own light: dropped.** Priced on a whole cook of Cratefall: about 9 MB over all ten
  zones, not 12 to 18, because the new coder already takes much of the same bytes and the baked colour differs from
  copy to copy. All ten with the same look: about 380 MB.
- **2026-12-24, private windows in Safari.** Smaller requests didn't cure it: 899 MB asked, 350 MB of them different.
  OPFS doesn't work there, but the Cache API does (200 MB in 0.5 s). It becomes the second store.
- **2026-12-24, release 36 online (00:02).** Swimming, diving, lifts, ferries, horse, camel, boar, sailboat, crates,
  the Undercroft, two tabs in one world on this laptop. 419 MB for ten zones. Seen in pictures: camel, boar, boat,
  swimming, two lifts, the other player on foot, on a camel and in the sea. Not filmed: the whale, the crowd
  by night and in the meadow, the boat on a phone, diving as anybody but the spirit.
  Known faults, for 37: others' boats don't follow the waves and others lean too little; Mossgate's pond is
  wider than its hollow and looks like a turquoise wall from below; private windows in Safari; two lifts lose
  you (Cratefall's course lift, Brasscap's Powder Hoist on the board); edges of a house glowed in one
  picture and in none of the 120 taken at the same place after it.
- **2026-12-23, the quiet test.** Load 5 to 11, headless, old and new in turns: the slowest corner went from 11.3
  to 9.7 ms, Pine Hollow at 2234 rows from 18.4 to 11.6 ms. 120 FPS needs 8.3 and isn't proven. The next goal is 7,
  by the cost of pixels, with the same detail. 200 other people cost 2.65 ms in Glowfen, over the limit of 1:
  Rook and the spirit had no light bodies for far away, and the lookup of light does too much.
- **2026-12-23, the first visit, measured in the quiet.** At 50 Mbit/s the line is the limit, not shaders:
  "Fly early" after 11.7 s in Chrome and 12.7 in Safari's engine, all in view sharp after 23.0 and 26.5 s. Of 71 to
  77 MB only 19 to 24 are needed. Goal 5 to 6 s: plant maps out of the zones' fronts, half-metre step out of
  the coarse look, nothing ahead before one can fly.
- **2026-12-23, solid shapes made while loading: dropped.** They need 10.6 MB of drawn shapes where 1.3 MB of
  solids do, take 15 times as long and fit only 76% of the land.
- **2026-12-23, copies with their own light.** Copies are written out today only because each has its own light:
  27 MB. One shape plus the light of each copy should save 12 to 18 MB. Goes into the next packing.
- **2026-12-23, release 35 online (22:18).** Pine Hollow's mines and Cratefall's four halls, bridges that
  hold, winds home, gliding, climbing, the camera at walls, a map around you. 451 MB for ten zones.
  The trees' cure costs 2% of a picture at Pine Hollow in the undisturbed round (19.92 to 20.32 ms at 2234
  rows, on a busy Mac); the first round said 28%, while another pass was disturbed too. It counts again
  in the quiet. The Undercroft stayed out: two missing brackets in its shader. Chrome refuses the line,
  naga takes it. Every zone's shaders now go through Chrome's own compiler before a file is made small.
- **2026-12-23, tests in the cloud.** Tests, clippy and random walks run in Claude Code cloud sessions on
  Linux. The laptop keeps what needs its card, the page builds and the cooks. The cloud can't reach the
  online page, so each job takes the heroes and Glowfen along.
- **2026-12-23, release 36 is one big release.** Water, lifts, horse, camel and two tabs in one world. The
  server gives everybody one clock, or two people would see the same ferry in different places.
- **2026-12-23, half the bytes with the same look: weighed, and not in sight yet.** Goals were Cratefall 40 MB,
  Sky Reach 35, Driftwood 30. Shapes are 307 of 416 MB, 137.5 of them in the half-metre step. Texture
  places were stored twice there (12.7 MB, lossless, out next). Working them out from the place comes with
  37. One normal per flat face saves under 1 MB, because nearly every face has its own baked light. In
  sight: Sky Reach 65, Cratefall 55 to 59, Driftwood 41. Next: better prediction of colours and places.
- **2026-12-23, the small zones are online (21:34).** Nine of ten in the new form: 449 MB instead of 697.
  Cratefall stays large until 35: its new firs showed as whole squares in a small window.
- **2026-12-23, trees as paper plates: the engine's far look knew no pictures.** Past a zone's own look (84 m
  at 982 rows, 190 m at 2234) everything is painted in plain colours, so crossed squares with a cut-out
  picture stood there as whole squares, in every zone. We tested at full size, where it hardly shows.
  Cure in 35: cut-outs keep their own shader at any distance, and nothing is drawn while it is made.
  Lesson: take pictures in small windows too.
- **2026-12-23, release 34 is online (20:59).** A hero for each of the eight zones, the change from the
  spirit into them at the zone's edge, real falling after F, low steps, the map on M and a minimap,
  music for every zone and the roads, Sky Reach's winds, credits. The page was built from 54367f3
  and got the menu files of e0de748 around the same engine.
- **2026-12-23, finished light goes out of the small zones.** Jake had approved the look, but two pictures
  from the very same spot showed a patch of the village's meadow in another green, with a hard edge.
  Finished light has no sheen; ground seen only from 240 m on lost it at its cluster's border. All nine
  zones that had it were over 3 of 255 at a border. Without it all ten take about 416 MB, not 357.
  Lesson: compare small and large files from one spot with a stopped clock, and look for edges, not
  only for the share of changed pixels.
- **2026-12-23, Sky Reach's Heights were a ring without a way down.** The room opens the winds home by
  quests, and we have none. Two of them now blow from the start. Whoever falls on an island without a
  way on is put back after 4 s.
- **2026-12-23, what moves can carry.** Lifts, ferries and ships get their solid shape from a small file
  beside the zone, as the winds do, so no zone has to be cooked again for it. The same way is open to
  ladders and to crates one can push.
- **2026-12-23, the native app has begun** (crates/app, Mac first): the same source compiles for both; a thin
  layer with the browser's names stands on wgpu, threads and files. The browser build must stay the
  same to the byte.
- **2026-12-23, release 33 is online (19:51).** Near see-through surfaces keep a fixed order (the lava
  no longer flickers), triangles hidden by hills and houses are left out, copies in Pine Hollow and
  Driftwood keep their shade from afar, and the page reads the new small zone form.
- **2026-12-23, Jake approved the look of the small zones** on 33 pairs of pictures, all but the light on
  the big rock in Signal Dunes. So picture packing and finished light go in after all: about 390 MB
  instead of the safe 470. The rock's cause turned out the other way round: its sun streaks are false
  light in the old file (colour and glow are mixed apart and multiplied afterwards), the small file was
  right. The Dunes keep today's look until Jake chooses. Lesson: show doubtful pictures at once.
- **2026-12-23, whole places were missing online.** Pine Hollow had no mines and no hollow tree, Cratefall
  lacked four halls, Signal Dunes the Undercroft: they were built from sources older than those places.
  New files have them. A check of file against source now belongs to every release.
- **2026-12-23, what an author calls solid must be solid.** The cook left out everything whose paint may
  bend in the wind by more than 25 cm, so Nalati's bridge didn't hold. It now decides piece by piece,
  and the SDK has a word that always holds. Sky Reach's rope bridges do hold; what is missing there
  are the winds that carry you and two bridges of light. Both are being built.
- **2026-12-23, the walker.** It stopped at low steps because Rapier takes a riser that leans out by 8 mm
  for a ceiling; it now backs up a few centimetres and tries again. After F it fell anew at every wait
  for ground and first rose if one flew upwards; it now falls at once and keeps its speed.
- **2026-12-23, tonight's scope, from Jake:** a hero for every zone (one helper each), the change into
  them at the zone's edge, music for every zone and new pieces for the roads, the village and Glowfen,
  a map on M and a minimap, Sky Reach's winds and bridges. Up to 15 helpers.
- **2026-12-23, how we build.** A review found the three biggest losses: finished files held back for
  hours, the graphics card busy with trials that decided nothing, and work that needs no card done one
  after the other. New rules: a card run names the release it decides and takes under 8 minutes; a
  release needs the film, two views per zone, and one browser run per engine, no more.
- **2026-12-23, corrections.** "Sky Reach 15 % wrong until 19 s" was partly the tool's own noise. "24 frames
  a second on a slowed Mac" counted skipped frames. The cure for ground hidden behind a coarser piece
  and position lists by nearest copy brought nothing and were dropped. Still open: the same place can
  rest at another detail after flying in, and far things come late.
- **2026-12-23, release 32 is online (17:35): one walks and rides as the spirit.** The plan had the
  smaller files as 32 and the spirit after them; the files were held, so the order changed.
- **2026-12-23, the small zone form is held and comes in two steps.** The film, compared picture by
  picture, showed wrong colours in Cratefall, Sky Reach and the Dunes. Two causes: the packer took
  every picture's fourth channel for opacity (in Cratefall it is the density of the grass), and light
  worked out ahead for far shapes (front side only, made-up values at the end of a change). The old
  comparison believed the same things and saw nothing. First step now: other order and better
  packing, values rounded only, about 440 MB. The other two, about 85 MB, when they are proven.
- **2026-12-23, checks believe nothing.** Files: every corner of every triangle at both ends of a
  change, textures without asking what a channel means. Films: every picture against the release
  before. Browser runs: errors of the workers count too.
- **2026-12-23, "detail" was measured blind.** The measure counted shapes drawn too coarse, not things
  that are missing. Against the finished picture, Sky Reach on a first visit at 50 Mbit/s is 15 %
  wrong until 19 s, and things close by are missing until 7 to 9 s. The new rule for PLAY rested on
  the blind measure and is off main again (e8671cb). First comes the order: the closest copies first.
- **2026-12-23, copies in shade glow from afar.** Finished light is painted for full sun and used for
  every copy. It needs one ratio per model, kept in the tables, so no zone is downloaded again.
- **2026-12-23, release 31 is online (16:05).** The new page on the old zone files, so that the page
  and the files change one after the other: 31 reads both forms, 32 brings the smaller files. In it:
  what comes late after a quick turn is asked for in the order of need (half turn, copies 1.8 to
  0.7 s and 2.4 to 1.3 s in the replay).
- **2026-12-23, a smaller file has to pick the same lamps.** The card takes the first eight lamps
  that touch a cluster's ball. The new form wrote other balls, and two dark banners glowed. Now each
  ball is chosen so that the same lamps win, copies included; more than 8 of 255 is an error. And a
  picture tile under 28 dB today keeps its bytes. Both are part of the standing comparison.
- **2026-12-23, where the time goes at (34,35).** 12.8 ms in all, 7.5 without the zones' own shaders,
  6.5 with a quarter of the pixels (busy Mac). So shading comes first, then the hidden triangles:
  a box in place of a ball in the hiding test takes 6.8 to about 4.8 million.
- **2026-12-23, two looks of one thing have to agree.** Measured for all zones: Driftwood's haze, the
  road's lines, the village's leaves, Cratefall's firs, Sky Reach's crowns. Cured in this order.
- **2026-12-23, release 30 is online (15:05).** The hoverboard: 40 m/s on roads, 20 elsewhere, over
  water too; it stops at the world's edge. Kinds of zones open when they come near, the nearest
  first. A picture at rest stays as it is. The late lanterns moved to 31, so 30 didn't wait.
- **2026-12-23, the smaller zone files are not online yet.** They halve the first wait (116 to 58 s
  at 50 Mbit/s), but at phone size in Safari's engine a second visit never gets sharp and PLAY opens
  only at its 10 s limit. The files are proven right piece by piece. Cause:
  loaders without a disk of their own pushed out each other's pieces and asked again without end.
  Cure: what an open question needs stays, and a loader takes on only what fits. In testing.
- **2026-12-23, the slow corner (34,35) draws hidden things.** 5.5 of 6.8 million triangles there are
  in clusters without one visible pixel (counted, not timed). So the hiding test comes before any
  coarser shapes.
- **2026-12-23, picture tiles below 28 dB keep their old bytes.** Packing them harder changed the
  pattern of rough rock up close. It costs about 5 MB: some 351 MB for all ten instead of 346.
- **2026-12-23, release 29 is online (14:20).** View first is on for everyone: what is out of view
  gives up detail first. Rook can be switched on in the menu and walks with a camera behind. Known
  flaw: after a fast half turn a few small things (lanterns, a rock tower's edge) get their final
  shape 1.2 to 2.6 s later; 28 had them at once. Cure for 30: straight to the finest level that is
  here, and more upload for half a second when the frame has room.
- **2026-12-23, a zone's own look reaches no further than at 0.7 of the detail.** View first keeps
  detail high, so the own look reached 184 m instead of 130, and Driftwood turned dull: its near
  shaders lay on the zone's haze at full strength, the painted look at 0.6. Until every surface's
  two looks agree within 8 of 255, the reach stays short. That measure becomes a zone check.
- **2026-12-23, kinds of zones open when they come near, online with 30.** At 100 m/s all are open
  in time at 25 and 50 Mbit/s; at 500 m/s a full line brings some up to 1.5 s late (50 Mbit/s).
- **2026-12-23, 240 MB can't be reached by packing.** The ten zones: 697 MB online, 411 in the new
  form, about 345 with our own picture packing, about 315 with slightly coarser numbers and copies
  stored once. About 157 MB are the authors' own triangles, so the rest needs simpler models or
  coarser textures. The first version goes online at about 345. Dropping values no shader reads
  saves 0.7 MB, not 9.6: a sample from afar had missed what shaders read near by.
- **2026-12-23, the corner by Pine Hollow decides 120 FPS.** At cell (34,35) the card needs more
  than 8.3 ms even with the picture at 70%, with view first or without. Goal: under 7 ms at 85%.
- **2026-12-23, the hoverboard comes before the spirit.** Rook stands on Sky Reach's own board; 40 m/s
  on roads, 20 elsewhere, on the walker's solid shapes, and it brakes if they aren't here yet.
- **2026-12-23, release 28 is online (12:42), and a new world (12:27).** 28: N and F wait for solid
  ground, PLAY has an upper limit, "Fly early", shared links, first step of 5 x 5. The world: Mossgate
  and Sky Reach with their gaps closed. With lost answers PLAY opens after 10 s; the 30 s
  seen at first were a fault of the test. Not seen in a browser
  yet: F before the ground is there, and PLAY in Safari's engine.
- **2026-12-23, releases go out side by side.** Upload checks, film and browser tests run at the same
  time on the finished page, with a hold before anything goes online: 24 minutes from build to
  online, 58 before. A world that is ready goes alone, without waiting for an engine.
- **2026-12-23, view first is off in 28.** After a fast half turn rock went nearly black: pages with
  a zone's own colours gave way outside the view too. Cure for 29: these pages stay all round, a
  finer piece shows only once its colours are there, and until then the painted look stands in.
- **2026-12-23, the first hero before the spirit.** Rook's body (1.7 MB), moves, camera and drawing
  are on main, behind `?hero=1`. Gaps: the zone's baked shade, a shadow on rough ground, lamps.
- **2026-12-23, no ten new cooks for the new zone form.** `cook renew` makes it from finished files,
  so every zone keeps exactly the file it was passed with.
- **2026-12-23, Pine Hollow's giants.** They stayed coarse because a second crown of 111 huge
  triangles is hidden only by the zone's shader, which stops at 240 m. It is taken out.
- **2026-12-23, view first instead of more memory.** The plan was a bigger pool. At the five weakest
  corners, giving way first outside the view lifts land from 0.40-0.57 to 0.81-0.98 in the same
  pool. Open: how long things are coarse after a quick turn (bar: 0.3 s), and 3 to 5 ms more on the
  card, measured on a loaded Mac. A gentler form keeps a ring beside the view sharp.
- **2026-12-23, only the 5 x 5 is loaded ahead.** On main for 28. Openings of kinds outside it: 12 MB
  with 32 kinds, 112 MB with 100. Today's ten all lie inside, so nothing changes for them. For 29 a
  zone opens only when it comes near, with a fixed top for the openings of far kinds.
- **2026-12-23, release 27 is online.** Zones saved by older releases are moved: 0 MB of zones loaded
  again in the test, 8.7 s until ready to fly. The film past ten zones showed no new jump or hole.
- **2026-12-23, Cratefall's open entrances sent back.** Every number was right; the pictures showed
  bright holes from the air, a mast without a foot and a gate without its skull. Pictures from the
  air and a lamp by lamp comparison at each entrance are now part of its check.
- **2026-12-23, the zones hardly got lighter.** Ten zones were 717 MB on 22 December and are 700 now;
  the newest versions together would be about 705. Driftwood saved 24 MB; mended light, closed corners
  and missing places made others bigger. The new file form is what saves: about 40%, so about
  420 MB. Under 240 MB needs less in the zones themselves.
- **2026-12-23, one heavy job at a time.** Seven builds and cooks at once, and more outside the line,
  starved each other and the release build. Now one place in the line and four threads a job.
- **2026-12-23, the kinds gate for release 25.** With 9, 32 and 100 kinds of zones: download until you
  fly 157, 539 and 1,660 MB; disk 322, 1,088 and 2,901 MB (at most 1,000). The card's memory and the
  seats hold. The page loads every kind's file at the start, needed or not.
- **2026-12-23, the quick turn has no result yet.** The script stopped a place after 1.5 s without news,
  and the two sides flew over different zones. At phone size the new form was still loading after 30 s
  at every place it reached, on a loaded Mac. Repeated with the same zones on the same page.
- **2026-12-23, zones saved by older releases are moved.** The new store would have thrown away the
  whole files of releases before 26, and everybody who came back would have loaded 700 MB again. Now
  their pieces are copied, one zone after another. First case in Safari's engine: 0 MB of zones from
  the net, never more than 840 MB on disk, no wait over 0.2 s. It stays in the engine until the
  zones are online in their new form, not only until release 28.
- **2026-12-23, named places are part of accepting a zone.** A lighter Nalati had passed every other
  check with its arena and lake buried. The check now looks at every named place, drawn and solid,
  above and below ground, and had to find that fault first. Mossgate passed it (183 places).
- **2026-12-23, Pine Hollow's standing trees.** Keeping the tallest quarter for good was meant to
  stop trees from vanishing. It made the zone heavier at every distance (128 and 173% of its budget
  from 400 m, 90 and 112 allowed). Next try: they leave between 5 and 9 km, each one shrinking over
  at least 800 m, and only if the count by distance confirms the cause.
- **2026-12-23, when the engine shrinks its picture.** It shrank when a second's quickest frame took
  the card over 6 ms, and a card that had clocked itself down was enough for that. New: only after
  two such seconds in a row, measured against the screen's own pace, and it gives back 2% a second.
  Written, not yet built.
- **2026-12-23, the card's time in flight.** Corner dive again with the card's clock on, 3456x2234,
  headless at 60 frames a second: card median 6.0 ms, slowest 5% from 10.8, 10% of frames over 8.3.
  Read per frame, most of that isn't heavier drawing: the same still picture takes 5 ms and a second
  later 11. The card was probably clocked down at that pace; not proven. To settle it: the same still
  view with and without Chrome's frame limit. Then releases 25 and 27 on the same ride with the
  engine's own picture shrinking off. The glow in one compute pass follows only if it is worth 0.8 ms.
- **2026-12-23, sharp sooner on a second visit.** While the view rests the loaders are less than half
  busy; the streamer's 512 KB per frame sets the pace (8.1 s from flyable to sharp). New: more per
  frame while the camera rests and behind the loading screen, as far as the frame time allows.
  Expected about 4 s, not tried. In fast flight one loader of four is full for 1.5 s and a page
  waits up to 190 ms; the shared board has to prove itself on that.
- **2026-12-23, frame times in the quiet.** Trial build against release 25, 3456x2234, headless, nothing
  else running. Worker per frame, corner dive: median 10.9 to 3.9 ms, slowest 1% from 22.2 to 7.7.
  Reversals: 9.6 to 3.9 and 11.8 to 6.6. Under the 8.3 ms of 120 FPS, not yet under our own goal of
  5. What is left: the streamer's two checks (3.4 of 6.1 ms in slow frames) and the list of drawn
  pages (1.1). The card's own time was not recorded in these two rides.
- **2026-12-23, noclip off before the shapes are there.** Walking already waits for solid ground.
  Turning noclip off in flight doesn't: until the shapes have loaded the player goes through ground
  and walls while the menu says "off", and later a slow shape holds them for 120 frames at most.
  Online too. New: noclip goes off when the shapes are there, the screen says so, no time limit
  on the hold, and shapes that were given up are asked for again.
- **2026-12-23, when "Fly early" opens.** The plan waited for the solid ground under the player. In
  free flight nobody asks for solid shapes, so it would never open. Now: the drawn ground under the
  player, nothing missing in any direction, and at most 1% of the picture more than 16 px off. And
  PLAY opens at the latest 10 s after the whole world is on the disk.
- **2026-12-23, releases 26, 27, 28.** Everything in one release waited for its slowest part. Now: 26 is
  the loader that gives up less easily and takes over files already on the disk; 27 adds the
  faster frames, the settings row that removes the saved world, and lighter zones; 28 brings the
  streamer's new order, the sorted see-through clusters, "Fly early" and the noclip cure.
- **2026-12-23, files already on the disk are taken over.** A new release used to fetch the whole world
  again (721 MB). Now the page moves the old store's pages into the new one: 25 MB in the test. Old
  and new together reached 1,489 MB on the disk; the store must stay under 1 GB at every moment.
- **2026-12-23, a zone's check missed a buried lake.** Nalati's lighter land matched its own
  fingerprint and still buried an arena under 87 m of rock and a lake under 55 m. New for every
  zone: compare with the version online, a reason for every changed line, and the height of the
  ground at each named place, in the cooked file too.
- **2026-12-23, smoke and fire folded by an old cook.** Brasscap's smoke lost its shape in a cook made
  with an older tool. The present cook keeps it; zones cooked with the old one are cooked again.
- **2026-12-23, two trials that lost.** Letting trees give way first when space is short makes Mossgate
  and Nalati land coarser, so it stays out. Pine Hollow's fuller far forest took too much of the
  grid's budget; a leaner one keeps a quarter of the tallest trees.
- **2026-12-23, why a still picture isn't still: found.** The lists the card fills come out in another
  order in every frame. See-through clusters behind each other then swap: whole stretches of
  Driftwood's light columns flip by up to 20 of 255. Next: the card sorts the see-through clusters of
  the nearest nine cells from far to near, at most 0.2 ms, with the cluster's number as tie-break.
  The rest are single pixels (0.01 to 0.5% of the picture, at most 0.04% by more than 8 of 255).
- **2026-12-23, moving islands moves their neighbours' rules.** Driftwood's travel version stands
  closer together, so rules like "cliff rocks within reach of the island's middle" dressed the wrong
  island: 46 rocks. The ground's paint had the same kind of fault. A zone that moves its parts must
  place things as on its full map, then move them; every build checks the paint now.
- **2026-12-23, thin sheets sink under each other.** When the cook makes shapes coarser, paving can
  sink under the ground it lies on, seen as dark slabs from high up. Counted in all ten zones,
  worst in Cratefall (3,900 m2 at the 0.6 m step). Cure in the cook, after the light commit.
- **2026-12-23, the disk, two rules that met.** The plan said a cache of 250 MB. Later came: all of
  the 5x5 cells around the player comes ahead, no download walls. Those cells hold 688 MB today, so
  250 MB would mean fetching zones again and again. Now: at most 1 GB, about 750 MB used, whatever
  the number of zones. It goes back to 250 MB when the ten zones are under 240 MB.
- **2026-12-23, a still picture isn't still.** With the clock stopped, today's engine draws small
  differences from one second to the next. Cause not named yet; ties between surfaces in one place
  and the order of see-through shapes are the first suspects. One cure for both, after the rooms.
- **2026-12-23, rooms with 16 sizes, second flight.** The whole ride passed with no room given up,
  at most 3 allocations a frame, and no errors. The old/new pictures from nine places decide whether
  it goes in. It no longer waits for the streamer: loader first, then rooms, then the streamer.
- **2026-12-23, mountains cut off at a zone's border.** Nalati's west cliff is a flat wall up to
  140 m high and stands in the menu's first picture. Mossgate has them up to 170 m, Pine Hollow up
  to 47. The ring closed the land with a plain cliff wherever a mountain met the border. New rule: a
  mountain at the border ends in a slope or a rock face with relief, and the skyline seen from
  inside the zone stays. Nalati first, then Mossgate, then Pine Hollow.
- **2026-12-23, a rough line is not a lost zone.** The rule for a zone that can't be had gave up
  after three bad answers. On a line that spoils 8% of them this happens by chance, and the zone
  stood unfinished for up to 15 s. Now it takes four for a zone's first group or eight things in a
  row, and it asks again after 2, 4, 8 and 15 s.
- **2026-12-23, bars for the small zone form.** Unpacking costs 5 to 6 times as much processor time
  per page, so several loaders share one zone over a board in shared memory. Online only when: the
  ten zones compare clean, nine picture pairs show no difference, the first visit is no slower, the
  second at most 0.5 s slower, and a quick turn at most 0.2 s slower (phone 0.4 s). Old and new
  files may stand in one world, so it goes zone by zone.
- **2026-12-23, light at corners is a zone's own choice.** Fitting the corners' light to the whole
  face cures large areas in Driftwood and Mossgate that were evenly too dark, and gives the village
  nothing. So a zone asks for it with `zone.faceLight()`.
- **2026-12-23, paint must be read where the ground came from.** Driftwood's islands moved, but
  their ground read its paint at the new place. Every build now compares the paint with the room's
  and stops on a difference.
- **2026-12-23, a way down needs its ground looked at from every side.** At one of Cratefall's new
  entrances one could walk in under the hill. The walk test now leaves every entrance on foot in
  eight directions.
- **2026-12-23, later: a side wall for the world's rim.** At the rim one can see under the land, for
  example the black box round Pine Hollow's mines. An earth wall along the rim would close it.
- **2026-12-23, models get rooms on the card, first flight.** With rooms and shared rows the hard
  dive writes 1.5 MB a frame instead of 23.9, and 0.4 at rest instead of 25.3. Time in the same part
  went from 16.9 to 9.1 ms, on a much busier Mac, so it is a hint. The rows were 96% full and 941
  rooms were given up. Cause: a zone asked for its parts in only four sizes by distance. Now 16, so
  each asks for what shows. No thinning, no more memory. Bar: no room given up in view.
- **2026-12-23, the new streamer is held back, in part.** Its reviewer measured coarser land than
  online in four of four places. The part that shortens and lengthens the trees' distances waits
  until its cause is known. Loading, the faster direct search and the cure for a lost zone go first.
  Rule: land is never coarser than online; if something must give way it is trees under 2 pixels.
- **2026-12-23, see-through shapes are not sorted.** The renderer draws its lists by number, so
  water, mist, smoke and flames can lie over each other in the wrong order. Mossgate's flames were
  looked at in 38 pictures and are right. Nalati's waterfall mist is not, and stays away until the
  lists are drawn from far to near.
- **2026-12-23, halls must not shade themselves.** Cratefall's halls were dark because the cook let
  their own walls and roof take the light. In the room those throw no shade. A zone says it with
  `throwsShade(object, false)`.
- **2026-12-23, a far tree must not be a copy of its own.** Pine Hollow's 5,445 far trees took 143%
  of a zone's clusters from 400 m up, one cluster or more each. Far trees now lie in shared meshes,
  square by square, two or three to a cluster.
- **2026-12-23, the small zone form works, but no page reads it.** Newest Mossgate: 66.0 MB today,
  31.5 in the new form, 27.6 with packed picture tiles. Places are exact, normals and colours lose
  steps, and it has not been seen in pictures yet. Open: the page that reads it, and the speed of
  unpacking (230 ms for a quick turn, goal 60). The engine must read both forms, engine first.
- **2026-12-23, gaps at the zones' borders.** The check reported places that turned out closed. It
  now looks through each gap itself from 36 directions. Cratefall has none, Brasscap five. The cook
  held what stands out over the border only from the 2 m step on; the trial holds it at every step.
- **2026-12-23, a shadow starts where the zone's own light starts it.** Two port houses in Driftwood
  stand in full sun in the room, and we baked two thirds of their roofs dark. The room looks up its
  shadow 35 cm out from a face (`normalBias`) and 19 cm further to the sun (`bias`); our cook starts
  2 cm out, so every beam and rib darkens its own wall. With the room's distances the baked share
  goes from 31-34% to 100% on the roofs and from 30-43% to 88% on the walls (reckoned from the pack,
  no cooked file yet). The distance becomes a number of each sun, read from the zone's own light.
  Each corner then takes the value that fits the whole face best, which adds no corners.
- **2026-12-23, what 120 FPS costs, measured on a quiet Mac.** At 3456 x 2234 in the hard dive the
  worker takes 16.9 ms a frame: 11.0 for the tables of models, 4.3 for the streamer, 1.6 for the
  rest. At rest 11.4, of which 10.3 is tables that should not be written at all. Without them about
  6 ms are left. Goal for the streamer: under 1.5 ms on average and 3 ms in the worst frames of a
  hundred, with the same choices as today.
- **2026-12-23, the shared table was too small.** Four of the ten zones have more model parts than
  the budget had reckoned with. It is now 98,304 parts, 2.9 MB.
- **2026-12-23, flames fade before they end.** Kept flames were seen as pink slabs at the distance
  where a zone's shader hands over to plain colour. A mesh can now say `fadesOut(mesh)`: its plain
  colour is see-through there. It costs a new cook of Mossgate and Nalati.
- **2026-12-23, a missing file ends a build.** Loaders caught the error and went on without the
  picture or model. Now the build stops unless the zone says `zone.mayMiss(path, why)`.
- **2026-12-23, one lost zone must not hold the others down.** With one zone's file gone, the whole
  world stayed coarse. That holds back the next engine release; the cure is being tested.
- **2026-12-23, "no holes" was only true for wide ones.** The films' count missed slits thinner than
  a pixel. It now looks for both and says so. Known: a slit at a land corner in Mossgate, Nalati
  and Sky Reach (the roads' cliffs), and a seam in the King's Hall floor (blocks of one floor given
  origins of their own).
- **2026-12-23, why the worker is late: rooms for models.** Every placed zone had its own table of
  model parts on the card. From high up more zones want one than fit; they threw each other out and
  wrote themselves back in every frame, 19.8 MB a frame even at rest (trial on a busy Mac, 18.6 of
  34.9 ms). 178 far zones got none and showed no models. Cure: nearest first, nobody loses a room
  without need. Then one shared table per kind of zone: ball and error once, 12 bytes per placement
  that the card writes itself. The first suspect, thousands of small writes for fade values, is
  real but costs 1.3 ms only.
- **2026-12-23, light in corners can't hold a shadow's edge.** The largest light error in Driftwood
  is one sun edge washed over a whole face, 8,300 m2 of land. More corners don't cure it. Trial: one
  picture per zone of heights along the sun's rays, 1 to 3 MB, optional and made from the finished
  file ([study](../research/sun-shadow-picture.md)). A judge of light against rays becomes a check
  for every zone.
- **2026-12-23, thinning copies against the makers' own metres.** In the replay at 200 m/s, 18.2% of
  the area trees and bushes should fill was missing with release 25, 1.35% with the new seats.
- **2026-12-23, the coarser stays when memory is short.** Packed pages save 95 MB on a phone. A
  group now reserves all its blocks before it is asked for, in one buffer that never grows.
- **2026-12-23, Sky Reach goes on without a floor of mist.** Its worst holes were missing pieces of
  the roads' cliffs beside its gates, and are closed. The floor waits for cook and engine.
- **2026-12-23, 120 FPS measured in a visible window: not reached.** 82 to 97% of the refreshes had
  a new picture over five flights (the goal is 99.9%), with land at 60 to 86% of its detail. Never
  more than three missed in a row. The worker's own time per frame is the main cause: 3 ms on calm
  flights, 8 ms with sharp turns, up to 15 ms on fast dives and climbs. The plan had counted the
  card as the limit. Next: a stopwatch per part, then a worker frame under 5 ms at full detail.
- **2026-12-23, folded shapes are not waste.** The cook drops triangles with two corners in one
  place. Flames and smoke of Mossgate and Nalati are ribbons folded to a line until their shader
  opens them, so none of them was ever drawn, near or far. The cook now keeps such shapes for
  materials whose shader opens them. Keeping them alive far away comes with the live mark.
- **2026-12-23, world 26 is online: a new zone on the engine that was there.** Only Nalati, its side
  file and the world file changed. The replay said land detail falls by 15 points at the worst
  corner; the page itself showed 2 to 4 points more than before. It had been run at more rows than
  the page. A replay decides about a zone only at the page's own size and settings.
- **2026-12-23, no origin moves by itself.** The SDK put every origin into the middle of its shape
  for a few minutes. That takes crowns off trunks and breaks things that share one origin on
  purpose. Now a zone asks for it: `from: 'own middle'`, or `shares` for a common origin.
  `tools/leaving` checks each cooked file; Mossgate went from 758 missing things to none.
- **2026-12-23, floating islands have gaps.** From a neighbour you look between Sky Reach's islands
  and out under the far border. Walls of mist close the sides. A floor that only shows from outside
  needs shaders that run at every distance, so it waits for that mark.
- **2026-12-23, release 25 is online, and the next one changes only the world.** Pines no longer
  jump, forwards or backwards. New zones and a new engine used to go out together, and one late
  part held all the others. Now zones go out on a proven engine, and the engine by itself.
- **2026-12-23, trees that never leave.** Nalati's far trees are two cards halved along the trunk.
  The cook closes them to 4 triangles, so all 1,743 stay at any distance, without sheet or cones.
  Pine Hollow with 5,482 single trees came out at 251% of its triangles from 400 m and stays back;
  there the far trees of a square share one mesh.
- **2026-12-23, a thing may not leave nearer than its own reach.** The engine measures to a copy's
  origin. Driftwood's prints were one object of 323 m that was gone at 88 m, so prints were missing
  at the player's feet. Build, cook and fingerprints all missed it. `wshard check` gets the rule.
- **2026-12-23, small devices share one factor.** At the worst place 560 rows ask for 8,860 of
  11,900 pages for fixed batches alone. Those may take half of the pool; copies under 3 px leave,
  lists without a copy left aren't loaded, and what remains shrinks by one common factor. Later,
  groups share a packed page: 3,121 of the 8,860 are copies of the same page.
- **2026-12-23, side files help and never decide.** The new loader made tables itself only when
  none came at all; a server that kept saying 503 held it for ever. After two tries it makes them.
- **2026-12-23, thinning trees left far too early.** The cook sets in metres how far such a tree
  stays. The streamer shortened that twice, by the picture's rows and by the land's detail: to
  46% on a 1,504-row screen, to 6 to 17% on a phone. The cook's metres now hold everywhere, and
  only shapes get plainer. For the release after 25; phones still have to show that they can hold it.
- **2026-12-23, haze by distance belongs to the zone's fog, never to its shaders.** The cook
  paints far things without a shader's own haze, so live and painted differ by up to 40 of 255.
  Six zones get their haze moved; the fog learns a warmer colour towards the sun.
- **2026-12-23, no shapes that a shader hides near by.** Nalati's far trees had a second crown
  hidden inside 170 m. The engine mixed the paint back in before the cut, so it flashed up as green
  sheets over near trees. The cook now makes far shapes itself, and `wshard check` names the others.
- **2026-12-23, stand-ins take the light of what they stand for.** Plain rocks inside full ones
  were lit from inside a shadow, and Nalati's summit looked black from the village.
- **2026-12-23, where the size stands.** About 382 MB; about 320 with the coder for small pictures,
  which still has a fault with see-through tiles. Checked and closed, since they save little: finest
  pictures dropped, unseen faces, corners shared with coarser steps. The goal of 240 now depends
  on lighter zones, one by one.
- **2026-12-23, the new loader waits for its review's findings.** A failed download nobody asks for
  again, a stale side file that pulls whole zones into memory, and requests repeated without end.
- **2026-12-22, a change of size takes 100 m of flight, not a fixed time.** Growing took 2 s. At
  200 m/s that left 36% of the thinning picture short of its size on a large screen (14% before)
  and 74% at the small size (45% before). It now takes 100 m of flight, never over 2 s and never
  under 0.4 s. The small size in fast flight stays a job of its own: 45% was already too much.
- **2026-12-22, a mark must hold for lists that come late.** Astra's review found that copies whose
  pages arrive before their kind's lists never got the mark, and that our test ran without lists
  and so proved nothing. The test now uses real lists, few seats and late arrivals.
- **2026-12-22, slimming may not eat shadows.** Sun and sky light is stored at the ground's points.
  Slimmed ground in the village, Signal Dunes and Mossgate lost whole shadows, and the comparison
  didn't see it. Points that a shadow needs now stay, and the comparison will check light too.
- **2026-12-22, one visit has a limit on downloads.** A test of the new loader in Safari's engine
  fetched 5,028 MB for a world of 717. At 1.3 times the world's size nothing is fetched again
  unless somebody waits for it; at 2 times loading pauses and asks.
- **2026-12-22, where the size stands.** Best known sum of the ten zones in the new form: about
  382 MB, from 688. A tighter coder for small pictures may bring about 327. The goal stays 240.
- **2026-12-22, in the big world the zones' own shaders reach much less far than in a zone alone.**
  From one place in Pine Hollow, both at full detail, the bark of a near trunk is there in the zone
  alone and plain in the world. The cause isn't known yet. Side by side with the original, the mist
  is also far too thin and the trees too green and too full. Both are being worked on, since they
  are a large part of "we lost all the detail".
- **2026-12-22, crowns grow out of their trunk, by a mark and not by a guess.** Release 24 had no
  jumping pine, but twigs floated beside the trunk, because each clump grew at its final place. A
  crown now grows in width only, about its trunk. Astra read the code before the build and found
  that the rule missed all of Pine Hollow's giants. The mark now comes from the copy's own fade,
  and a count over all ten zones (406,203 copies) has to show that the rule finds them.
- **2026-12-22, a film also counts floating pieces.** A new version may show none that the online
  version doesn't show at the same place and time.
- **2026-12-22, a release is judged by counting jumps in films.** Jake: "The trees jump and some
  of the pop in or transition is super fucking whack". `flight film` flies the same path with two
  builds over the same zone files and finds every change in one picture; `ten-zones` does it past
  all ten zones at two heights. The engine that is online jumps 5 times in 9.3 s in Pine Hollow.
- **2026-12-22, trees jump when their batch parts from the land.** The first cure let a copy slide
  from the land's form to its own. A replay counted 64 of 474 batches with a step before and 6
  after, yet the film still shows the same pine jumping: its cone probably stays in the land and
  its twigs have no form to slide from. Not released. A cure now has to pass a test with the real
  pine on the real card first, then every kind of copy in all ten zones.
- **2026-12-22, everything that can jump gets a fade and a count:** textures, painted look to live
  shader, near pages and skies. In a second build, not flown yet.
- **2026-12-22, why trees jump, second cause, and why release 24 is held.** The batch's weight followed
  the distance in steps of 1/32, and each step moved a copy by a third of its size: up to 110 px on
  giants 600 m away, with every page there in time. The online build has 8 parting pines in 9.3 s,
  release 22 had 17. Release 24 has no step at the places checked and no hole, but each clump grew
  about its own middle, so bits of twig floated beside the pines for seconds. Flying backwards, a
  whole form could still leave in one picture (Astra's test, 30 pictures a second). Release 25: crowns
  grow out of the trunk, the weight no longer follows the distance, the way back is bounded, and
  downloads no longer stay in the page's memory. A film now counts jumps, holes and floating pieces.
- **2026-12-22, open: late land and late single models still change fast.** What comes late slides in
  over 0.4 s, however large the change; only batches of copies take up to 2 s. A longer slide is no
  cure, because finer pieces wait for it and the picture stays coarse. Measured in the replay (16 s
  by hand, large size, 13 MB/s, card simulated), the part of the picture that is wrong by more than
  2 px was 34% with 0.4 s, 42% with 0.8 s, 49% with 1.2 s and 50% with 2 s. The small size isn't
  measured yet; Astra expects it to be worst there. What helps is that less comes late.
- **2026-12-22, a zone can't hide shapes by its shader beyond the live distance.** Pine Hollow hid its
  own far forest up to 230 m, but the engine goes over to baked colours between about 110 and 160 m,
  so smooth green cones stood between the trees. The cook makes its own far shapes, so a zone should probably
  leave its own out. The SDK's check will refuse a material that hides by distance beyond that.
- **2026-12-22, a stand-in was lit as if it stood in the shade of what it stands in for.** So dark
  cliffs show in Nalati when the full shape leaves. The first cure (4384c23) is wrong for trees made
  of crown and trunk: it took the shaded trunk's light and darkened good far trees. No zone may be
  cooked with it. The mend takes the light of the whole group that leaves, and counts only after a
  real Nalati. The first counts of pairs (13,441 and 2,044) were too high and are withdrawn.
- **2026-12-22, the painted look and the live shader differ in colour** in Nalati and Pine Hollow.
  It gets measured for all ten zones; the goal is under 6 of 255 where they change over. Phones
  hold live shaders to at least 80 m instead of 40.
- **2026-12-22, a request that never got an answer held a phone for 30 s.** The loader waits that
  long before it asks again. It becomes 5, 10, 20, 30 s, going on where it stopped.
- **2026-12-22, the loader keeps every downloaded piece in memory,** about 240 MB. The cure is
  written and waits for its browser test. On an iPhone-like start the graphics process also grows
  by about 600 MB while shaders compile and the first full pictures are drawn. Filling the pools
  isn't the cause; which of the two it is gets measured.
- **2026-12-22, "Fly early" waits for a view worth seeing.** With only the simple form of each zone
  the trees were green boxes and the path was missing. New rule: all ten kinds in simple form, and
  the view from the start no coarser than a few pixels, textures included.
- **2026-12-22, engine and page files are named by their content,** so that an update can't pair a
  new page with an old engine. Built and tested, goes out with the next release.
- **2026-12-22, two surfaces in one plane are found by the build.** Driftwood had 162 m2 of floor
  exactly on the land. `wshard compare` lists such places now.
- **2026-12-22, the new file form isn't proven after all.** It stores a shader's extra numbers in
  1,023 steps over each group's range, so dim lamp light beside a flame is rounded away, and the
  comparison allowed errors in proportion to that range. The comparison becomes absolute, wide
  ranges get a finer form, and all ten zones run again.
- **2026-12-22, shader data only as far as shaders are drawn.** The small size loaded it out to 240
  m while shaders faded out at 40 m. That is up to 7,000 of about 23,600 pages at Driftwood.
- **2026-12-22, no slimmed zone ships without a comparison.** `wshard compare` looks for every
  triangle of the old pack in the new one and back, drawn and solid. It exists because slimming
  lost 1,377 m2 of Driftwood's thin sheets and moved steep land by up to 25 m in Mossgate. Both
  were found before anything went online. Each zone also keeps a fingerprint of what it holds.
- **2026-12-22, the parallel start is online.** At 200 Mbit/s one can fly after 35 s instead of 56
  in Chrome on a first visit, and after 2.6 s instead of 10.6 on the next. One run each, on a
  busy Mac. Next: more zone shaders at once until the first flight, then "Fly early".
- **2026-12-22, a world's number of zone kinds is no longer limited by the card's tables.** 32
  kinds start and fly for the first time, without errors, with the same 168 draw lists as ten
  kinds: tables, plants and shaders sit in a fixed number of seats that change hands in flight.
  On main since 451afd4, not online yet. 100 kinds are not flown yet, and every kind's facts still
  load at the start.
- **2026-12-22, the start was serial.** The engine's code, the card, the shaders and the world
  file waited for each other, and the loading screen hid what did run. Now a tiny first page
  starts the download before the second load, and everything runs side by side. It ships in
  steps: first the page, then one file for "Fly early", then the merged loader.
- **2026-12-22, everything within 5 x 5 cells comes ahead at full speed.** Jake: loading a zone
  only when it is near risks a wall. What is seen decides the order, never whether it comes.
  Heavy zones stay near the start. PLAY waits for all of it; "Fly early" doesn't.
- **2026-12-22, detail falls when the page slots fill and then comes back far too slowly.** Near
  the ground the slots do fill; everywhere else nothing was full in 81% of the frames, yet detail
  returned at 3% a second, and only while the camera moved. (An earlier line here blamed full
  lists higher up. That was a guess, and wrong.) Two cures: a fast way back, limited in pixels a
  second instead of percent, and giving slots first to what is in view.
- **2026-12-22, our own coder brings all ten zones from 532 to 406 MB** with nothing lost.
- **2026-12-22, only committed files go online.** For three minutes an unfinished first page was
  live, because the upload took the working copy. The upload now builds from the commit.
- **2026-12-22, the zones themselves get lighter.** Jake: a small download is "more about compressing
  and optimizing the actual frigging zones". Better packing reaches about 312 MB of 688 for all ten;
  the rest comes from rebuilding the heaviest things, thirteen of which hold 173 of 529 MB of
  shapes. The new files ship first, unpacked into today's pages while loading. The packed form on
  the card follows: with a compute step it draws 1.04 to 1.15 times as slowly as today, with plain
  shapes only. A first 5 km flight is reckoned at about 220 MB until then.
- **2026-12-22, a real iPhone got through all shaders** in 11 s, then stopped at the world file for
  30 s. Slow line or a wait that never ends: every wait gets a limit and a name.
- **2026-12-22, holes in far water** came from the wrong transparency of painted water. One line.
- **2026-12-22, every upload is checked in three browsers first,** in computer and phone sizes.
- **2026-12-22, phones count from now on.** The plan put the iPhone after the laptop; Jake wants
  it on an iPhone 17 Pro now. Safari broke on two things: it can't watch a canvas in device
  pixels, and it refuses a script that our worker imports. Both are repaired, the menu fits a
  phone both ways, and two thumbs fly. Phones start with the small size: 698 MB on the card,
  39 to 40% land detail in tests. Not shown yet: that it runs on a real iPhone. An Android
  phone with 128 MB for each storage buffer can't open it; the pages would have to be split.
- **2026-12-22, whole worlds were missing.** The first ports left out what lies below the ground
  and in the trees, and nobody told Jake. Mossgate has its underground again, Pine Hollow its
  elven town, Nalati its barrow, Brasscap its lifts. The dwarves' mines, the hollow tree,
  Cratefall's vault and three more places, and Signal Dunes' caves follow. Every one gets a way
  in on foot.
- **2026-12-22, the likely cause of the crash on the work Mac: timing the card.** Other projects
  saw the same error on the same chip after asking for timestamps. The page no longer asks, and
  it ran at 120 on that Mac by Jake's word. A stopped page now sends a report to a Cloudflare
  database (`tools/reports`), without names or addresses.
- **2026-12-22, a smaller size cost all detail.** To avoid the crash the page took the middle
  size, where land ran out of room and everything looked like blocks. Computers start with the
  large size again and go lower only after the card was really lost.
- **2026-12-22, how small can the download be?** Copies kept as copies save 2 to 4%, a quarter
  of the far triangles breaks roads and bridges, and the new coder reaches 293 MB for all ten
  zones, not 250 yet (`docs/research/small-disk-opus.md`). The 170 MB below for shapes was too
  hopeful: 212 to 225. The larger win is to fetch only what is in view: reckoned at about 110 MB
  before flying with a coarser start.
- **2026-12-22, streaming holds 1,000 kinds in a replay.** 26,000 page slots, detail 1.00 at
  100 m/s, where the old order fell to 0.07 to 0.23. Weak still: slow lines close to the ground,
  and the time to the first full picture. Off in the page until the card reports what it sees.
- **2026-12-22, one world, and it is online.** Jake wants "only one world no fucking query
  params only 81x81". The plain address opens all 6,561 zones, made of ten kinds, with solid
  shapes in all of them. Test worlds are no longer in the menu.
- **2026-12-22, the page ran out of graphics memory on Jake's work Mac.** Metal refused a
  command while the world was loading, and our own restart then refused one of our own shaders
  and gave up. Now the page sets aside 871 MB instead of 1,382, steps down to 567 after a loss,
  never gives up over a shader, and loads itself again if Chrome's graphics process dies. Shown
  only with losses made on purpose. In a still picture the card's memory swings by about 1 GB;
  the cause isn't known yet.
- **2026-12-22, not everything streamed.** The plan promised fixed memory, but only shapes and
  textures on the card kept to it. Files, tables, shaders and lists of every kind of zone were
  loaded at the start and never left, and tests with ten kinds never showed it. Two audits
  list every place (`docs/research/fixed-size-audit-*.md`). The cure is a fixed number of seats,
  one per kind of zone in reach, for everything a zone holds (section 7 of architecture.md).
  New gate, `flight kinds`: memory, disk, download and work per frame may grow by at most 5%
  from 9 to 1,000 different zones.
- **2026-12-22, the streaming is designed anew** (`docs/research/big-streaming-opus.md`): a
  coarse ladder in all directions that never leaves, the finest detail only where the card says
  that it is seen, and the disk filled seconds ahead. Groups get their own tight boxes, grown by
  the cook only where needed; that alone about halves the ladder in three of four zones.
- **2026-12-22, the disk is a cache of 250 MB.** The first store laid everything out unpacked and
  took 2.5 GB, which Jake refused. Each piece is now packed alone. The files shrink too: a coder
  with fixed tables takes the shapes of all ten zones from 463 MB to 170 MB, read back equal.
  The zone files change once, for all of this together.
- **2026-12-22, Rapier instead of our own physics.** Our first comparison was unfair to it. With
  the same rules for both, 1,000 walkers take 21, 21 and 27 ms a step in three zones, against 20,
  18 and 32 for our own code. The server will need several cores or fewer steps.
- **2026-12-22, it is online too.** The plan ran only on Jake's laptop. The nine-zone world is
  now on [GitHub Pages](https://raynos.github.io/test-rust-engine-wildshard/), so an unloaded
  Mac can try it. The files (637 MB) come from a release, because one is over git's 100 MB
  limit. `tools/pages/publish.sh` puts a new version up. Checked in headless Chrome: 189 s from
  opening to running, most of it download.
- **2026-12-22, a full graphics card can end Chrome's graphics process.** It happened to Jake
  twice while the page loaded. The second report shows Chrome waiting for the card to finish a
  picture, until its watchdog gave up. Not proven: that the card was full. Another project's
  program can take 40 GB of it. Headless Chrome has no watchdog, so no test of ours could show
  it. New: the page loads in small pieces and waits for each, shows nothing before its memory
  has been used once, and starts again after a loss. `flight.ts load` has the watchdog on and
  is the gate for every new page.
- **2026-12-22, a real loading screen.** The plan had none, because flying never loads. The
  first start does: hundreds of megabytes, shaders and memory. It gets the live game's look,
  every phase with real numbers, and a test that something changes at least once a second.
- **2026-12-22, one detail number for land and models.** Models visibly swapped quality in
  flight: land and copies fought over the same lists, 11 crashes of detail in 76 s. First aid
  is live (slow changes, a floor of 60% for models). Next: one number, reckoned ahead of the
  flight.
- **2026-12-22, noclip and walking come forward.** Jake asked for both in the first demo: N
  turns noclip off, F walks. Built and tested; it needs zones cooked with their solid shapes.
- **2026-12-22, variants keep their shape.** The 6,561 different zones were to have new shapes
  each. Bending shapes broke the crack proof, and cooking them all would take nine days. Now 81
  cooked zones each become 81 with their own colours, sky, pictures and shaders. Points move
  4 mm at most, and a program checks that nothing is shared.

- **2026-12-22, far detail is about 30 times too heavy.** Measured on the real village: at 8 m
  of error it needs 1,260 pages, where about 10 would fit. 6,561 different villages would need
  1.2 million pages and we have 41,779. Copies share memory, but each one still has to be drawn,
  so the first demo needs the fix too. The cause: every far tree and house keeps its own
  triangles. [Astra's design](../research/codex-far-detail.md): past about 650 m, static
  scenery becomes a sparse 3D grid of small coloured blocks that know how much light passes.
  Estimate: 8 pages instead of 1,260. A trial comes first, with a picture and a frame time; the
  fallback is triangles rebuilt from the same grid. Until then, small test worlds may load a
  zone that is too heavy.
- **2026-12-22, the streamer is done, and what it needs.** 6,561 different made-up zones pass
  all seven flights. Real zones don't yet: they need far fewer triangles and groups far away,
  not only fewer pages. A world that is too heavy goes soft, far detail first, and no frame we
  checked had missing land. It loads by speed, one second ahead, and shaders 6.5 seconds ahead.
- **2026-12-22, the coloured blocks look right but are too slow.** From 650 m the village is
  hard to tell from its triangles. With separate data for every zone and the page lookup in
  the path, the worst view (1 km up, looking ahead) takes 18.8 ms, 14.2 at best, on a very busy
  Mac; the aim is 4 ms. It also fills 31,887 of our 41,779 pages. Astra is working on both. The
  fallback, merged far triangles, is being tried at the same time.
- **2026-12-22, frame times from the air are withdrawn.** The test script measured before the
  camera had moved, so the air and road times were really the start point, and the 25-zone
  times probably were too.
  The one that stands: 10.9 ms inside the village, with detail turned down, on a busy Mac. A
  frame has 8.3 ms. The page will now report where the camera was while it measured.
- **2026-12-22, the far world becomes merged triangles.** [Astra](../research/codex-far-speed.md)
  made the blocks 1.8 times faster with no pixel changed, and 6,094 pages smaller. The worst
  view still takes 9.7 ms on a busy Mac, and our limit is 4. So ground, rock, roofs and walls
  become merged triangles. Blocks may still draw far leaves and thin things in front of them:
  we build that if it costs 2 ms or less, and drop it above 4.
- **2026-12-22, no blocks at all.** Leaves as blocks cost 5.7 ms at best in the worst view,
  over our 4 ms line, so far leaves become merged leaf cards. The same test drew the solid part
  of 6,561 villages in about 0.2 ms as merged triangles, though all shared one plain-coloured
  mesh. New worry: full-detail triangles flicker far more than the blocks did in a 100 m/s
  flight, so merged leaf cards must pass that flicker test (`tools/fartrial`).
- **2026-12-22, frame times we can trust.** With the camera checked before every run, the first
  village world at 3456 x 2234 takes 2.7 ms inside the village, 3.8 ms on the road and 1.6 ms
  from 400 m up (medians; a frame has 8.3 ms). About 1.6 ms of that is sky, glow and final
  colour. The 10.9 ms seen earlier wasn't our drawing: an almost empty sky was slow then too.
  But detail stood at 4 to 13% of full, because the lists of triangle groups fill up. The merged
  triangles must fix that.
- **2026-12-22, merged triangles are in.** The village's 8 m tier went from 1,259 pages to 15,
  and the triangle groups at its worst spot from 345,719 to 67,826, with the strict crack proof
  passed. One village still wants 5,165 pages at its worst spot; our aim is 4,000. Files cooked
  before this are refused, so every zone is cooked again.
- **2026-12-22, the full grid counted with merged triangles.** 6,561 different villages at full
  detail want 135,144 pages from 25 m up and 6,744 from 8 km; we have 41,779. Clusters are about
  three times over near the ground too. In simulated flights detail settles at about 45% near
  the ground and 86% from 4 km, with no holes. The 4 m and 2 m steps are what is left to slim,
  and Astra has them. With ten shared files, as in the first demo, pages are no problem.
- **2026-12-22, the first real 81 x 81 grid exists as files.** Village and Glowfen with roads,
  6,561 zones sharing two files. In simulated flights it stays at full detail if the list of
  triangle groups holds 262,144; with Brasscap as a third kind, 78 to 87% near the ground. The
  engine drew it the same morning, from 400 m and 2 km up. Some far villages came out much
  coarser than their neighbours, and thin white dashes show in Glowfen. Both are open.
- **2026-12-22, outlines are a later engine feature.** Mossgate's inked lines are drawn over
  the whole picture from depth, with a mark per pixel that keeps grass and water out. A zone
  will be able to switch them on for its own pixels. Order: after smooth edges, before the halo;
  limit 0.5 ms, and free for zones that don't use them.
- **2026-12-22, seven simulated flights over the real 81 x 81 grid.** Village and Glowfen,
  shared files, list of 262,144 triangle groups: no missing land, but only two of seven keep
  full detail all the way. The lowest is 0.82, on the slow diagonal near the ground. With 6,561
  separate files none of the seven pass. The engine's own pictures from 2 and 8 km show villages
  coarser than the simulation says, which is being traced.
- **2026-12-22, one merge setting does not fit all zones.** Astra's village setting made
  Brasscap heavier near the ground, 679,000 groups instead of 424,000, so it stays out. The
  rounder tree crowns go in as a change of their own.
- **2026-12-22, the made-up purple forest really had gaps.** The crack check was right: one
  group dropped its last triangle at a shared corner, so the next group could move that corner.
  Fixed in the cook in commit 3246495. The check stays as strict as it was, with a test that
  holds it there. Files made by the older cook have to be checked again or cooked again.
- **2026-12-22, Signal Dunes can be crossed.** 2.5 million triangles placed, closed edges, a
  camel at each gate and at the crossing. Not cooked yet. Small pale marks on its south edge
  wall still have to be explained.
- **2026-12-22, far ground gets a small stored picture.** At 8 km the village's fields and paths
  melted into green blobs, though the right detail step was drawn. One picture of the ground
  from above, 96 KiB per zone at most, brings them back
  ([Astra's measurement](../research/codex-ground-pictures.md)). It takes over from 3 to 4 km,
  only where the ground is the single surface. Roofs, caves and cliffs keep today's way.
- **2026-12-22, two kinds of slit in the grid.** Far shapes shrink away from the cell border,
  which the cook will forbid. The road ring only touches the zone's land, so it will reach under it.
- **2026-12-22, far trees become round shells.** Astra's change is accepted by eye at 1, 2 and
  4 km and goes into the cook as its own commit.
- **2026-12-22, slits and black smears in the far shapes were both the simplifier's.** Corners on
  a cell's border now stay on it, and `cook check` tests the outline. A ground corner that slid
  onto a wall used to take over its normal and light; it now keeps its own. Every zone has to
  be cooked again to get both.
- **2026-12-22, Sky Reach is too heavy.** The cook finishes, but the file is 224 MB and 56,389
  pages, mostly single models close up that hardly get simpler. Being looked into.
- **2026-12-22, no special rule for small stones.** Letting all of Brasscap's 22,609 stones
  leave early would save 9.7% of its triangle groups near the ground, below the 15% that would
  justify it. Astra now looks at why close-up models hardly get simpler.
- **2026-12-22, why Sky Reach is so heavy: hidden copies.** Its small props are baked into big
  one-off meshes: 299,729 loose pieces, but only about 23,000 kinds. A loose piece keeps all its
  triangles until it is about as small as the allowed error. The zone will place whole props as
  copies instead. Goal: 2.5 million stored triangles, from 6.0 million.
- **2026-12-22, Brasscap's props are heavy for two reasons.** About half of their 1.05 million
  triangles repeat a shape that could be stored once. And seams in the wood grain stop pieces
  from merging: without them a test piece halved, 57,902 to 28,297 triangles. Astra is building
  the second fix in the cook, for far steps only.
- **2026-12-22, four kinds of zone fill the list of triangle groups at every height.** With
  Nalati and Brasscap in the grid, detail falls to 0.44 near the ground, 0.55 at 2 km and 0.88
  at 8 km, in the simulation. The village and Glowfen alone keep 1.00 from 2 km. So the far steps
  of the big zones, 4 m and coarser, have to get lighter before ten kinds can share the grid.
- **2026-12-22, the slits beside the roads are closed.** 12 stray pixels over 18 cameras, from
  2,989. All nine zones that exist have new road rings.
- **2026-12-22, Nalati's leaves fill the far grid.** Its file from before the round crowns holds
  300,590 triangles at the 8 m step, 217,459 of them leaves. At 32 m, 53,764 of 61,305. Whether
  the crowns fix it is being tested. Brasscap's far steps are mostly solid rock.
- **2026-12-22, Driftwood has its first version,** so all ten places exist as zones. Two builds
  in a row still differ, and shadows have to stay inside their own space before it's cooked.
- **2026-12-22, joining over seams in the wood grain is dropped.** It halved a test piece, but
  over all of Brasscap it moved work nearer to the eye: 750,746 triangle groups near the ground
  instead of 424,188. Part of that may come from a different pack, but it's no candidate.
- **2026-12-22, round crowns skip solid boughs.** Nalati's spruces are built from pieces of up to
  80 triangles, and the crown path takes flat cards only. Astra is widening it, with cones for
  conifers. Goal for Nalati: under 20,000 triangles at 8 m, from 300,590.
- **2026-12-22, one zone fills the four-kind grid.** Nalati draws 77 to 89% of the triangle
  groups of the land. From 8 km one Nalati costs 2,953 groups, one village 21. With the village's
  file in Nalati's cells, detail is 1.00 at every height. The simulation doesn't count standing
  copies yet, so its earlier numbers for four kinds were too good. Next: count them, then set
  limits per zone and distance that `cook check` prints.
- **2026-12-22, the full grid at full detail.** With the recooked village and Glowfen the page
  reaches detail 1.00 at eye height, 400 m, 2 km and 8 km, each within 3 seconds, with smooth
  edges on. Gaps at 8 km fell from 660,235 pixels to 2,555. Wrong trees near the eye were the
  page's fault: only 81 of about 860 zones had space for their models' detail, now all have.
- **2026-12-22, next is time.** At eye height a frame takes 7 to 16 ms on the busy card, against
  a goal of 6. Detail gives way before the frame rate does.
- **2026-12-22, ground pictures work on the village.** In a test drawing of the cooked file its
  fields, paths and roads are back at 8 km, and the mean colour moves by at most 1.4 of 255. It
  costs 96 KiB per zone and 2 to 3 s of cooking. Still to do: the cook's joins, the renderer's
  half, Glowfen's lake, and the 3 x 3 blocks.
- **2026-12-22, Nalati's trees, first trial.** All 1,742 tree copies bring 6,968 triangles to
  the 8 m step; one spruce model alone brought 291,720. Crack check and pictures still to come.
- **2026-12-22, Cratefall moves and can be crossed.** Decks, lift, freighter, drones and the
  hoist run on the clock. Its travel version stores 1.57 million triangles, from 3.45 million.
  The freighter flies a shorter oval inside its zone: things that cross borders would belong to
  the world, a later idea. Conveyors, ziplines and ladders wait for the walking stage.
- **2026-12-22, Nalati with the new trees** costs 2,129, 640 and 103 triangle groups from 4, 8
  and 16 km, against 7,530, 2,953 and 1,000. Its trees go in first; its land is looked at apart.
- **2026-12-22, copies were judged by another model's numbers.** The page added a model's place
  in the parts list twice, in every zone, for every model but the first. Far tree shapes showed
  inside near trees. Astra found it; one line fixes it. The crack check tests files, so it can't
  see this: a test that compares the card's choice with the processor's is being added. Times
  near the ground have to be measured again.
- **2026-12-22, Nalati's new trees are approved.** 218 cuts clean, pointed skyline kept, 21%
  less flicker at 1 and 2 km. Follow-up: more air between far trees, light on their boughs,
  blunt tops for round trees.
- **2026-12-22, four kinds fit from 2 km up.** Counted with standing copies and the new Nalati:
  detail 1.00 at 2 and 8 km; at 400 m 0.87 for land and 0.54 for copies; about 0.5 and 0.7 at
  the ground. Accepted for now: they go on the page once their files pass the crack check. The
  triangle limit (11 million) binds too, which earlier tables left out. The count has to be
  repeated against the page with the copies' fix. Next to lighten: Nalati's trees at 300 to
  1,000 m, then its land at the 2, 4 and 8 m steps.
- **2026-12-22, all ten zones can be crossed.** Driftwood was the last: two boardwalks on
  sandbars, a bridge on each arm so boats can pass, and a beach at road height all round. A
  boat needs 17 to 18 s from gate to gate at boost, a manta 23 s.
- **2026-12-22, giants lost half their leaves in the cook.** Pine Hollow's cook refused its own
  file. Models too large for one group now go on in ordinary steps until they fit.
- **2026-12-22, next for speed: don't draw what's hidden.** At eye height the page draws 8.8
  million triangles; about 6 million come from villages further away, most of them probably
  behind houses, trees and hills. Two passes with a depth pyramid, at most 0.6 ms, and the
  picture has to stay the same pixel for pixel, also right after a turn.
- **2026-12-22, the copies' fix is live** (8eeced8), with a test on the real card. The
  simulation now matches the page within 0.1% in triangles at all four heights. Detail also
  follows measured time now, aiming at 6 ms.
- **2026-12-22, hidden things are tested in one pass, not two.** Two would store 4 samples of
  colour and depth between them, about 250 MB. Instead a small depth picture is drawn first,
  with this frame's camera, from the solid things seen last frame, and everything is tested
  against it before it enters the lists.
- **2026-12-22, where the time goes at eye height.** Best run 6.3 ms: ground and buildings 2.4,
  copies 1.8 (1.0 of it choosing them), sky and final colour 1.0, smooth edges 0.6. Good to
  half a millisecond. Far triangles are cheap, about 0.25 ms per million, so hiding things
  mostly saves room in the list of triangle groups.
- **2026-12-22, a budget for every zone.** If all zones cost the same, one may cost about this
  much, trees and props included. `cook check` will print it as a warning.

  | Seen from | Triangle groups | Triangles |
  |---|---:|---:|
  | 1 km | 8,600 | 295,000 |
  | 2 km | 2,950 | 117,000 |
  | 4 km | 1,100 | 55,000 |
  | 8 km | 200 | 12,000 |
  | 16 km | 35 | 2,400 |

  From 400 m up the village stands at 1.11 times its share, Glowfen 0.52, Brasscap 1.32 and
  Nalati 3.17, before its second set of trees. Ten kinds need lighter zones, or a lower
  setting for "full" if nobody can see the difference; that's being tested.
- **2026-12-22, spruces for 300 to 1,000 m.** All 1,583 at 500 m: 66,646 groups to 8,888.
  They look better than the originals from there. Full cook and proof still running.
- **2026-12-22, Pine Hollow cooks,** 92.5 MB, 218 cuts clean, as a trial.
- **2026-12-22, Cratefall and Driftwood are finished as zones** and wait for the cook. All
  1.98 million triangles of Driftwood's land and buildings match the room exactly. One agent
  now runs the cook's queue, so the one who writes the cook can keep to the code.
- **2026-12-22, all seven simulated flights pass** on the full grid of villages and Glowfens,
  standing copies included: no land missing in 3,357 frames, nothing late, land at full detail
  throughout. Trees and props drop to 0.60 at the lowest. Pages fill a quarter of their pool.
- **2026-12-22, correction: Nalati is still 3 to 6 times over its budget.** The earlier counts
  by distance came from a measurement whose distances were only labels. Measured as the budget
  is, Nalati with all its new trees costs 30,695 groups at 1 km, 16,438 at 2 and 5,731 at 4,
  where 8,600, 2,950 and 1,100 are its share. Loose rocks and plants are next.
- **2026-12-22, what makes Nalati and Brasscap heavy from 1 km on.** Ferns are 6,949 of
  Nalati's 16,438 groups at 2 km, though each is only a pixel or two wide. Its 1,742 far trees
  cost one group each at 4 km. In Brasscap the props are more than half at 2 km. So: small
  copies leave by their size on screen, in every zone; far trees fold into the land earlier,
  many to a group; and Brasscap's props become copies.
- **2026-12-22, Pine Hollow is proven but can't join yet.** At 8 km it costs 187 times its
  share: two spruces make 31,090 of 37,370 groups. Their leaf cards have four triangles, and
  the rule for round crowns took cards of two. The rule becomes one for any marked leaves, and
  the cook will name every marked tree that gets no crown.
- **2026-12-22, the final Nalati is proven** and takes the trial's place in the four-kind grid.
  Its spruces for 300 to 1,000 m wait: the newest check refuses one of them.
- **2026-12-22, Pine Hollow's first light forest is held for its look.** It passes 218 cuts
  and the world's 36 m limit (its last shape is 32 m off), but the Heartpine turns too dark at
  1 km and the outer giants become diamonds without trunks at 4 km.
- **2026-12-22, copies join the land unsimplified.** Pine Hollow costs about 340,000 triangles
  all the way from 5 to 8.2 km, 247,000 of them raw copies, and 14,000 at 8.6 km. Next in the
  cook: simplify copies before they join. To be measured on Nalati and Brasscap too.
- **2026-12-22, four kinds fail the simulated dive from 16 km.** No land is missing, but
  quality falls to 0.78 and 120 groups come late, because the draw limits are nearly full near
  the ground. Nalati's land and Brasscap have to get lighter.
- **2026-12-22, ten of eleven zones get a ground picture.** Only Nine Dragon doesn't: under a
  tenth of its land has a single floor. The tone fix was measured and dropped.
- **2026-12-22, Pine Hollow's light forest is accepted.** Proven (218 cuts), its look holds at
  300 m, 1 km and 4 km, and it draws 3,417 groups at 8 km instead of 37,370. Next: a new pack,
  its road ring and a cook.
- **2026-12-22, Nine Dragon cooks, five times too big:** 267 MB and 104,977 pages. Large worlds
  refuse its last shape. The likely cause is tiny copies that join the land in full. The cook
  will choose when copies join by cost; Astra works on simplifying what joins.
- **2026-12-22, the budget looks at the whole range,** every 250 m, not at five distances. Worst
  ratios: Pine Hollow 21.3 (8.4 km), Nalati 5.7 (2.0 km), Brasscap 2.2 (0.9 km).
- **2026-12-22, four kinds of zone are drawn in one 81 x 81 grid** by the engine, at full
  resolution. Land detail is 0.69 at eye height, 0.78 at 400 m, 0.96 at 2 km and 1.00 at 8 km;
  copies are full throughout. Not timed on a quiet Mac. Faults seen: black specks along
  outlines, slits and a dark far triangle in Brasscap's outer wall.
- **2026-12-22, the sky blends across the road.** It changed in one frame at a border. Land
  keeps its hard seams and its own light; only the camera's sky, exposure and glow blend over
  the 62 m between two zones, and take at least 0.3 s.
- **2026-12-22, the road ring is heavy:** a third of the triangles from 400 m, mostly kerbs. It
  gets a goal of a tenth of a zone's share.
- **2026-12-22, Pine Hollow's patch is held.** It made the village six times heavier at 500 m.
- **2026-12-22, simplifying copies before they join is closed.** It could touch at most 30 to
  42% of Pine Hollow's raw copies at 8 km ([count](../research/codex-copy-join.md)). Far trees
  get one shape with a plain trunk first, then small things leave by their size on screen.
- **2026-12-22, every zone is cooked once for faults and weight,** and again when the zones and
  the road ring are lighter. Cratefall: 110.7 MB, 2.7 times too heavy from 400 m, nearly all
  of it its own merged shapes. Sky Reach's travel version stores 2.2 million triangles.
- **2026-12-22, why Nine Dragon is big:** small groups of copies go straight into the finest
  shape, 4.7 million triangles of them. The cook will count all copies of a mesh together. At
  most 24% of its area is hidden from outside, so leaving that out isn't the next step.
- **2026-12-22, first cooks.** Times too heavy for a full grid from 400 m: Signal Dunes 2.34
  (71.5 MB, clean; one sleeping giant is 70% of it at 16 km), Cratefall 2.71 (110.7 MB, clean),
  Driftwood 5.54 (129.2 MB, refused: a far shape is 204.7 m off). Places nobody outside can
  see, like Driftwood's Dry Deep, get marked gone by about 500 m.
- **2026-12-22, one round of cooks for everything lighter:** Pine Hollow's forest (corrected and
  accepted), a lighter road ring without double walls, joined edge walls.
- **2026-12-22, Nine Dragon's house fronts are all different, its bays aren't:** 72,484 bays come
  down to 504. Tried on level 5 first.
- **2026-12-22, the first real test for pops.** The finder proved itself first, 6 of 6. In a slow
  approach to a village (1,201 pictures, two kinds of zone) the sky jumps at every border, and
  one faint patch came late. Among the 30 strongest changes no geometry, texture or plant
  jumped. Not covered yet: loading at a real pace, and steering by time.
- **2026-12-22, hiding is on and the sky blends** (829f333). Hiding uses only the frame's own
  near shapes. At most 12 pixels differ in still views; it costs about 0.3 ms and saves 0.65 ms
  at eye height and 1.0 ms in the woods. With it, four kinds keep 0.96 of the land's detail at
  eye height instead of 0.69. In motion, both still have to pass the pop finder.
- **2026-12-22, far trees get one shape with a plain trunk** where that's cheaper. In a trial
  Pine Hollow's worst ratio falls from 21.5 to 7.7, now at 500 m. Small things leaving by their
  size on screen comes next.
- **2026-12-22, white dashes at Glowfen's edges are gaps:** land and road end on one line but at
  different heights. The road takes over the land's own points, `cook check` learns to see it,
  and all ringed cooks wait for that.
- **2026-12-22, how much detail can be seen.** At eye height 0.85 can't be told from 1.00. From
  400 m the ground looks the same down to 0.5, but tree crowns turn into smooth balls. So land
  runs at 0.85 as its full, copies at 1.00 until crowns look better, and under pressure land
  gives way before copies do. Seen with two kinds of zone; cliffs still to be checked.
- **2026-12-22, ground pictures are drawn** (4c40595): fields, paths and lakes to the horizon.
- **2026-12-22, cut-out leaves were drawn as full rectangles far away.** Pine Hollow's tree tips
  were blocks. Its cards get the outline of what their picture covers; a rule for every zone
  comes later.
- **2026-12-22, land and road meet at every step.** The verge takes the land's own border points
  (66d02e9), and `cook check` refuses a zone where the two differ in height (8dcadcc). A fresh
  Glowfen passes; files with the old ring fail, as they should.
- **2026-12-22, far trees have plain trunks** where that costs less (9b5012c): Pine Hollow's
  worst ratio 21.5 to 7.7, the village's 1.87 to 1.49.
- **2026-12-22, Brasscap's edge is one wall** (622baac), 1.0 times its share at 500 m and 1.6 at
  1 km. Past 4 km it is at 5.7: room made for things that end far away raises the error of land
  groups, and that doubles up to the top, so far shapes are drawn too long. Being fixed.
- **2026-12-22, Nine Dragon's bays are dropped.** One model for each bay made level 5 heavier.
  Roofs, thin things and swaying lanterns are its far weight.
- **2026-12-22, noclip on and off (asked for by Jake).** Key N. On is today's free flight and the
  default. Off is still flying, without gravity, but the camera is a ball that slides along
  ground, rock and buildings; leaves, plants and water let it through. The solid shapes come from
  what is drawn and stream in their own chunk, and walking will use the same ones later.
  Automatic flights and tests always run with noclip on.
- **2026-12-22, walking comes into the first demo (asked for by Jake).** Key F switches between
  flying and walking: gravity, run, jump and double jump, first person. Swimming, climbing, the
  hoverboard and rides still come later, on the same solid shapes.
- **2026-12-22, small things leave by size** once they are about 2 pixels wide, where that costs
  less than folding them into the land: Nalati 45% lighter at 2 km.
- **2026-12-22, Jake flew it: quality keeps swapping.** Measured on the live page: 11 collapses
  of the models' detail in 76 seconds, from 1.00 down to 0.02, and still 8 without the time
  limit. Land and models share one room and take turns. First aid: neither changes by more than
  a few per cent a second, and models stay above 0.6. The cure: one number for both, worked out
  ahead from the sizes instead of felt for. The picture's size follows the frame time.
- **2026-12-22, leaves that swap are fixed in the cook.** Leaves that go shrink by the area that
  the others gain, over a longer band, and halve only once per step. No extra triangles. Smaller
  leaf cards were tried and cost up to 80% more, so they're dropped.
- **2026-12-22, all tests run in headless Chrome,** except the real 120 FPS series.
- **2026-12-22, up to 15 agents.** New lanes: Mossgate, Sky Reach, Signal Dunes, Nine Dragon,
  and the honest run over made-up zones.
- **2026-12-22, roads belong to the zones.** Each zone carries its own half of the roads round
  it. The middle of every road is level, so any two halves meet, however the grid is shuffled.
- **2026-12-22, fog stays inside its zone.** The first view with two kinds of zone showed
  Glowfen as a black slab: its night fog was counted all the way to the camera. Now only the
  part of the view inside the whole zone's box counts. Zones still keep their own light.
- **2026-12-22, painted detail is lost past 240 m.** The plan had baked pictures for the far
  look. The cook stores one colour per point, so rows of windows, signs and ground patterns
  fade away with distance. The fix ([Astra's design](../research/codex-far-look.md)): better
  averaged point colours everywhere, and small baked pictures only for surfaces that need
  them, signs first, then bright walls. They fade out between 320 and 480 m. Zones do nothing.
- **2026-12-22, 25 zones at once.** A shuffled 5 x 5 grid draws in the engine, all Glowfen:
  the time first written here was withdrawn, see below. The big zones are refused for now,
  because a group may have 32 finer groups and the cook made 35.
- **2026-12-22, the village's crack is real.** The strict check was right. A piece can fold
  part of a thin open strip away and leave nothing at a point it shares, and then a coarser
  neighbour moves that point. Fixed in the cook, and the check stays strict. The village and
  both Glowfens pass it.
- **2026-12-22, why frames go missing** ([Astra's report](../research/codex-frame-pacing.md)).
  On a busy Mac even an empty page missed at least 0.38% of frames (20 of 5,280); our mark is
  0.1%. The drawing took 0.4 ms at most. Either Chrome stops calling the page for a moment, or
  a finished picture isn't shown. A faster renderer can't fix either. So: no change to how
  we draw, a diary for every frame, and no verdict until the empty page itself holds 120.
- **2026-12-22, each zone gets its own final colours.** The plan had one tone curve for all.
  Every clean room has its own, with its own contrast and saturation. A zone now ships a small
  colour table, 128 KB, and each pixel uses the table of the zone it came from.
- **2026-12-22, first real 120 FPS runs: not judged.** In fullscreen the tool recorded the
  wrong window and fell back on Chrome's trace. Checked side by side, the trace called 388
  shown frames lost and hid 18 real misses, so its fullscreen figures (80 to 96% on time) are
  void. One run in a window used the good ruler: 94.9% on time, with the processor up to 90%
  busy. The tool now records the right window and flies an empty page before and after each
  run. If the empty page can't hold 120, the run doesn't count.
- **2026-12-22, no phone checks in the Simulator.** Safari in the iOS Simulator (26.5 and
  27.0) offers no WebGPU, so our page can't run there. Phone checks use desktop WebKit and
  slowed Chrome. Neither shows what a real iPhone does.
- **2026-12-22, far detail is too heavy.** Glowfen's 16 m step takes about 22 pages. If every
  zone within 16 km were like it, that would need about 55,000 pages; the limit is 41,779.
  The cook has to get a whole zone down to 1 to 3 pages at that distance. Being worked on.
- **2026-12-22, the far look is baked by the real shaders.** The plan left open whether the
  cook needs its own evaluator. It runs each zone's compiled shaders on the graphics chip
  instead, so close and far can't drift apart. Old zone graphs convert too: 129 of 198 so far.
- **2026-12-22, fields of plants.** The plan kept every plant as a listed copy. The village
  alone would need over 100 million blades. Grass, crops and flowers are now a map that the
  engine grows plants from near the camera, always the same ones. Trees stay listed.
- **2026-12-22, travel versions.** The plan moved each room over as it is. Jake pointed out
  that Sky Reach is chaotic and hard to cross. Every zone now has a travel version, and
  the grid uses those.
