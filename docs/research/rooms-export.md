# Exporting the eight rooms to plain data

Measured on 22 December 2026 from the pinned trailer builds, in headless
Chromium on a Mac at 1280 x 720. One room, Sky Reach, was exported and redrawn
with no room code. For the other seven, the export plan comes from counts and
from reading source. It has not been run.

## The short answer

- **All eight can be exported.** All eight loaded without a page error.
- **Shapes are the easy half.** They can be read out of the live scene.
- **Colour is the hard half.** In most rooms the final ground colour exists
  only inside a shader. The proof solves this by making the room's own shader
  paint each triangle, then saving the result.
- **Pilot: Sky Reach.** Fixed sun, nothing streamed, and its export works.
- **Worst case for frame rate: Pine Hollow.** Its 10,761 trees alone come to
  44.8 million triangles at near detail.
- **A few thousand triangles is too coarse at 1 km** for Sky Reach. About
  100,000 looks right there. All eight rooms at that size would be about
  0.8 million triangles and 15 MB.
- **Full detail for all eight does not fit comfortably as plain buffers:**
  roughly 770 MB raw. It needs packing, sharing or streaming (see Memory).

## What is in each room

### The static world only

People, enemies, animals, the player, effects, markers and sky are left out.
Things that carry the player are kept. Second copies made for distance or
shadows are left out. "Placed" counts every instance at near detail.

| Room         | Meshes | Unique shapes | Unique tris | Placed tris |
|--------------|-------:|--------------:|------------:|------------:|
| pine-hollow  |    771 |           771 |       1.81M |       57.1M |
| cratefall    |  1,147 |           903 |       3.20M |       3.80M |
| signal-dunes |    178 |           172 |       2.24M |       2.25M |
| brasscap     |  2,648 |           613 |       1.78M |       4.00M |
| sky-reach    |    901 |    about 750  |       7.01M |       7.01M |
| driftwood    |    800 |           317 |       1.33M |       5.12M |
| nalati       |    373 |           120 |       1.01M |       3.56M |
| mossgate     |  1,404 |           869 |       2.94M |       7.27M |

Grass is extra in three rooms:

| Room      | Grass                                       | Tris if drawn |
|-----------|---------------------------------------------|--------------:|
| sky-reach | 522,340 tufts, a real list                  |         11.0M |
| mossgate  | one patch of 52,950 that follows the camera |         0.66M |
| nalati    | rings that follow the camera                |         0.60M |

Cratefall also grows grass around the camera from a formula, with no list.
Pine Hollow's 57.1M is 1.7M fixed, 44.8M trees and 10.5M ground cover. Its
trees are 5.3M at its middle detail and 43,000 as flat cards.

### Instancing, world only

| Room         | Kinds | Instances | Mostly                          |
|--------------|------:|----------:|---------------------------------|
| pine-hollow  |    35 |   135,875 | 6 trees, 29 ground cover        |
| cratefall    |    15 |     1,773 | most plants are baked in chunks |
| signal-dunes |     3 |       168 | almost none                     |
| brasscap     |    69 |   120,981 | scrub, rocks, planks            |
| sky-reach    |     2 |       few | grass only (table above)        |
| driftwood    |   110 |    47,093 | plants, coral, glow plants      |
| nalati       |    48 |     6,762 | trees, bushes, cliffs           |
| mossgate     |    45 |    13,944 | trees, flowers, scrub           |

### Everything loaded, people and effects included

"After tour" is after visiting five or six far-apart places.

| Room         | Meshes at start | After tour | Skinned | Lights |
|--------------|----------------:|-----------:|--------:|-------:|
| pine-hollow  |           1,380 |      1,723 |      49 |      8 |
| cratefall    |           1,432 |      1,453 |      56 |      2 |
| signal-dunes |             620 |        694 |     102 |      5 |
| brasscap     |           4,462 |      4,499 |      35 |     51 |
| sky-reach    |           2,332 |      2,332 |      31 |      0 |
| driftwood    |           1,078 |      1,109 |      90 |      1 |
| nalati       |             961 |        980 |      69 |      0 |
| mossgate     |           2,466 |      2,476 |      52 |      0 |

A zero means the room does its own lighting in its shaders. Brasscap has 49
point lights, of which it shades 12 on a phone and 48 on desktop.

### What is drawn in one frame today

Phone settings. "Air" looks down over the whole zone from its corner. Shadow
passes are left out for the first three rooms and Driftwood. In the other four
some shadow drawing is mixed in.

| Room         | Start: calls | Start: tris | Air: calls | Air: tris |
|--------------|-------------:|------------:|-----------:|----------:|
| pine-hollow  |          188 |       0.95M |        210 |     0.94M |
| cratefall    |          174 |       0.93M |        360 |     0.92M |
| signal-dunes |          118 |       0.42M |        227 |     0.44M |
| brasscap     |          440 |       1.73M |        379 |     2.39M |
| sky-reach    |          760 |       3.43M |        903 |     2.30M |
| driftwood    |          229 |       0.59M |        178 |     0.68M |
| nalati       |          483 |       2.41M |        556 |     1.99M |
| mossgate     |          502 |       2.72M |        777 |     2.53M |

### Textures and graphics memory today

"Source" is the pictures the room loads or paints. "On GPU" also holds the
render targets, which the new engine would replace with its own.

| Room         | Source count | Source MB | On GPU MB | Buffers MB |
|--------------|-------------:|----------:|----------:|-----------:|
| pine-hollow  |           75 |       267 |       353 |         96 |
| cratefall    |           39 |        58 |       223 |        195 |
| signal-dunes |           27 |        55 |       123 |        149 |
| brasscap     |            2 |         4 |       290 |         96 |
| sky-reach    |           10 |        23 |        66 |        272 |
| driftwood    |            8 |        10 |        47 |        148 |
| nalati       |          126 |       288 |       236 |         80 |
| mossgate     |           26 |        22 |        47 |        119 |

### Materials

Whole game first, then the static world alone. "Patched" means a standard
three.js material rewritten through onBeforeCompile.

| Room         | All | Shader | Patched | World | Shader | Patched |
|--------------|----:|-------:|--------:|------:|-------:|--------:|
| pine-hollow  | 172 |     17 |     116 |    55 |      1 |      47 |
| cratefall    | 247 |     27 |      99 |   134 |     11 |      21 |
| signal-dunes | 321 |     89 |     216 |    62 |     33 |      18 |
| brasscap     | 108 |     43 |       0 |    15 |      3 |       0 |
| sky-reach    | 208 |    208 |       0 |    78 |     78 |       0 |
| driftwood    | 133 |     57 |      61 |    24 |      7 |      17 |
| nalati       | 201 |    197 |       0 |    28 |     28 |       0 |
| mossgate     | 131 |    131 |       0 |    47 |     47 |       0 |

By class, whole game:

- pine-hollow: 119 Standard, 34 Basic, 17 Shader, 1 Lambert, 1 Points
- cratefall: 129 Standard, 86 Basic, 27 Shader, 4 Lambert, 1 Points
- signal-dunes: 175 Standard, 89 Shader, 41 Lambert, 16 Basic
- brasscap: 64 node materials (61 Standard), 43 Shader, 1 Basic
- sky-reach: 208 Shader
- driftwood: 60 Lambert, 57 Shader, 16 Basic
- nalati: 197 Shader, 3 Basic, 1 Points
- mossgate: 131 Shader

### What one snapshot would miss

| Room         | Made or filled in only near the player                 |
|--------------|--------------------------------------------------------|
| pine-hollow  | trees and ground cover are refilled as you move; the   |
|              | mines and great tree are hidden until entered          |
| cratefall    | grass; interiors hidden; its shapes are deleted from   |
|              | main memory once they reach the GPU                    |
| signal-dunes | people and beasts; the ground mesh follows the camera  |
| brasscap     | nothing made late, but draw ranges change every frame  |
| sky-reach    | nothing; 93 world parts start hidden                   |
| driftwood    | sea mesh follows the camera; layers hidden by height   |
| nalati       | grass; near trees and cliffs arrive after the title    |
| mossgate     | grass; underground groups are shown and hidden         |

The full lists do exist in memory, in every room but for the grass above and
the two camera-following meshes. The exporter must read those lists, not what
happens to be on screen.

## Vertical layers

Heights are in each room's own metres. Share is of the static world's placed
triangles. Pine Hollow's leaves out its trees and ground cover. Sky Reach's
is from its live detail level, not full detail.

| Room and layer             | Height       | Share | Entered by       |
|----------------------------|--------------|------:|------------------|
| pine: forest floor         | -5 to 90     |   30% | open             |
| pine: inside great tree    | 0 to 200     |   19% | doors, lift      |
| pine: canopy towns         | 128 to 210   |   20% | lift             |
| pine: mines                | -222 to -34  |   31% | teleport doors   |
| crate: surface             | -3 to 45     |   89% | open             |
| crate: Vault               | -70 to -54   |    4% | lift, teleport   |
| crate: Titan arena         | -180 to -121 |    5% | lift, teleport   |
| crate: Locks               | -65 to -42   |    1% | teleport         |
| crate: High Workings       | 141 to 182   |    1% | teleport         |
| dunes: surface, mesas      | 0 to 168     |   91% | open             |
| dunes: Undercroft          | -92 to -24   |    9% | teleport         |
| brass: floor, mines        | 0 to 60      |   23% | walk in, cages   |
| brass: canyon walls        | 60 to 180    |   17% | lifts, ladders   |
| brass: Hanging Houses      | 180 to 243   |   10% | lifts, ladders   |
| brass: mesa and spires     | 243 to 492   |   49% | open             |
| brass: rock interior       | 6 to 330     |    1% | walk in          |
| sky: Underglow             | 40 to 200    |   33% | fly, fall        |
| sky: road level            | 200 to 300   |   39% | open             |
| sky: heights               | 300 to 455   |   28% | updrafts         |
| sky: Storm Crown           | 455 to 495   |    1% | updrafts         |
| drift: islands, volcano    | -54 to 243   |   34% | open             |
| drift: island undersides   | -117 to 0    |   12% | dive             |
| drift: Dry Deep            | -246 to -80  |   54% | dive, vents      |
| nalati: surface, crags     | -8 to 119    |   99% | open             |
| nalati: Barrow             | -26 to 10    |    1% | teleport door    |
| moss: surface              | up to 471    |   74% | open             |
| moss: hollow and giant     | 193 to 261   |    3% | walk in          |
| moss: underground halls    | 58 to 296    |   23% | walk in          |

All of these are built at the start, not loaded on approach. Most are simply
switched off until the player is inside. Two points matter for a free camera:

- **Teleport layers were never meant to be seen from outside.** Pine Hollow's
  mines and Cratefall's interiors hang in empty space under or over the zone.
  Keep them as separate parts with their own on/off flag.
- **Light changes by layer.** Pine Hollow's mines, Cratefall's interiors, the
  Undercroft, Barrow, Dry Deep and Mossgate's halls each have their own light.
  Bake each layer with its own. Brasscap uses one light plus stored sky
  visibility. Sky Reach uses the same light everywhere.

## How each room is made

**pine-hollow.** Ground is a height grid, coloured in the shader from a blend
map, four textures and noise. Trees and ground cover are instanced, with flat
cards past about 84 m. River and falls are a patched material. Buildings are
made in code and merged. Caves are pre-made files. Sun is fixed: five moods,
no day cycle. Collision is a Rapier physics world.

**cratefall.** Height grid of 25 slabs with a 1024 x 1024 colour picture. Plants
and buildings are merged into 31 m cells. The lake is a separate scene with
screen-space reflections. 24-minute day and weather. Some light is already
baked. Interiors each have their own look. Movers: over 32, plus conveyors, a
zipline and lifts.

**signal-dunes.** Height grid of 1025 x 1025 drawn by rings that follow the
camera, so ground shape and colour both live in shaders. Rocks and buildings
are merged per area. Two reflecting pools. 36-minute day and storms.

**brasscap.** The rock is carved offline and already sits in plain files, with
sky visibility stored. Colour is in WebGPU node materials. Props are instanced
per cell. A flat river. Permanent sunset. Rapier rock exists in full but is
switched on only within 230 m of the player.

**sky-reach.** Closed island meshes with paint, light and fog in the shaders.
Clouds are drawn per pixel. Two lakes. Fixed sun, with a short lantern event.
Movers: 15 rope bridges, about 25 wind rivers and 13 moving decks.

**driftwood.** Three stacked height grids. Colours are mostly stored on the
vertices, then multiplied by noise and tiles. The sea is a moving grid with
tide. 15-minute day, 7-minute tide. Light depends on camera height.

**nalati.** One height grid in one mesh, coloured wholly in the shader. Water
reflects the height map and finds its shore per pixel. 22-minute day and
storms. The backdrop mountains run 9 km out.

**mossgate.** Two height grids with holes between them, and a ground shader of
about 700 lines. Planar-reflection water. 26-minute day. Lighting the story's
fires changes the land from grey to green. Cave light is already baked.

**Collision, all eight.** Every room builds a Rapier physics world when it
loads: triangle meshes for ground and buildings, plus boxes, cylinders and
hulls for props. Rapier is a Rust library, so the new engine could use the same
shapes. They can be read from the live world in one way for all rooms. None
were exported here.

| Room         | Built in (under each room's src/) |
|--------------|-----------------------------------|
| cratefall    | core/physics.ts                   |
| sky-reach    | core/physics.ts                   |
| driftwood    | game/physics.ts                   |
| mossgate     | game/physics.ts                   |
| pine-hollow  | live at `__ph.world.physics`      |
| signal-dunes | live at `G.physics`               |
| brasscap     | live at `physics.terrainChunks`   |
| nalati       | live at `physics.world`           |

## From the air, and beside its neighbours

*(All eight rooms from 1,500 m: the picture showed an original and isn't in this repo any more.)*

*Existing trailer stills, cut at the zone edge with haze thinned. Reading
order: pine-hollow, cratefall, signal-dunes, brasscap, sky-reach, driftwood,
nalati, mossgate.*

- **All eight read clearly as shapes from the air.**
- **Haze must be replaced.** Each room's haze is tuned for 1 to 100 m. Pine
  Hollow from its own corner is plain grey. The trailer cut haze to about a
  tenth, and Pine Hollow's to 0.03. Export with no haze; let the engine add
  one shared haze.
- **Backdrops must be cut** at 250 m, because neighbours take their place:

| Room       | Backdrop dropped                     | Tris  |
|------------|--------------------------------------|------:|
| mossgate   | far country and woods                | 1.09M |
| brasscap   | desert and props past the edge       | 0.62M |
| nalati     | 9 km mountains and outer trees       | 0.61M |
| cratefall  | far range and foothills              | 0.19M |

- **Borders do not match.** Heights and colours differ at the edges, and
  Nalati's own ground changes colour at its border. The seams need design
  work, which an exporter cannot do.
- **Undersides and cut sides show.** Only Sky Reach is closed all round. The
  height-grid rooms are open sheets and need skirts.

## The proof: Sky Reach

### Method

1. Load the room and turn on the 93 hidden world parts.
2. Widen the sun's shadow map from 85 m to the whole zone.
3. Paint every triangle flat into a small tile with the room's own shader,
   with haze and shine off. Read the tile back; average it at each corner.
4. Save positions, colours and triangle lists. Save leaves with their picture,
   and grass as a list only.
5. Draw it in a separate page that contains no room code.

The bake took 40 s. Of about 21 million corners, 5 got no colour.

| Part             | Triangles | Raw MB | zstd MB |
|------------------|----------:|-------:|--------:|
| rock, props      | 6,482,570 |  224.1 |    84.7 |
| leaf cards       |   529,956 |   26.1 |    11.4 |
| leaf picture     |         - |    3.3 |       - |
| grass list       |         - |   16.7 |       - |

### Close up

*(Original and export, same cameras: the picture showed an original and isn't in this repo any more.)*

The middle column is there to be fair: the export has shadows over the whole
zone, but the game only draws them within 85 m. With equal shadows the average
difference per colour channel, out of 255, is:

| Camera          | Game as it is | Game with equal shadows |
|-----------------|--------------:|------------------------:|
| air             |          15.1 |                    11.0 |
| 1 km, thin haze |          26.3 |                    17.3 |
| middle distance |          16.9 |                    11.9 |
| under an island |          19.2 |                     7.3 |
| near ground     |          15.3 |                    15.1 |

These numbers include the wind rivers and storm wall, which the export lacks.

### What is lost

- **Fine surface detail.** Rock bands and path stones smear, because one
  colour per corner cannot hold them. This is plain within about 50 m and hard
  to see from the air. Fix: a tiling detail texture, or a colour atlas for the
  ground.
- **Grass** is exported as a list but was not redrawn.
- **Wind rivers, storm wall, lakes, cloud sea and sky** are missing. They need
  new engine shaders.
- **513 lamps** give no light.
- **Movement:** swaying leaves, moving decks and the whale are frozen.
- **Shine and view-dependent light** are gone.
- **Light is fixed.** For this room that is right. For the five rooms with a
  day cycle it means choosing one hour, or storing colour and shade apart.

### Far versions

The baked surface, leaves included, was filled into 2 m blocks, wrapped in a
new skin, and simplified. Colours were carried along.

*(Original, full export and three far versions: the picture showed an original and isn't in this repo any more.)*

| Version | Triangles | Raw size | Shape error | Outline match at 1 km |
|---------|----------:|---------:|------------:|----------------------:|
| full    | 7,012,526 |   250 MB |           - |                  100% |
| far A   |    97,604 |  1.9 MB  |       1.6 m |                   92% |
| far B   |    19,170 |  0.4 MB  |       4.0 m |                   85% |
| far C   |     4,730 |  0.09 MB |       9.7 m |                   73% |

- **Far A** is a good stand-in at 1 km. Bridges, posts and hanging roots go.
- **Far B** keeps every large island but loses buildings and trees.
- **Far C**, the few-thousand version asked for, reads as coloured pebbles at
  1 km. Green tops turn brown as they blend with the rock beneath.

One pixel at 1 km covers about 1 m on a phone held sideways with a 60 degree
view. So A is about 2 pixels out at 1 km, B needs about 4 km to be 1 pixel out,
and C about 10 km. **The grid is only about 2 km across, so A is the coarsest
version it needs.** A middle version of 0.5 to 1 million triangles, split into
blocks, is still needed between A and full detail. I did not build it.

Sky Reach is a hard shape to simplify: many small, closed, floating pieces.
The height-grid rooms should do better at the same count, but this is untested.

## How to export each room

| Room         | Shapes from               | Colour              | Light    |
|--------------|---------------------------|---------------------|----------|
| sky-reach    | scene                     | painted by shader   | fixed    |
| driftwood    | scene, three layers       | vertex + shader     | one hour |
| nalati       | scene, flora lists        | ground atlas        | one hour |
| brasscap     | its own terrain files     | shader, via WebGL   | fixed    |
| mossgate     | scene, two grids          | atlas, fires lit    | one hour |
| signal-dunes | rebuild from height grid  | ground atlas        | one hour |
| cratefall    | patched copy or GPU read  | its map + shader    | one hour |
| pine-hollow  | lists, merged parts       | atlas + tree cards  | fixed    |

For rooms with many copies, keep the instancing: bake each kind once and store
one shade value per instance. Baking every copy would multiply memory.

## Ranking, easy to hard

Only the first place is proven. The rest is judgement.

1. **sky-reach.** Blocker was colour that exists only in shaders. Solved.
2. **driftwood.** Two light setups, chosen by camera height, and a sea that is
   a shader. Colours are already mostly on the vertices.
3. **nalati.** Ground colour and shorelines exist only per pixel.
4. **brasscap.** Colour is in WebGPU node materials, so the paint trick needs
   a second version. Far copies and draw ranges must be skipped.
5. **mossgate.** The 700-line ground shader over two grids, a look that
   depends on story progress, and the largest walk-in underground.
6. **signal-dunes.** There is no ground mesh to export; shape and colour must
   both be rebuilt from the height grid.
7. **cratefall.** It deletes its shapes after upload, so a plain export comes
   out empty. Plus four interiors with their own light, and the most movers.
8. **pine-hollow.** The forest. It cannot be baked tree by tree, and needs
   instanced trees with good far stand-ins. Colour depends on world position
   in most materials.

**Pilot: sky-reach.** Its weakness as a pilot is that it has no height-grid
ground and no land border. Do driftwood or nalati second to cover those.

**Worst for frame rate: pine-hollow.** It places 57M triangles, eight times the
next room, and most are see-through leaf edges that overlap many deep. Second
are mossgate (7.3M plus grass) and sky-reach (7.0M plus 11.0M of grass). This
ranking is from counts, not from a phone.

## Memory for all eight

Sky Reach's export is 36 bytes per triangle. The eight rooms hold 21.3M unique
triangles, so the same format would need about **770 MB**, before textures.
Packing positions to 16 bits and using small index blocks should reach about
21 bytes, or **450 MB**. Both totals are estimates; neither was built. Sky
Reach alone is a third of it, because its rock hardly shares any vertices.

Far A for all eight would be about 15 MB. So a sound plan is to keep every far
version loaded always, and full detail only for the zones near the camera, or
to simplify Sky Reach's full detail first.

## What I could not measure, and what failed

- **No room failed to load.**
- **No iPhone was used.** No frame rate, GPU time, heat or phone memory limit
  was measured. Nothing here shows that 120 FPS is reached.
- **Seven rooms were not exported.** Their methods are plans.
- **Settings:** the "high" run truly differed from "phone" only for cratefall,
  nalati and sky-reach. The static-world counts use that run, so the others
  may hold slightly more on desktop.
- **Sorting is by name.** World, people, effects and movers were split by
  object names and source reading. Expect a few percent in the wrong group.
- **Small double counts:** cratefall's stone models include their distance
  copies (at most 0.46M), and nalati's include spare instance slots.
- **Shadow drawing** is not separated for brasscap, sky-reach, nalati and
  mossgate.
- **Not tested:** the middle detail version, switching between versions
  without a visible pop, borders between rooms, and baked lamps.
- **Collision and movers** were found in source, not exported.
- **The tools and export files are temporary**, in the session scratchpad
  under `tool/`, `viewer/` and `out/sky/`. Copy them out to keep them.
