# How Unreal Engine 5 runs big worlds, and what to take from it

> Written by: Claude, 2026-12-22. Web research, no hands-on testing.
> Numbers in square brackets, like [3], point to the source list near the end.
> "Our sum" or "suggestion" marks my own arithmetic or advice, not a source.

## The short version

Unreal hides loading by doing five things at once. It cuts the world into
cells. It always has a cheap far version of everything on screen. It loads
in the background, a few milliseconds per frame. It keeps each kind of memory
in a fixed-size pool. And it prepares shaders before they are needed.

Most of Unreal's hard engineering exists because its world is made of flexible
objects ("actors") that are slow to create and destroy. Epic's newest streaming
work, Fast Geometry Streaming, removes those objects and treats a cell as one
block of plain data. **We can start where Epic has ended up:** a cell file that
is already laid out the way the GPU and the collision code want it.

Three findings matter for our plan straight away:

1. **Safari runs pages at 60 Hz by default, even on 120 Hz iPhones.** As of
   February 2026 a user had to turn off a Safari feature flag to get 120 [31].
   The Safari 27 release notes mention no change [31]. Test it on the phone
   first.
2. **Unreal's own frame budgets do not fit in 120 FPS.** Its default streaming
   limits add up to 11 ms a frame. Our whole frame is 8.3 ms.
3. **Unreal 5.9 now runs in the browser, and its limits are a warning.** There
   is no Nanite and no virtual shadow maps. The iPhone build runs on a single
   thread, and games crash above 2 GB of WebAssembly memory [2][3][4].

## Which Unreal is newest

**Unreal Engine 5.9**, posted on 10 December 2026 [1]. Epic had called 5.8
(June 2026) the last planned major UE5 release but kept 5.9 open as an option.
Unreal Engine 6 early access is aimed at the end of 2027 [5].

5.9 adds an experimental web target using WebAssembly and WebGPU:

| Item                      | Published value                            |
|---------------------------|--------------------------------------------|
| Minimum browsers          | iOS 27, Chromium 133 [2]                   |
| Memory cap                | 4 GB heap by design [2]                    |
| Crash point (Preview 1)   | above 2 GB [4]                             |
| Phone renderer            | "mobile forward" [2]                       |
| Desktop renderer          | "mobile deferred" [2]                      |
| Not supported             | Nanite, virtual shadow maps, ray tracing   |
| iPhone threads            | single-threaded by default [3][4]          |
| Multiplayer               | WebSocket relay to a native server [3]     |
| Template code size        | about 140 MB, 26 MB with Brotli [3]        |

Epic also warns that forcing multithreading can crash or freeze phones at
startup, and that iOS 26 uses much more memory per thread than iOS 27 [4].

## Our numbers, for comparison

These are our sums from an 81 x 81 grid of 562.5 m cells.

| Question                                    | Answer                   |
|---------------------------------------------|--------------------------|
| World width                                 | 45.6 km                  |
| Time to cross one cell at 30 m/s            | 18.8 s                   |
| Time to cross one cell at 100 m/s           | 5.6 s                    |
| New cells per crossing, 3 x 3 ring          | 3 (5 through a corner)   |
| Steady load rate at 100 m/s, straight       | 0.53 cells per second    |
| Network needed if a cell is 5 MB            | 21 Mbit/s                |
| Network needed if a cell is 10 MB           | 43 Mbit/s                |
| Frame time at 120 FPS                       | 8.33 ms                  |
| Distance moved per frame at 100 m/s         | 0.83 m                   |

**A cell's download size is the real speed limit.** At 100 m/s, 10 MB cells
need a sustained 43 Mbit/s, which mobile data often will not give.

---

## 1. World Partition: cutting the world into cells

**How it works.** The world is one map. At build time Unreal sorts everything
into a grid of cells. At run time each "streaming source", normally the player,
has a radius, and cells inside it are loaded [6].

| Setting                               | Default                        |
|---------------------------------------|--------------------------------|
| Cell size                             | 128 m [6]                      |
| Loading range                         | 256 m [6]                      |
| Each higher grid level                | double the cell size [6]       |
| Cells loading at once                 | 4 [6]                          |
| Loading shape                         | a sphere around the player [6] |
| Block the game if loading is late     | off per grid [6]               |
| Weight of view angle in the ordering  | 0.4, from 0 to 1 (UE 5.4) [7]  |
| "Too late" test                       | distance / range < 0.25 [7]    |

**Grids.** Large objects move up to coarser grid levels, so a big object loads
from further away. Epic advises starting with a single grid, because more than
one can hurt performance [6].

**Priority and speed.** A cell takes the highest priority of any source that
touches it [6]. Unreal then orders cells using distance and the angle between
the player's facing and the cell. A source also measures its own average
velocity from past positions, and a flag lets that velocity count in the
ordering [8][9]. So speed changes the *order* of loading. I found no sign that
it makes the loading *radius* bigger.

At 100 m/s the default 256 m range gives only 2.6 s of warning (our sum).

**When loading is late.** Unreal can stop the game until the cell is ready, so
that players do not fall through the ground. That is a visible hitch. For
teleports, Epic's advice is to place a second streaming source at the target
first, and move the player once it has loaded [10].

**Data layers.** Named sets of objects that can be unloaded, loaded but hidden,
or active. Only the server may change the shared ones [11]. They are for story
changes and events, which we do not have.

**One File Per Actor.** Each object is saved in its own file so that many
people can edit one map. It exists only in the editor. The shipped game packs
the objects back into cells [12].

**Fast Geometry Streaming ("FastGeo").** Added in 5.6 and shown in The Witcher
4 tech demo, which ran at 60 FPS on a PlayStation 5 [13]. It was still marked
experimental in 5.8 [14]. It works like this [10][14]:

- At build time, static scenery stops being thousands of objects. Each cell
  gets one container of plain data.
- Loading then starts two background jobs, one for collision and one for
  drawing.
- Instance positions are compressed and sorted by location at build time.
- A dedicated server drops anything that is only for drawing.
- It covers only things that never move and have no game logic.

Epic's test, one cell with 900 identical meshes, development build [10]:

| Step                         | Before     | With FastGeo |
|------------------------------|------------|--------------|
| Background loading           | 14.0 ms    | 4.6 ms       |
| Adding the cell, game thread | 132.3 ms   | 23.3 ms      |
| Removing the cell            | 133.6 ms   | 28.2 ms      |

Adding and removing are normally spread over several frames. In Epic's City
Sample, compressed instance positions cut memory from 184 MB to 70 MB with no
measured frame-time cost, and Epic runs its drawing jobs there with a 1 ms
budget and four workers [14]. City Sample is about 4 km by 4 km [15].

**For us**

- **Copy:** one grid, one file per cell, the player as the only source.
- **Copy:** the FastGeo idea. A cell file is a header plus ready-to-upload
  blocks. No per-object setup when it loads.
- **Change:** order loads by *time until the player gets there*, not by
  distance. Speed then matters without extra rules.
- **Suggestion:** full detail for the 3 x 3 cells around the player, with extra
  distance before unloading so that turning back does not reload.
- **Skip:** data layers, several grids, blocking loads. If a cell is late, show
  its far version and keep its collision ready (see section 5).

## 2. HLOD: far land

**How it is made.** HLOD means one simplified stand-in for a whole group of
objects. Unreal builds it ahead of time. The main choices are [16]:

| Type              | What it does                                     |
|-------------------|--------------------------------------------------|
| Instancing        | Draws each object's cheapest version             |
| Merged mesh       | Joins objects into one mesh                      |
| Simplified mesh   | Joins, reduces, bakes one material               |
| Approximated mesh | Rebuilds the shape from voxels, bakes a material |

HLODs can be stacked. By default each level doubles the cell size and loading
range of the one below, and any level can be set to stay loaded forever [16].

**What it costs.** Mostly build time and memory. Epic's advice is to drop small
objects, cut away triangles hidden under the land, and turn off features that
nobody can see from afar. Its page gives no triangle or memory targets [16].
For Fortnite islands Epic says streaming with HLODs uses more memory than
streaming alone, but without them far things simply vanish [17].

**How the change is hidden.** Unreal keeps the real cell for a few extra frames
(five by default) while the far version's textures and geometry arrive. It
swaps only when the replacement is ready [16]. The page describes no fade.

**For us**

- **Copy:** build a far mesh with one baked texture for every cell, offline.
  The voxel-style rebuild suits dense towns better than simplifying them.
- **Copy:** never remove the old version until the new one is fully on the GPU.
- **Suggestion:** three tiers. Full detail nearby, one far mesh per cell out to
  about 2.5 km, then a single always-loaded map of the whole world.
- **Suggestion:** about 72 far meshes fit in that middle ring. At 1,500
  triangles each that is 108,000 triangles before removing what is off screen.
- **Suggestion:** fade over about a quarter of a second with a dither pattern.
  Use it only during the swap, because pixel discard slows phone GPUs.

## 3. Nanite and virtual shadow maps

**Nanite's idea.** Cut each mesh into small clusters, build coarser versions of
groups of clusters, then draw only the detail the screen can show. The figures
come from Epic's SIGGRAPH 2021 talk [18] unless marked:

| Item                             | Value                              |
|----------------------------------|------------------------------------|
| Cluster                          | up to 128 triangles, about 2 KB    |
| Group (the unit that is swapped) | 8 to 32 clusters                   |
| Streaming page                   | 128 KB, all the same size          |
| Always in memory                 | one root page per mesh, coarse     |
| Triangles drawn in the demo      | about 25 million a frame           |
| Same scene the old way           | over 1 billion                     |
| Size on disk                     | 5.6 bytes per Nanite triangle      |
| Streaming pool                   | 512 MB by default (UE 5.4) [7]     |
| New pages per frame              | 128 at most (UE 5.4) [7]           |

The GPU notes which pages it wanted, with a priority based on visible error.
The CPU reads that list later, loads the most important pages and evicts the
least important. When the pool is too small, Epic staff say Nanite lowers
detail everywhere to fit [19].

**On phones.** Epic lists desktops and consoles as Nanite platforms [20], and
its web build does not support Nanite [2]. Arm got it running on a high-end
Android phone in June 2026, using a modified engine [21]:

| Arm's test (Mali-G925 phone)            | Frames per second     |
|-----------------------------------------|-----------------------|
| Forest demo, Nanite on, before tuning   | about 15              |
| Wind movement and cut-out leaves off    | about 36              |
| 76k-triangle trees, Nanite              | 44                    |
| 76k-triangle trees, no Nanite           | 27                    |
| Their target                            | 30                    |

So the idea helps with very heavy meshes, but nowhere near 120 FPS.

**In the browser.** WebGPU has no mesh shaders, and a contributor said in June
2026 not to expect them soon [22]. One hobby project does run a Nanite-like
renderer in WebGPU. Its author says missing 64-bit atomics are the main
problem, forcing depth down to 16 bits, and that it has no streaming [23].

**What still works without mesh shaders**

- Fixed-size pages, so memory never breaks into odd gaps.
- The coarsest version always in memory, so there is always something to draw.
- Asking for detail by visible error, not by distance alone.
- Culling chunks in a compute pass, then drawing with ordinary indexed draws.

**Virtual shadow maps.** One huge 16K x 16K shadow map per light, split into
128 x 128 pages. Only pages that visible pixels need are drawn, and pages are
kept between frames. Sunlight uses 17 nested levels by default, from 64 cm to
about 40 km [24].

- Any movement of the light throws away all its cached pages [24].
- Objects that sway or animate throw away the pages they touch [24].
- Objects that do not use Nanite cost much more to draw into it [24].
- The page pool runs from 512 to 4,096 pages by quality setting (UE 5.4) [7].
  That is 32 to 256 MB at four bytes per pixel (our sum).
- Epic aims it at high-end desktops and consoles [24].

**For us**

- **Skip** both systems.
- **Copy the smaller idea:** split each cell into chunks of roughly 64 m, give
  each chunk three or four detail levels, and keep the coarsest one loaded.
- **Shadows (suggestion):** if the sun stays still, bake scenery shadows into
  the cell file and draw a small live shadow map only for players. If the sun
  must move, use two or three ordinary cascades and redraw the far one rarely.

## 4. Textures

**How Unreal decides.** For every texture it works out which size gives about
one texel per pixel, checks whether the object was actually visible, then tries
to fit the total into a fixed pool. Most of this runs on a worker thread [25].

| Setting                              | Value (UE 5.4 config) [7]       |
|--------------------------------------|---------------------------------|
| Pool, low to top quality             | 400, 600, 800, 1,000 MB         |
| Pool, cinematic                      | 3,000 MB                        |
| Scratch memory for changes in flight | 50 MB                           |

**When over budget** [25]:

1. It lowers planned sizes one step at a time until everything fits.
2. Sizes nobody can see go first, oldest first.
3. Land textures and textures already reduced are protected longest.

When loading, visible sizes come first, then land and characters. Textures that
are furthest from their target come before those that are nearly there.

**Virtual textures** cut one large texture into tiles, 128 texels by default,
and load only the tiles seen. If that pool overflows, tiles are evicted and
reloaded over and over, so the screen flickers and disk traffic rises. An
optional setting avoids this by lowering detail everywhere until the pool
copes [26].

**For us**

- **Copy:** a fixed texture pool with a hard limit, and the rule "blur, never
  fail and never grow".
- **Suggestion:** use texture arrays with equal-sized slots. Keep the small
  sizes of every texture in the first part of the cell file, so a cell can
  appear slightly blurred and sharpen after.
- **Our sum:** a compressed 1024 x 1024 texture at one byte per texel takes
  1.33 MB with its smaller sizes, so 128 slots take 171 MB.
- **Useful find:** Epic says iPhones from the 15 Pro on accept the desktop "BC"
  texture format [4]. One BC set could serve both of our targets.
- **Skip:** virtual textures and GPU feedback.

## 5. Hitches: what causes stutter

Epic's Ari Arnbjörnsson listed seven causes in "The Great Hitch Hunt" (Unreal
Fest Orlando 2025) [27]. Epic's level streaming guide (last updated January
2026) goes deeper on the first [10].

| Cause               | Epic's fix                                       |
|---------------------|--------------------------------------------------|
| Level streaming     | Far fewer objects; instances; FastGeo            |
| Physics setup       | Simple shapes; build collision off main thread   |
| Spawning objects    | Limit per frame; reuse from pools                |
| Shader pipelines    | Prepare them all before use                      |
| Garbage collection  | Fewer objects; run it at quiet times             |
| Blocking loads      | Ban them; check for them automatically           |
| Too much game logic | Turn off updates; fake far things                |

**Time slicing.** Unreal does a little loading work each frame and stops when
time runs out. The defaults are [7][10]:

| Work on the main thread               | Limit per frame   |
|---------------------------------------|-------------------|
| Finishing loaded data                 | 5 ms              |
| Adding a cell's objects               | 5 ms              |
| Removing objects                      | 1 ms (UE 5.4)     |

Two details are worth remembering [10]:

- **Limits overshoot.** Time is checked only between jobs, and by default only
  after every ten components. One big item can blow the limit alone. Epic shows
  a 5 ms limit turning into 8.8 ms.
- **Moving work to another thread is not enough.** Background collision setup
  locks the physics world, so the main thread can still wait. Epic suggests
  small pieces and a 3 to 5 ms limit on that work too.

Finishing many shader pipelines in the same frame also caused 20 to 30 ms
spikes in FastGeo until Epic spread that work out [14].

**Garbage collection.** Unreal cleans up dead objects about every 61 seconds,
and once 64 unloaded cells are waiting. Finding the dead objects must finish in
one frame, which is the stall. A version that spreads over frames exists, but
as of 5.7 Epic called it useful only on single-threaded servers [10][28].

**Shader pipelines.** Unreal collects the pipelines an object may need as it
loads and builds them on background threads. If one is not ready, the object is
not drawn yet, or is drawn with a plain material [29]. Keeping the finished
pipelines in memory cost Fortnite about 2 GB [10].

**For us**

- **Copy the shape, not the numbers.** Suggestion: at most 1 ms of streaming
  work per frame in total, with every job small enough to finish in 0.25 ms.
- **Suggestion:** upload in small pieces. Three 10 MB cells spread over 2.8 s
  is about 90 KB a frame.
- **Rule: zones are data and may never bring their own shader.** With a fixed
  list of a few dozen pipelines, all built behind the first screen, this whole
  class of stutter goes away.
- **Rust has no garbage collector, but the browser does.** Free GPU buffers
  yourself, and do not create JavaScript objects every frame.
- **Collision first.** Put it in its own small block at the front of the cell
  file, so the ground is solid before the scenery appears.
- **Copy Epic's test trick.** Unreal reuses cells still in memory, which makes
  revisits look fast, and Epic says to turn that off when measuring [10]. The
  README says eight zones repeat across our grid, so a cache would hide real
  loading costs. Test with every cell treated as different.

## 6. Memory

**Unreal's approach** is a set of fixed pools: textures, geometry pages, shadow
pages and scratch space. Same-sized pages avoid gaps. Epic chose them for
Nanite for that reason, with about 1% waste [18]. When a texture or geometry
pool is full, quality drops.

A pool without a safe fallback is a bug. If the virtual shadow map pool
overflows, Epic warns of visible corruption [24].

**On phones** the system kills an app that uses too much. A comment on a WebKit
bug says a web page has no fixed limit, because it depends on pressure at the
time [30]. I found no measured limit for an iPhone 17 Pro tab.

**For us**

- **WebAssembly memory can grow but never shrinks.** One spike stays for the
  whole visit. So allocate the pools once at start and never grow them.
- **Suggestion:** 16 equal cell slots, which covers nine active cells, five
  arriving through a corner, and two spare. A cell that will not fit a slot
  should fail the build, not the game.
- **Suggestion:** aim for under 1 GB in total, with an on-screen counter for
  every pool. Then ride for an hour and check that the line stays flat.
- **Skip:** defragmentation. Equal slots do not fragment.

## 7. Networking for many players

**Scale.** Fortnite Battle Royale starts with 100 players and about 50,000
networked objects per server [32]. In October 2017 Epic's goal was 100 players
at 20 updates a second [33]. Press reports say patch 4.2 raised that to 30
[34]. I found no current figure from Epic.

**Who hears about what**

| Tool              | Idea                                               |
|-------------------|----------------------------------------------------|
| Relevancy         | Each object checks each player. Simple but slow    |
| Dormancy          | Objects that are not changing are skipped entirely |
| Replication Graph | Objects sit in a location grid; look up the cell   |
| Iris              | One compact copy of state, shared by everyone      |

- The Replication Graph removes the check of every object against every player,
  which can overload the server's CPU [32].
- Dormancy can save "multiple milliseconds" of server time per frame [35].
- Iris packs changes once and reuses the result for all players. Epic's 5.9
  documentation still labels it experimental and gives no speed figures [36].
- In Iris, priority builds up each tick until an object is sent, so distant
  things still get a turn. The defaults fall from 1.0 near the viewer to 0.1
  far away [37].

**Movement.** The player's own machine moves at once, keeps each move, and
sends it. The server repeats the move and either agrees or sends a correction.
The client then rewinds and replays the moves the server has not confirmed.
Similar moves are merged to save bandwidth, and moves travel unreliably because
a lost one is sent again [38]. Default values from UE 5.4 [7]:

| Setting                                | Default                      |
|----------------------------------------|------------------------------|
| Moves sent                             | about 60 a second            |
| Moves sent, more than 10 players       | about 45 a second            |
| Error allowed before a correction      | 1.7 cm (squared value is 3)  |

**Mass** runs crowds as plain data in tables. Near ones are full characters and
far ones are simple instanced meshes [39]. The Matrix Awakens showed 35,000
simulated pedestrians and 17,000 traffic vehicles [40].

**For us**

- **Copy:** a location grid on the server. Our world cells already are one.
  Players hear about others in their 3 x 3 cells.
- **Copy:** predict, confirm, replay. We can share one Rust movement crate
  between client and server. Use a fixed step and the same maths library on
  both sides, or results will drift. At 100 m/s one 120 Hz step is 0.83 m.
- **Copy:** build-up priority with a byte limit per player, so a crowd lowers
  update rates and never floods the connection.
- **Suggestion:** a 30 Hz server. At 16 bytes per visible player, 64 players
  cost each client about 31 KB a second (our sum, before packet overhead).
- **Copy Mass's look only:** near riders animated, far riders as instances.
- **Good news:** Safari 26.4 (March 2026) added WebTransport [41], which can
  send data without waiting for lost packets. Keep WebSocket as a fallback.
- **Skip:** Iris, Replication Graph classes, dormancy. We only sync players.

## 8. Very large coordinates

Ordinary 32-bit numbers get coarse far from zero, and things start to shake.
Unreal 5 moved to 64-bit positions, raising the allowed world size from 21 km
to 88 million km [42]. GPUs still work mainly in 32 bits. Shaders use two
numbers per value, and Epic recommends positions relative to the camera as the
most precise and cheapest option [43].

Origin rebasing is the older trick of moving the whole world so the player is
near zero. Epic's current large-world page does not mention it [42].

**For us (our sums).** At 45 km from zero, 32-bit steps are 3.9 mm, enough to
see shaking up close. Inside one 562.5 m cell they are 0.06 mm.

- **Smallest answer:** store a position as *cell number plus offset inside the
  cell*. Subtract the camera's cell before anything reaches the GPU.
- That also shrinks network messages, and there is never a moment when the
  whole world has to shift.
- **Skip:** 64-bit shader maths and origin rebasing.

## 9. Mobile renderer advice

| Topic            | Epic's published advice                           |
|------------------|---------------------------------------------------|
| Draw calls       | 700 at most per view [44]                         |
| Draw calls       | about 700 on a Galaxy Tab S6, under 500 below [45]|
| Triangles        | 500k at most (30 FPS on old iPads) [44]           |
| Texture samplers | 5 available; use as few as possible [44]          |
| See-through      | overdraw can double GPU time or worse [44]        |
| Cut-out leaves   | use sparingly, over little of the screen [44]     |
| Many vertices    | fine; costly normal maps are often worse [45]     |

These are old or mid-range devices, and the triangle limit is a 30 FPS figure.
**I found no Epic budget for 120 FPS.** Fortnite did ship a 120 FPS mode on the
2018 iPad Pro [46], so Unreal's mobile renderer can reach it in a tuned game.

**Foliage.** The most useful evidence is Arm's: swaying and cut-out leaves were
the two main costs [21]. Unreal's newest answer turns far trees into tiny voxel
blocks and moves wind to bones [47], but that depends on Nanite.

**Dynamic resolution.** Unreal lowers resolution when recent GPU frames run
long, and drops sharply after several bad frames in a row. The defaults are 50%
to 100% with a 33.3 ms budget. Phones are not on its supported list [48].

**For us (suggestions for 120 FPS, to be measured)**

| Budget                    | Starting point                            |
|---------------------------|-------------------------------------------|
| GPU time                  | 6 ms, leaving room for heat and spikes    |
| CPU time, main thread     | 4 ms including 1 ms of streaming          |
| Draw calls                | under 300                                 |
| Triangles on screen       | under 500k                                |
| Pixels                    | 2x scale, not 3x: 44% of the pixels       |
| Leaves                    | solid geometry; cut-outs only up close    |
| Sway                      | near plants only                          |
| Full-screen passes        | one, joining tone mapping and upscaling   |

Offer three or four fixed resolution steps and change them slowly. Heat matters
more than peak speed, so measure after 15 minutes, not after one.

---

## The table: what we need

Need: **yes** as an idea, **small** for a reduced form, **no** to skip.

| Unreal feature    | Solves             | Need  | Smallest version       |
|-------------------|--------------------|-------|------------------------|
| World Partition   | World too big      | yes   | 3 x 3 ring of cells    |
| Velocity ordering | Fast travel        | yes   | Sort by time to arrive |
| Several grids     | Mixed object sizes | no    | Far tiers cover this   |
| Data layers       | Story changes      | no    | None                   |
| One File Per Actor| Team editing       | no    | One file per cell      |
| FastGeo           | Slow object setup  | yes   | Ready-to-upload blocks |
| HLOD              | Empty horizon      | yes   | 1 far mesh per cell    |
| HLOD warm-up      | Visible swap       | yes   | Swap when ready, fade  |
| Nanite            | Huge triangle load | small | 3-4 levels per chunk   |
| Nanite pages      | Memory gaps        | yes   | Equal-sized slots      |
| Virtual shadows   | Sharp far shadows  | no    | Baked, plus one map    |
| Texture streaming | Texture memory     | small | Blurred first, sharpen |
| Virtual textures  | Giant textures     | no    | Texture arrays         |
| Time slicing      | Loading stalls     | yes   | One 1 ms work queue    |
| Pipeline precache | Shader stutter     | yes   | Fixed list at start    |
| Garbage collector | Object cleanup     | no    | Reuse the cell slot    |
| Replication Graph | Server CPU         | small | Send by world cell     |
| Iris              | Repeated packing   | small | Pack a player once     |
| Dormancy          | Idle objects       | no    | Skip unmoved players   |
| Move prediction   | Input delay        | yes   | Shared Rust crate      |
| Mass              | Big crowds         | small | Instanced far riders   |
| Large coordinates | Shaking far out    | yes   | Cell number + offset   |
| Dynamic resolution| Slow GPU frames    | small | 3-4 fixed steps        |

## Five ideas most worth copying

1. **A cell is one block of finished data.** This is FastGeo's lesson. All the
   hard work happens in the build tool, so loading is only copying bytes.
2. **Something is always there to draw.** Far meshes and the coarsest detail
   never leave memory. Late loading then looks soft instead of broken.
3. **Fixed pools that lower quality when full.** Memory cannot grow, so an
   hour's ride uses the same amount as the first minute.
4. **One strict time limit for all streaming work,** with jobs cut small enough
   that the limit is real.
5. **Prepare every shader pipeline before play,** and never let a zone add one.

Close behind: prediction and replay using the same movement code on both sides.

## Five Unreal costs we avoid by building small

1. **Object overhead.** 900 plain meshes meant 1,800 engine objects and 132 ms
   of main-thread work to add one cell [10]. We never create those objects.
2. **Garbage collection stalls,** and the work of scheduling around them.
3. **Unlimited shader variety.** Fortnite spent about 2 GB of memory to keep
   its pipelines ready [10]. We need a few dozen.
4. **Size.** Unreal's basic web template is about 26 MB of compressed code
   before any real content [3]. A small Rust client should be a few MB
   (estimate).
5. **General-purpose networking.** Unreal must sync any property of any object.
   We send positions, poses and a few flags.

The price is that we write our own build tool, viewer and profiler. **The build
tool is the largest piece of real work here,** because it makes the far meshes,
detail levels, baked shadows and packed blocks.

## Suggested order of proof

1. An empty WebGPU page on the iPhone. Does it reach 120 Hz without changing
   Safari settings? This decides whether the 120 FPS goal is possible.
2. One cell, uploaded within the 1 ms limit, with no frame over 8.3 ms.
3. An hour at 100 m/s with every cell treated as different, and flat memory.
4. Real zones, far meshes and other players.

---

## Sources

Most of Epic's documentation pages carry no dates. Those marked "docs" were
read on 2026-12-22 and show the version current then, mostly 5.9. "Search
extract" means I saw only what the search tool returned, not the page itself.

1. [Unreal Engine 5.9 Released][s1], Epic forum, 2026-12-10
2. [5.9 release notes][s2], docs
3. [Packaging for WebAssembly][s3], docs
4. [5.9 Preview 1 known issues][s4], Epic forum, November 2026
5. [State of Unreal 2026][s5], Epic, June 2026 (search extract)
6. [World Partition][s6], docs
7. [UE 5.4.4 settings listing][s7], third-party copy of engine defaults
8. [Streaming source reference][s8], docs
9. [Streaming source velocity][s9], docs
10. [Level Streaming Hitching Guide][s10], Zhi Kang Shao, Epic, 2025-12-15,
    updated 2026-01-06
11. [Data Layers][s11], docs
12. [One File Per Actor][s12], docs
13. [Witcher 4 tech demo][s13], CD Projekt Red, June 2025 (search extract)
14. [Fast Geometry Streaming Guide][s14], Jean-Sebastien Guay, Epic,
    2026-06-10, with its [PDF for 5.8][s14b]
15. [City Sample][s15], docs
16. [World Partition HLOD][s16], docs
17. [Streaming and HLODs in Fortnite][s17], docs
18. [Nanite: A Deep Dive][s18], SIGGRAPH 2021 (PDF)
19. [Nanite pool scaling][s19], Epic forum (search extract)
20. [Nanite][s20], docs
21. [Mori to Nanite][s21], Powen Yang, Arm, 2026-06-16
22. [WebGPU mesh shader request][s22], comments to 2026-06-27
23. [nanite-webgpu][s23], hobby project, date not seen
24. [Virtual Shadow Maps][s24], docs
25. [Texture streaming overview][s25], docs
26. [Virtual texture pools][s26], docs
27. [Great Hitch Hunt summary][s27], Wccftech, 2025-07-29
28. [Incremental garbage collection][s28], docs
29. [Pipeline precaching][s29], docs
30. [WebKit memory bug 221530][s30] and related reports (search extracts)
31. [Safari and 120 Hz][s31], heise, 2026-02-12; [WebKit bug 173434][s31b];
    [Safari 27 release notes][s31c], Apple, 2026-09-14
32. [Replication Graph][s32], docs
33. [Fortnite engine changes][s33], Game Developer, 2017-10-04
34. [Fortnite 4.2 tick rate][s34], OC3D (search extract, date not seen)
35. [Network dormancy][s35], docs
36. [Iris][s36] and [introduction][s36b], docs
37. [Iris prioritization][s37], docs
38. [Networked character movement][s38], docs
39. [Mass Gameplay][s39], docs
40. [The Matrix Awakens][s40], Epic, December 2021 (search extract)
41. [Safari 26.4 release notes][s41], Apple, 2026-03-24
42. [Large World Coordinates][s42], docs
43. [Large coordinates in rendering][s43], docs
44. [Mobile performance guidelines][s44], docs, clearly old content
45. [Mobile best practices][s45], docs
46. [Fortnite 120 FPS on iPad Pro][s46], MacRumors, 2020-01-20 (search
    extract)
47. [Nanite Foliage][s47], docs
48. [Dynamic resolution][s48], docs

[s1]: https://forums.unrealengine.com/t/unreal-engine-5-9-released/2880274
[s2]: https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes
[s3]: https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project-for-webassembly
[s4]: https://forums.unrealengine.com/t/unreal-engine-5-9-megajam-preview/2852840/3
[s5]: https://www.unrealengine.com/en-US/news/state-of-unreal-2026-top-news-from-the-show
[s6]: https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine
[s7]: https://indxzero.github.io/ue544cvarwiki/
[s8]: https://dev.epicgames.com/documentation/unreal-engine/API/Runtime/Engine/FWorldPartitionStreamingSource
[s9]: https://dev.epicgames.com/documentation/unreal-engine/API/Runtime/Engine/FStreamingSourceVelocity
[s10]: https://dev.epicgames.com/community/learning/tutorials/qpll/unreal-engine-level-streaming-hitching-guide
[s11]: https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-data-layers-in-unreal-engine
[s12]: https://dev.epicgames.com/documentation/en-us/unreal-engine/one-file-per-actor-in-unreal-engine
[s13]: https://press.cdprojektred.com/news/1778/cd-projekt-red-and-epic-games-present-the-witcher-4-unreal-engine-5-tech-demo-at-the-state-of-unreal-2025
[s14]: https://dev.epicgames.com/community/learning/knowledge-base/zqzP/unreal-engine-fast-geometry-streaming-guide
[s14b]: https://epicgames.box.com/s/fqcg892eel4oauqwfxh140ak8o4zb48i
[s15]: https://dev.epicgames.com/documentation/en-us/unreal-engine/city-sample-project-unreal-engine-demonstration
[s16]: https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-hierarchical-level-of-detail-in-unreal-engine
[s17]: https://dev.epicgames.com/documentation/fortnite/streaming-and-hlods-in-unreal-editor-for-fortnite?lang=en-US
[s18]: https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf
[s19]: https://forums.unrealengine.com/t/scaling-nanite-streamingpoolsize-vram-usage-via-scalability-settings-or-at-runtime/2712963
[s20]: https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine
[s21]: https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/mori-to-nanite-billions-of-triangles-on-mobile
[s22]: https://github.com/gpuweb/gpuweb/issues/3015
[s23]: https://github.com/Scthe/nanite-webgpu
[s24]: https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine
[s25]: https://dev.epicgames.com/documentation/en-us/unreal-engine/texture-streaming-overview-for-unreal-engine
[s26]: https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-texture-memory-pools-in-unreal-engine
[s27]: https://wccftech.com/unreal-engine-declares-great-hitch-hunt-rid-games-stutters/
[s28]: https://dev.epicgames.com/documentation/en-us/unreal-engine/incremental-garbage-collection-in-unreal-engine
[s29]: https://dev.epicgames.com/documentation/en-us/unreal-engine/pso-precaching-for-unreal-engine?lang=en-US
[s30]: https://bugs.webkit.org/show_bug.cgi?id=221530
[s31]: https://heise.de/-11174983
[s31b]: https://bugs.webkit.org/show_bug.cgi?id=173434
[s31c]: https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes
[s32]: https://dev.epicgames.com/documentation/en-us/unreal-engine/replication-graph-in-unreal-engine
[s33]: https://www.gamedeveloper.com/programming/-i-fortnite-battle-royale-i-prompted-engine-wide-unreal-improvements
[s34]: https://overclock3d.net/news/software/fortnites-update-4-2-promises-increased-performance-and-higher-tick-rates/
[s35]: https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-network-dormancy-in-unreal-engine
[s36]: https://dev.epicgames.com/documentation/unreal-engine/iris-replication-system-in-unreal-engine?lang=en-US
[s36b]: https://dev.epicgames.com/documentation/en-us/unreal-engine/introduction-to-iris-in-unreal-engine
[s37]: https://dev.epicgames.com/documentation/unreal-engine/iris-prioritization-in-unreal-engine?lang=en-US
[s38]: https://dev.epicgames.com/documentation/en-us/unreal-engine/understanding-networked-movement-in-the-character-movement-component-for-unreal-engine
[s39]: https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-mass-gameplay-in-unreal-engine
[s40]: https://www.unrealengine.com/en-US/wakeup
[s41]: https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes
[s42]: https://dev.epicgames.com/documentation/en-us/unreal-engine/large-world-coordinates-in-unreal-engine-5
[s43]: https://dev.epicgames.com/documentation/en-us/unreal-engine/large-world-coordinates-rendering-in-unreal-engine-5
[s44]: https://dev.epicgames.com/documentation/en-us/unreal-engine/performance-guidelines-for-mobile-devices-in-unreal-engine
[s45]: https://dev.epicgames.com/documentation/en-us/unreal-engine/optimization-and-development-best-practices-for-mobile-projects-in-unreal-engine
[s46]: https://www.macrumors.com/2020/01/20/fortnite-ios-120fps-mode-for-ipad-pro/
[s47]: https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-foliage
[s48]: https://dev.epicgames.com/documentation/en-us/unreal-engine/dynamic-resolution-in-unreal-engine

## What I could not verify

**Things to test ourselves**

- **120 Hz in Safari on iOS 27.** Sources up to February 2026 say it is off by
  default. I found no source that states the iOS 27 default either way.
- **How much memory a browser tab gets on an iPhone 17 Pro.** No measured
  figure found.
- **All my suggested budgets.** They are starting points, not measurements.
- **BC textures on the iPhone 17 Pro in WebGPU.** This rests on Epic's notes
  for its web build.

**Things I could not open**

- **The Witcher 4 streaming talk.** Its page and video refused automated
  access. I used Epic's written guides, so the demo's cell sizes and loading
  ranges are missing.
- **The Great Hitch Hunt itself.** I used a press summary and Epic's guide.
- **Epic's main website** (unrealengine.com), which refused automated reading.
  Its posts on Nanite, virtual shadow maps and server work in Fortnite are the
  largest gap.
- **The 5.8 release notes.** The page returned no text.

**Things that are uncertain**

- **How complete my reading was.** Most web pages were read through a tool that
  answers questions about a page, so it may have missed details. It found
  nothing on World Partition or FastGeo speed in the long 5.9 notes. I read the
  Hitching Guide, the FastGeo PDF and the Nanite slides as text, in parts.
- **Settings marked UE 5.4** come from a third-party listing of that version's
  source. Some may have changed by 5.9.
- **Fortnite's current tick rate.** 20 Hz is confirmed as Epic's 2017 goal. 30
  Hz comes from press only.
- **Iris in Fortnite.** Secondary sources say Fortnite uses it. I found no
  published savings. A forum post calls it beta in 5.7, while Epic's 5.9 page
  says experimental.
- **FastGeo's status in 5.9.** Confirmed experimental in 5.8 only.
- **City Sample's cell size, HLOD sizes and Nanite pool.** Not published on the
  pages I could read.
- **Whether velocity ordering is on by default** in World Partition.
- **How Unreal defragments memory on phones.** I found no current Epic page.
