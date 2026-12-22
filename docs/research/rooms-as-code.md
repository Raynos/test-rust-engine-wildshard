# Can each clean room be built by a plain script?

> Written by: Claude (Opus 5.6), 2026-12-22. Research only. No room was changed.

How sure each claim is:

- **measured**: I ran it for this report.
- **recorded**: another report in this folder measured it.
- **read**: I read it in the code.
- **inferred**: my reasoning. Nothing has tested it.

Two decisions are settled and assumed here: Nine Dragon V1 (nine stacked levels)
is in the first demo, and every zone is fixed at its best time of day.

## 1. Short answer

**Yes. All eight clean rooms build their world in plain Node, with no browser and
no GPU (measured).** Runs took 4 to 33 seconds, plus one of 73 seconds, on a Mac
busy with other work. They used 0.6 to 2.1 GB of memory. Shapes, placements,
texture pixels and collision come out as data. Two Node runs of the same room
gave identical shapes and placements.

**Nine Dragon V1 was not tested by me.** Its own tests contain a helper that
builds all nine levels without a browser, so it should work (read, not run).

**Shapes are close to solved. Colour is the real work.**

- **No room keeps its ground heights only in a shader** (read). They come from
  TypeScript or a file.
- **Seven of the eight work out ground colour in a shader** (read). Driftwood
  does most of it in TypeScript.
- **Some shape does exist only in shaders** (read): grass that follows the camera
  in Nalati and Mossgate, Driftwood's sea waves, and wind sway.

**The other work is untangling.** Some rooms load people, quests or the screen
interface along with their world. Cratefall loads 38,469 such lines and
Driftwood 951 (measured).

**Recommended order:** pilot with Sky Reach, because a browser export already
exists to check it against. Brasscap is the easiest room and Cratefall the
hardest. Test Nine Dragon V1 early, because it is in the demo and untested.

**Use Node, not Bun.** They built slightly different worlds (section 4.3).

## 2. Status of every room

All measured in Node 24.18.1. "Full" means the whole world build finished and its
data was written to disk. Each room ran twice.

| Room         | Ran in Node? | How far      | Seconds     | Peak MB |
|--------------|--------------|--------------|-------------|--------:|
| pine-hollow  | yes          | full, 1 gap  | 32.2 / 72.7 |   2,088 |
| cratefall    | yes          | full, 1 gap  | 26.1 / 17.6 |   1,666 |
| signal-dunes | yes          | full, 1 gap  | 14.7 / 13.2 |     979 |
| brasscap     | yes          | full         | 4.9 / 4.8   |   1,035 |
| sky-reach    | yes          | full         | 10.1 / 11.5 |   1,535 |
| driftwood    | yes          | full         | 6.0 / 7.1   |   1,220 |
| nalati       | yes          | full, 1 gap  | 4.1 / 4.9   |     580 |
| mossgate     | yes          | full         | 12.3 / 14.2 |   1,451 |
| nine V1      | not tested   | –            | –           |       – |
| nine V2      | Bun only     | layout only  | about 13    |       – |

The gaps:

- **Pine Hollow:** the flat cards for far trees are drawn by the GPU, so that
  picture is missing.
- **Cratefall:** seven textures came out with no pixels.
- **Signal Dunes:** the drawn ground follows the camera, so there is no fixed
  ground mesh. The height grid is there.
- **Nalati:** bushes are placed in lists, but my script did not emit them.

**No room was stopped for good.** What stopped each at first, and the fix, is in
section 3.4. What still blocks a finished zone is in section 5.

### Counts

Measured in Node. "Unique" counts each shape once. "Placed" counts every copy.
"Copies" are instances the scene draws as built.

| Room         | Meshes | Unique tris | Placed tris |  Copies | Colliders |
|--------------|-------:|------------:|------------:|--------:|----------:|
| pine-hollow  |    867 |       1.81M |     2.06M a |     324 |    24,351 |
| cratefall    |  1,316 |       4.85M |       5.46M |   1,993 |     6,860 |
| signal-dunes |    270 |       2.51M |       2.51M |       0 |       670 |
| brasscap     |  4,267 |       4.99M |    12.41M b | 428,035 |   5,189 c |
| sky-reach    |  2,197 |       7.38M |      18.93M | 522,340 |     2,736 |
| driftwood    |    814 |       2.05M |     3.50M a |  11,828 |     6,277 |
| nalati       |    560 |       1.08M |     3.95M a |  12,336 |     3,423 |
| mossgate     |  1,777 |       2.90M |       9.94M | 103,074 |   2,749 c |

- **a:** some plants are missing from the scene, because the game fills them in as
  the camera moves. Their full lists exist. With them, Pine Hollow has 135,875
  copies: 10,761 trees (44.8M triangles near) and 125,114 cover plants (10.5M).
  Driftwood's list has 48,847 plants (4.3M).
- **b:** includes hidden far copies. The visible part is 4.60M.
- **c:** incomplete. Brasscap's rock, and Mossgate's ground, 390 trunks and caves,
  are kept separately.

Copies come from the Bun runs, which had the same mesh counts.

### Against the browser

The browser figures are recorded in [rooms-export.md](rooms-export.md). They
leave out people, effects, backdrops and distance copies. My scripts kept
whatever the builder made, so exact matches aren't expected.

| Room         | Unique, browser | Unique, script | Copies, browser |
|--------------|----------------:|---------------:|----------------:|
| pine-hollow  |           1.81M |          1.81M |         135,875 |
| cratefall    |           3.20M |          4.85M |           1,773 |
| signal-dunes |           2.24M |          2.51M |             168 |
| brasscap     |           1.78M |          4.99M |         120,981 |
| sky-reach    |           7.01M |          7.38M |         522,340 |
| driftwood    |           1.33M |          2.05M |          47,093 |
| nalati       |           1.01M |          1.08M |           6,762 |
| mossgate     |           2.94M |          2.90M |          13,944 |

- **Exact matches:** Pine Hollow's 135,875 copies and Sky Reach's 522,340 grass
  tufts.
- **Not traced:** the extra triangles in Cratefall, Brasscap and Driftwood.
  Distance copies probably explain most of it. Brasscap starts with 963 hidden
  meshes, and Driftwood gained land during this work (inferred).

## 3. The experiments

### 3.1 What I ran

Each script imports the room's own modules from its folder, builds the world in
the room's order, counts it, and writes the data out. The shared parts are 367
lines: stand-ins for browser objects, Node hooks, and the writer. Each room adds
19 to 59 lines.

Run from `/private/tmp/claude-501/s/418837297372/scratchpad/rooms-as-code`:

```sh
EMIT=1 node --import ./node-hooks.mjs sky-reach.ts   # any room, in Node
python3 node-all.py                 # every room, twice, in Node
EMIT=1 bun run.ts sky-reach nalati  # the same scripts in Bun
bun draw.ts nalati 35 40 620        # draw from the written files
```

The output is raw data, 81 to 407 MB a room (measured in Bun). It is not a
`.wshard`, because that packer doesn't exist yet.

### 3.2 What came out

| Kind       | Result (measured)                                         |
|------------|-----------------------------------------------------------|
| Shapes     | all rooms                                                 |
| Copies     | all rooms; four need their full lists read (section 4.1)  |
| Materials  | settings and shader text, but not a finished look         |
| Textures   | real pixels, with the gaps above                          |
| Collision  | boxes, cylinders, hulls, meshes and height grids          |
| Lights     | few are three.js lights; lamps sit in each room's lists   |
| Movers     | starting places only, not how they move                   |

### 3.3 Pictures from the data alone

I drew all eight rooms with a small CPU program that reads only the written
files. Each is a recognisable place. The sheet is
`/private/tmp/claude-501/s/418837297372/scratchpad/rooms-as-code/sheet.png`.

It also shows what is missing. Sky Reach's islands are magenta, because their
vertex colours are instructions for the shader. The ground in Nalati, Mossgate,
Cratefall and Pine Hollow is plain grey. Signal Dunes has no ground. Driftwood's
land already has its colours.

### 3.4 Errors on the way

| Room      | Error or symptom                      | Fix in my script    |
|-----------|---------------------------------------|---------------------|
| most      | `ERR_MODULE_NOT_FOUND`, no extension  | Node resolve hook   |
| nalati    | `screen is not defined`               | stand-in value      |
| driftwood | `Invalid URL "./models/kit/camp.glb"` | read from `public/` |
| driftwood | `createImageBitmap is not defined`    | real image decoder  |
| pine      | hung: cave workers never answered     | use its main thread |
| pine      | `undefined ... 'sun.shadow'`          | stand-in renderer   |
| cratefall | `atob` failed on a `?url` import      | import hook         |
| cratefall | `ERR_IMPORT_ATTRIBUTE_MISSING`, JSON  | import hook         |
| cratefall | `ui.insertBefore` on null             | stand-in interface  |

The worker hang happened in Bun. The workers were not tested in Node.

## 4. What applies to every room

### 4.1 Blockers

| Blocker              | Size    | What to do                             |
|----------------------|---------|----------------------------------------|
| Canvas textures      | low     | `@napi-rs/canvas` drew them            |
| Loading files        | low     | read from the room's `public/`         |
| Rapier physics       | none    | runs in Node, and supplies collision   |
| Unseeded random      | low     | replace `Math.random` with a seeded one |
| Vite-only imports    | low     | hooks now, plain imports later         |
| Time of day          | low     | settled: one fixed hour per zone       |
| Counts per camera    | medium  | read the full list, not the draw count |
| Global objects       | medium  | one room per process                   |
| Game code pulled in  | high *  | cut it out module by module            |
| Colour in shaders    | high    | section 4.2                            |

\* High in Cratefall, Sky Reach, Signal Dunes and Pine Hollow.

**Counts per camera is the trap.** Driftwood's deep plants, Nalati's bushes and
Pine Hollow's trees and cover start empty and are filled as the camera moves. A
simple walk of the scene silently loses them.

**The random seed hardly matters.** Seeds 1 and 2 gave the same hash in every
room (measured in Bun).

### 4.2 Colour that lives only in a shader

1. **Ship it.** Port the shader to Engine 2's shader system. This keeps the
   close-up look. See [codex-custom-shaders.md](codex-custom-shaders.md).
2. **Port it to TypeScript.** Best for rules such as where grass grows.
3. **Bake it on a native GPU** with `wgpu` or Dawn. Best for the distant look.
   The WebGL shaders must be ported first, so this reuses step 1 (inferred).

"Programs" are the different shaders on the written objects (measured). "Shader
lines" cover the whole room, including effects and people (measured), so the
world's share is smaller.

| Room         | Programs | Shader lines | Kind    | Best way (inferred)     |
|--------------|---------:|-------------:|---------|-------------------------|
| pine-hollow  |       29 |        1,323 | patched | ship ground, bake trees |
| cratefall    |       34 |        2,476 | mixed   | ship ground, bake far   |
| signal-dunes |       15 |        4,693 | GLSL    | ship sand, bake far     |
| brasscap     |        2 |           24 | nodes   | ship the node graph     |
| sky-reach    |       16 |        3,332 | GLSL    | ship; the sun is fixed  |
| driftwood    |       16 |        2,327 | patched | keep vertex colours     |
| nalati       |       13 |        5,267 | GLSL    | ship ground, port grass |
| mossgate     |       16 |        3,230 | GLSL    | ship ground, port grass |

"Patched" means a standard three.js material with extra code inserted. "Nodes"
means three.js's own shader graph, which is closest to what the SDK report
proposes.

A fixed hour helps: the day cycle and weather parts of these shaders can be
dropped, and sunlight can be baked (inferred).

### 4.3 Node and Bun differ

The same scripts gave a different hash in Bun and Node for all eight rooms. The
counts were still equal in seven. In Mossgate, Node made 656 fewer triangles
(measured). Maths functions that differ in the last digit are the likely cause
(inferred). [authoring-pipeline.md](authoring-pipeline.md) measured that
difference. So use Node, pin its version, and install fixed maths functions.

## 5. Room by room

"World lines" and "other lines" are the code that loaded in the build
(measured). Other lines are game, people, interface and sound code to cut or
stub. The ranking and work sizes are my judgement (inferred). I give no days,
because nothing here measures them.

| Rank | Room         | World lines | Other lines | Work       |
|-----:|--------------|------------:|------------:|------------|
|    1 | brasscap     |      37,427 |       1,495 | small      |
|    2 | driftwood    |      11,113 |         951 | medium     |
|    3 | nalati       |      13,188 |       4,194 | medium     |
|    4 | sky-reach    |      44,744 |      18,261 | medium     |
|    5 | mossgate     |      23,161 |       1,257 | medium     |
|    6 | pine-hollow  |      12,630 |      13,144 | large      |
|    7 | signal-dunes |      23,882 |      17,373 | large      |
|    8 | cratefall    |      45,038 |      38,469 | large      |
|    – | nine V1      |       4,378 |  not tested | not ranked |

Nine V1's figure is its whole `src/world` folder. The notes below are read from
the code unless marked. Paths are inside each room's folder, and the numbers
after them are line counts.

### Brasscap

- **Start at:** `buildWorld` in `src/world/world.ts`. The room already has a
  headless version, `src/world/headless.node.ts`.
- **World code:** `src/world` 7,546, `places/` 24,066, `props/` 5,312.
- **Rock** is carved offline by its own `tools/bake/bake.ts`, 12 MB. Keep it.
- **Colour:** node materials, `src/base/mat.ts` (650).
- **Light and movers:** permanent sunset, 426 lamps, 3 movers (measured).
- **Left to do:** pick near or far copies, port the main material, and emit the
  rock's collision.

### Driftwood

- **Start at:** the build order in `Game.create`, `src/game/game.ts`.
  `tests/world-solids.ts` already builds it without a browser.
- **World code:** `src/world` 2,239, `src/render` 12,971, models 7,150.
- **Colour:** worked out in TypeScript, then varied by a shader
  (`terrainMesh.ts`, 619, of which 83 are shader).
- **Left to do:** lift the build order out of the game, read the plant lists, let
  the engine draw the sea, and fix the hour and tide.
- **Risk:** the room was changing while I worked. Pin a commit.

### Nalati

- **Start at:** `World.create`, `src/world/world.ts`.
- **World code:** `src/world` 11,292, `src/gfx` 2,640.
- **Colour:** all in shaders: `ground-paint.ts` (348 shader lines) and
  `terrain.ts` (155).
- **Grass:** three rings round the camera. The shader picks each blade's place,
  size and colour from maps built in TypeScript.
- **Left to do:** port the grass rule, and read trees from `flora.placed` and
  bushes from their chunk lists.

### Sky Reach

- **Start at:** `src/game/buildWorld.ts`. It needs no renderer, and the room's
  own tests use it.
- **World code:** `src/world` 11,737 plus about 35,000 in area folders;
  `src/render` 4,454.
- **Colour:** `src/render/materials.ts` (806, of which 704 are shader).
- **Movers:** 15 bodies, 79 moving colliders (measured).
- **Left to do:** remove people, quest hooks and the event bus, and write each
  mover's path as data. Keep the physics, which places things on the ground.

### Mossgate

- **Start at:** `World` in `src/game/world.ts`.
- **World code:** `src/world` 16,185 with tests, `src/render` 4,961, `src/art`
  7,497. It loads no files and paints no canvas textures.
- **Colour:** `terrainMesh.ts` (1,236, of which 712 are shader).
- **Left to do:** choose the hour and which fires are lit, port the grass rule,
  and join its separate collision lists.

### Pine Hollow

- **Start at:** `new World(gfx, physics).build()`, `src/world/world.ts`.
- **World code:** `src/world` 16,147. Its own build already bakes caves in Node,
  with `scripts/prebake-caves.mjs`.
- **Colour:** 66 patched materials (measured), plus photo textures.
- **Left to do:** read trees from `forest.all` and cover from `scatter.kinds`,
  make far trees in the Rust tool or on a native GPU, and cut sound and game code.

### Signal Dunes

- **Start at:** `src/stage.ts`, with `test/world.ts` as a guide.
- **World code:** `src/world` 3,749, `dressing/` 13,436, `src/render` 17,767,
  `src/dungeon` 1,622.
- **Heights:** a 1,025 x 1,025 grid from `src/world/height.ts`.
- **Colour:** only in the ground shader, `terrainMesh.ts` (808, of which 485 are
  shader).
- **Left to do:** make a fixed ground mesh from the grid, untangle the global
  object `G`, and let the engine make the large shadow map the GPU draws today.

### Cratefall

- **Start at:** `buildWorld(game)` in `src/content.ts`. `tests/built-world.ts`
  shows a build without a browser.
- **World code:** `src/world` 19,818, `west/` 8,321, `dressing/` 5,932, `vista/`
  2,559, `src/gfx` 6,303.
- **Colour:** texture arrays and a ground shader (`terrain.ts`, 533, of which 268
  are shader).
- **Movers:** 32, with 71 moving colliders (measured).
- **Left to do:** replace the whole-game object that world modules expect, find
  the seven empty textures, and fix the hour and weather.
- **One problem goes away:** the room deletes shapes after sending them to the
  GPU, which hurt the browser export. In Node that never happens.

### Nine Dragon V1: in the demo, not tested

V1 is not in the current folder tree. It lives at commit `dbb98f40` of
`nine-dragon-clean-room`, and must be checked out separately. I only read it:

- **Size:** 26,338 lines in `src`, of which `src/world` is 4,378 and `src/render`
  1,015.
- **Start at:** `buildLevel(level, atlas, pause)` in `src/world/level.ts`, once
  per level, plus `buildShafts` in `src/world/shaft.ts`.
- **Good signs:** only `src/render/pipeline.ts` names a renderer. No file uses
  Vite-only imports or workers. `tests/headless-world.ts` builds the shafts and
  all nine levels with no browser. Its comment says the shapes and collision are
  exactly the browser's. I did not run it.
- **Canvas:** in the world code, only the sign pictures (`src/world/signs.ts`).
  That test uses a do-nothing canvas. A zone build needs a real one.
- **Recorded in [zone-samples.md](zone-samples.md):** 22.48M triangles, 1,574
  meshes, 6,000 copies, and 1,644 MB of shape data for all nine floors. Every
  material is a custom shader, and each level has its own sky, fog and light.
- **Likely result:** the shapes will build in Node. Size, and nine looks in one
  zone, will be harder than running the code (inferred). Build and write one
  level at a time.

### Nine Dragon V2: the current game, partly tested

Measured in Bun only, not Node:

- The older grey city builds: 258 blocks, 434,554 triangles and 31,956 collision
  boxes in about 13 seconds.
- The current game's floor plan builds in 0.14 seconds: six districts, 297 roads.
- The art modules load, but the dressed city was not tested.

## 6. Recipe: clean room to zone folder to `.wshard`

Proposed. My scripts did rough versions of steps 3, 6 and 9.

1. **Pin the room's commit** and record it in the zone.
2. **Copy the world modules** and data files into the zone folder. Don't import
   from the room, or the zone will change under you.
3. **Write `zone.ts`,** which builds in the room's own order. Start with
   stand-ins for the player and interface so that it runs early.
4. **Remove the stand-ins one by one.** If the hash changes after a cut, the cut
   altered the world.
5. **Read the full plant lists, not the camera's.** Stop the build if anything
   drawn in copies has none.
6. **Take collision from the physics world,** keeping boxes, cylinders and hulls.
7. **Write movers as data:** path, speed and pauses.
8. **Port the shaders,** ground first, at the zone's fixed hour. Port grass rules
   to TypeScript, or make grass an engine feature.
9. **Build in Node** with fixed maths and a seeded random. An unknown material or
   an empty texture should stop the build.
10. **Hand a scene pack to the Rust tool,** which makes detail levels, bakes the
    distant look and writes `.wshard`.
11. **Compare pictures** from fixed cameras in the room and in Engine 2.

[authoring-pipeline.md](authoring-pipeline.md) describes the scene pack and SDK.
These rooms need three things from it: ground with its own shader, cylinders as
collision, and grass by rule. A browser is useful only in step 11.

## 7. Not tested, or not certain

- **Nine Dragon V1:** nothing was run. **V2:** its dressed city, and any Node run.
- **The finished look.** No room shader was run anywhere.
- **A native GPU bake.** Neither `wgpu` nor Dawn was tried.
- **A real `.wshard`.** The packer doesn't exist.
- **How movers move.**
- **Whether collision is complete.** Nobody has walked a character over it.
- **Where the extra triangles come from** in Cratefall, Driftwood and Brasscap.
- **Missing textures:** seven in Cratefall, the tree cards in Pine Hollow, and a
  few in other rooms that are blank or filled during play.
- **Clean timings.** I had one busy ARM Mac, and no x86 machine.
