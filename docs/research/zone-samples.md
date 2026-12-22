# The sample zones, and what a generic engine must hold

> Written by: Claude (Opus 5.6), 2026-12-22. Research only. No other file in any
> repo was changed, and nothing was written to any service.

How sure each claim is:

- **measured**: I counted it from the files, or from a running copy.
- **read**: I read it in code, a document or a public report.
- **inferred** or **proposed**: my reasoning. Nothing has tested it.

"The plan" is the
[master plan](../plans-jake/2026-12-22-opus-engine2-master-PLAN.md). Its header
lists Jake's corrections, but the sections below it still hold the old text. I
judge the old text and say where a correction already covers the point.

## 1. Short answer

1. **The full sample is 30 different places:** eight clean rooms, Nine Dragon V1,
   the unfinished new Nine Dragon, and 20 live places the rooms don't cover.
2. **Staging has 27 zones, not 15.** Seven are older versions of clean rooms. Of
   the other 20, 17 are "open plots" from one kit. Production has the same 27.
3. **Streaming, pages and full-3D geometry suit the whole set** (inferred). No
   sample needs a different basic design.
4. **Nine Dragon V1 is the hardest geometry:** 22.5 million triangles with almost
   no repeats. At Sky Reach's size per triangle it is about 300 MB, six times
   the plan's limit (inferred).
5. **Shaders are the widest gap.** The live zones already carry 198 different
   shaders of their own, built from 111 operations (measured).
6. **Three things need a design decision that Jake's corrections don't cover:**
   - vertex data that a zone defines for itself;
   - several skies inside one zone, stacked by height;
   - zones whose look depends on a full-screen pass, such as V1's ink lines.
7. **Build seven real zones first** (section 6). Then generate 6,561 different
   ones from seeds. At 26 MB each that is 171 GB, which fits on this Mac.

## 2. The sample set

### 2.1 Where the live zones are stored

All of this is public. I used plain downloads and no credentials.

| What | Address |
|---|---|
| Zone list, staging | `staging.wildshard.io/zone-table.json` |
| Zone list, production | `play.wildshard.io/zone-table.json` |
| Signed release | `releases.wildshard.io/<channel>.json` |
| Extra placements | `releases.wildshard.io/<channel>-placements.json` |
| Cooked packs | `cooked.wildshard.io` (bucket `wildshard-cooked`) |

Under the cooked address (read, in the engine's `cookedPackPaths.ts`):

```text
shards/<zone>/<version>/cooks/<cook version>/<cook hash>/index.json
shards/<zone>/common/<sha256>.<ext>        parts end in .pack.br
```

- **Staging and production hold the same 27 zones,** at the same versions
  (measured). Both run engine 0.1.159 and cook 1.44.0.
- **The local shard files are the live ones** for 26 of the 27 zones. Every live
  file is in the local copy, matched by checksum (measured).
- **Brasscap is the exception.** The local copy is an older build: 103 of 182 files
  match. Its shape counts below are for that older build.

### 2.2 What the 27 are

| Group | Count | Zones |
|---|---:|---|
| Old clean rooms | 7 | Pine Hollow, Signal Dunes, Driftwood, |
| | | Nalati, Sky Reach, Brasscap, Mossgate |
| Nine Dragon piece | 1 | `nine-dragon-stack`: one square, a |
| | | well and a stair street |
| Small zones | 2 | Mirror Salt, Glowfen |
| Open plots | 17 | listed in section 3.3 |

Two live names differ: `sunscar-dunes` is Signal Dunes and `far-reach` is Sky
Reach. **Cratefall has no live zone.** Its clean room is the folder
`showcase-zone-clean-room`.

**There are three different Nine Dragons.** I took "Nine Dragon V1" to mean the
first complete game, commit `dbb98f40` of `nine-dragon-clean-room`:

| Name here | What it is | State |
|---|---|---|
| **V1** | Nine stacked levels, inked cartoon look | complete |
| **V2** | Current repo, realistic rainy neon city | six districts |
| **Live piece** | `nine-dragon-stack` on staging | a prototype |

**Local only, and not worth keeping as samples:** `script-demo` and `stranger`
(tests of scripts and creatures), `shard-showcase` (empty ground), and the
open-plot and SDK templates.

## 3. Measurements

### 3.1 Clean rooms and the two Nine Dragons

Clean room numbers come from [rooms-export.md](rooms-export.md). I measured V1 and
V2 by running scratch copies in headless Chromium. M means million triangles.

| Zone | Unique | Placed | Copies | Materials | Height, m |
|---|---:|---:|---:|---:|---|
| Pine Hollow | 1.81M | 57.1M | 135,875 | 55 | -222 to 210 |
| Cratefall | 3.20M | 3.80M | 1,773 | 134 | -180 to 182 |
| Signal Dunes | 2.24M | 2.25M | 168 | 62 | -92 to 168 |
| Brasscap | 1.78M | 4.00M | 120,981 | 15 | 0 to 492 |
| Sky Reach | 7.01M | 7.01M | 522,340 | 78 | 40 to 495 |
| Driftwood | 1.33M | 5.12M | 47,093 | 24 | -246 to 243 |
| Nalati | 1.01M | 3.56M | 6,762 | 28 | -26 to 119 |
| Mossgate | 2.94M | 7.27M | 13,944 | 47 | 58 to 471 |
| **V1** | 22.48M | 22.48M | 6,000 | 28 to 38 | -1 to 500 |
| V2, partial | 3.9M+ | 4.4M+ | 14,500+ | 393 to 484 | 0 to 500 |

- Sky Reach's copies are all grass tufts, not counted in its triangles.
- **V2 is a lower bound.** It was still loading, and only six districts exist. It
  also counts people and effects, which the clean room rows leave out.

| Zone | Textures | Source MB | Light over time |
|---|---:|---:|---|
| Pine Hollow | 75 | 267 | five fixed moods |
| Cratefall | 39 | 58 | 24-minute day, weather |
| Signal Dunes | 27 | 55 | 36-minute day, storms |
| Brasscap | 2 | 4 | permanent sunset |
| Sky Reach | 10 | 23 | fixed |
| Driftwood | 8 | 10 | 15-minute day, 7-minute tide |
| Nalati | 126 | 288 | 22-minute day, storms |
| Mossgate | 26 | 22 | 26-minute day |
| V1 | 2 | small | nine themes, one per level |
| V2, partial | 108 | 175 | rain; day not checked |

**V1 in more detail** (measured unless marked):

- Nine floors 54 m apart, each 1.9 to 3.2 million triangles.
- 1,574 meshes and 1,644 MB of shape data with all nine floors built. The game
  itself shows one floor plus stand-ins (read).
- Two levels and the gates reach **310 m** from the centre, past the 250 m edge.
- Each level has its own sky, fog and key light. The underside of the floor above
  acts as the sky. Only the top level sees a real one (read).
- Every material is a custom shader, and there are no three.js lights.
- It is all made by TypeScript: 84 files, 1.4 MB.

### 3.2 The ten larger live zones

"File" is the unpacked shard and "Down" is the total public cook, both in MB.
Fine and Library are thousands of triangles: ground and buildings, then reusable
models. Draws are at the spawn point, from the public cook report (read).

| Zone | File | Down | Fine | Library | Draws | Shaders |
|---|---:|---:|---:|---:|---:|---:|
| Nalati | 209.5 | 118.7 | 144 | 477 | 200 | 27 |
| Pine Hollow | 163.2 | 102.5 | 160 | 1,653 | 883 | 27 |
| Driftwood | 98.2 | 81.1 | 95 | 1,186 | 769 | 34 |
| Nine Dragon piece | 148.2 | 80.1 | 125* | 1,431 | 3,943 | 46 |
| Sky Reach | 54.6 | 42.1 | 54 | 342 | 373 | 38 |
| Mossgate | 14.9 | 12.4 | 143 | 51 | 748 | 4 |
| Brasscap | 21.6 | 11.6 | 122 | 9 | 302 | 0 |
| Signal Dunes | 12.1 | 8.2 | 0* | 108 | 159 | 9 |
| Mirror Salt | 9.6 | 7.3 | 55 | 25 | 698 | 0 |
| Glowfen | 6.9 | 6.6 | 99 | 12 | 406 | 0 |

`*` The Nine Dragon piece has only a coarse level. Signal Dunes draws its ground
from a height map. "Shaders" counts different shader graphs, not materials.

| Zone | Height, m | Water | Moving parts | Scripts |
|---|---|---|---|---:|
| Nalati | -12 to 111 | river | none | 14 |
| Pine Hollow | -9 to 63 | none listed | canoe, 6 doors | 10 |
| Driftwood | -7 to 47 | sea, swell | boat, bridge | 6 |
| Nine Dragon piece | -40 to 248 | none | train, drones | 2 |
| Sky Reach | 0 to 44 | none | 12 | 1 |
| Mossgate | -10 to 21 | 2 pools | lift | 3 |
| Brasscap | -5 to 91 | none | door | 3 |
| Signal Dunes | -4 to 27 | none | well bucket | 2 |
| Mirror Salt | -4 to 48 | pool | none | 3 |
| Glowfen | -6 to 22 | pool | raft | 1 |

"Scripts" counts WASM modules. The largest is 194 KB. Collision is a height map
plus boxes and simple shapes in most of these zones. Pine Hollow carries its own
collision file.

**Pictures are heavy in three of them** (measured, whole zone, including maps and
interface art):

| Zone | Pictures | Million pixels | Widest |
|---|---:|---:|---:|
| Pine Hollow | 309 | 205 | 3,072 |
| Nalati | 143 | 133 | 5,562 |
| Nine Dragon piece | 79 | 105 | 4,096 |
| Sky Reach | 32 | 32 | 5,562 |
| Driftwood | 24 | 23 | 4,096 |

Many aren't square, or aren't a power of two: 101 of Pine Hollow's 309.

### 3.3 The 17 open plots

Alien Plain, Clockwork Canyon, Coral Drift, Desert Ruin, Ember Forge, Fossil
Badlands, Frostline Peaks, Jungle Ziggurat, Lantern Bayou, Mosslight Ruins, Night
Market, Patchwork Fairground, Saltwind Lighthouse, Sky Harbor, Sky Race, Starfall
Observatory and Thin Ice.

| Range over all 17 | Smallest | Largest |
|---|---|---|
| File, MB | 4.6, Lighthouse | 18.1, Night Market |
| Fine triangles | 109,000 | 568,000 |
| Draws at spawn | 177 | 241 |
| Top, m | 25 | 75, Frostline |

- **The shapes really differ.** Of 1,509 tile models, 1,508 are unique (measured).
- **The kind of place doesn't.** All have the same flat ground, grid layout and
  about ten materials. None has scripts, movers or repeated copies. Water and lava
  are only painted surfaces.
- **They look like placeholders.** I viewed them side by side: one landmark each,
  on the same kit, recoloured.
- **Each has its own sky and sun,** from bright noon to deep night. That is
  their real use here.

### 3.4 Shaders in the live zones

This is the most useful list in the report, because it says what an Engine 2
shader language must be able to express. All measured.

- **198 different graphs, 111 different operations.** The median graph has 102
  steps. The largest has 2,201 (`nine-architecture-cut`).
- **Lighting styles:** 125 skip the engine's lighting, 45 use the standard kind and
  27 are cartoon. The last one is a fog shader.
- **Blending:** 119 solid, 40 see-through, 36 glowing, 3 premultiplied.

| What the graph uses | Graphs | Where |
|---|---:|---|
| Values changed while running | 130 | most |
| Its own data on each vertex | 107 | six zones |
| A vertex stage of its own | 96 | several |
| Time | 60 | most |
| Pictures | 57 | most |
| The sun's shadow | 33 | Sky Reach, Pine, Nalati |
| Wind | 14 | Pine Hollow, Driftwood |
| Tables of numbers | 11 | Nine Dragon piece only |
| 3D textures | 9 | Nine Dragon piece only |
| Texture arrays | 8 | Nine Dragon piece, Pine |
| Loops | 6 | Nine Dragon piece only |

The graphs with their own vertex data use 107 different names between them (the two
counts match by chance). One graph reads 12 at once.

## 4. Capability matrix

`x` has or needs it, `-` doesn't, `?` I didn't check.

### 4.1 Clean rooms and Nine Dragon

PH Pine Hollow, CF Cratefall, SD Signal Dunes, BC Brasscap, SR Sky Reach,
DI Driftwood, NG Nalati, MG Mossgate, N1 and N2 the Nine Dragons.

| Feature | PH | CF | SD | BC | SR | DI | NG | MG | N1 | N2 |
|---|---|---|---|---|---|---|---|---|---|---|
| Over 5M triangles | x | - | - | - | x | x | - | x | x | ? |
| Over 10,000 copies | x | - | - | x | x | x | - | x | - | x |
| Grass round camera | - | x | - | - | - | - | x | x | - | ? |
| Height-map ground | x | x | x | - | - | x | x | x | - | - |
| No ground at all | - | - | - | - | x | - | - | - | - | - |
| Stacked layers | x | x | x | x | x | x | x | x | x | x |
| Light per layer | x | x | x | - | - | x | x | x | x | ? |
| Day cycle | - | x | x | - | - | x | x | x | ? | ? |
| Water | x | x | x | x | x | x | x | x | x | ? |
| Water reflections | ? | x | x | ? | ? | ? | x | x | ? | ? |
| Own shaders | x | x | x | x | x | x | x | x | x | x |
| Over 50 MB pictures | x | x | x | - | - | - | x | - | - | x |
| 3D or array texture | - | x | - | x | x | x | - | x | - | x |
| Over 256 materials | - | - | - | - | - | - | - | - | - | x |
| Things that carry | x | x | x | x | x | x | - | x | x | x |
| Movers needing code | - | x | x | - | x | x | - | - | ? | - |
| Solid past the edge | - | - | - | - | - | - | - | - | x | x |

"Things that carry" leaves out horses. The mover rows follow
[movers.md](movers.md), which doesn't list V1 separately. I read V1's own ride code.

### 4.2 Live zones

The first seven names mean the older live versions. GF Glowfen, MS Mirror Salt, ND
the Nine Dragon piece, OP all 17 open plots.

| Feature | BC | DI | SR | GF | MS | MG | NG | ND | PH | SD | OP |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Height-map ground | x | x | - | x | x | x | x | - | x | x | - |
| No ground at all | - | - | x | - | - | - | - | x | - | - | - |
| Edge over 40 m high | - | - | - | - | x | - | x | - | x | - | - |
| Own shader graphs | - | x | x | - | - | x | x | x | x | x | x |
| Own vertex data | - | x | x | x | x | x | x | x | x | x | - |
| 3D textures, loops | - | - | - | - | - | - | - | x | - | - | - |
| Over 50M pixels | - | - | - | - | - | - | x | x | x | - | - |
| Photo sky (HDR) | - | - | - | - | - | - | x | x | x | - | - |
| Own final pass | - | - | - | - | - | - | x | - | - | - | - |
| Water body | - | x | - | x | x | x | x | - | - | - | - |
| Movers | x | x | x | x | - | x | - | x | x | x | - |
| Scripts | x | x | x | x | x | x | x | x | x | x | - |
| Skinned models | x | x | x | - | x | x | x | x | x | x | - |

### 4.3 What the plan covers

- **Yes**: the plan holds it as written.
- **Part**: it holds some of it.
- **Agreed**: Jake asked for it, but the plan's body doesn't design it yet.
- **No**: the plan has nothing for it.

| Feature | Plan | Note |
|---|---|---|
| Caves, floors, islands | Yes | pages are full 3D |
| Many copies | Yes | copies stay copies |
| No ground | Yes | ground is just triangles |
| Height-map ground | Yes | turned into triangles |
| Hidden interiors | Yes | separate rooms, openings |
| Grass round camera | Part | must become a fixed list |
| Water | Part | surfaces yes, reflections no |
| Light per layer | Part | caves yes, open floors no |
| Skinned models | Part | heroes only, later |
| Zone sun and sky | Agreed | body still has one sun |
| Own shaders | Agreed | body still has eight kinds |
| Movers | Agreed | designed in movers.md |
| Zone scripts | No | proposed in movers.md |
| Day cycle, weather | No | light is baked at one hour |
| Own vertex data | No | 20-byte point has no space |
| 3D and array textures | No | flat pictures only |
| Over 256 materials | No | fixed table |
| Heavy pictures | No | 16 materials at 512 pixels |
| Own final pass | No | one tone step for all |
| Solid past the edge | No | file bounds stop at 250 m |

### 4.4 Found in one zone only

Support these if they are cheap. Don't shape the engine round them.

| Feature | Zone | Suggestion (proposed) |
|---|---|---|
| Nine skies in one zone | V1 | build it; see 5.4 |
| Ground drawn by rings | Signal Dunes | convert to triangles |
| Tide moving the sea | Driftwood | a live value |
| Land recoloured by story | Mossgate | a live value |
| Mirror-image water | Mossgate | a cheaper reflection |
| Mountains to 9 km | Nalati | drop; neighbours fill it |
| River with sloping level | live Nalati | triangles |
| Loops, number tables | Nine Dragon piece | in the language |
| Over 256 materials | V2 | raise the limit |

**Live values matter more than they look.** Day, tide, weather, Mossgate's fires and
Glowfen's glow are all "a number changes and shaders follow it". One small table of
live numbers per zone would cover them all (inferred).

## 5. What the samples break in the plan

### 5.1 The 16 KiB page: keep it, change the point

- **The page holds up** (inferred). Every sample is triangles, and pages don't care
  whether they form dunes, towers or islands.
- **The 20-byte point doesn't.** It has no space for a zone's own data. Live models
  average 13 to 50 bytes a point, with up to 128 (measured).
- **Proposed:** each page names a point layout from a short table in the file. The
  common layout stays 20 bytes. Zones that need more pay with fewer triangles a
  page. The cook should first bake away data that only feeds a fixed colour.
- **Shaders that move points need declared limits.** Otherwise the engine hides a
  page that is still in view. [codex-custom-shaders.md](codex-custom-shaders.md)
  already asks for this.

### 5.2 Size limits: V1 doesn't fit

The plan allows 26 MB on average and 52 MB at most.

| Zone | Size | Against 52 MB |
|---|---|---|
| Nine Dragon V1 | about 300 MB (inferred) | 6 times |
| Nalati, live | 118.7 MB (read) | 2.3 times |
| Pine Hollow, live | 102.5 MB (read) | 2 times |
| Sky Reach room | 96 MB, shapes only (read) | 1.8 times |
| Driftwood, live | 81.1 MB (read) | 1.6 times |
| Nine Dragon piece | 80.1 MB (read) | 1.5 times |

The live totals can include sound, people and interface art that God mode drops.

- **V1's estimate** uses the plan's own figure for Sky Reach: 96 MB for 7.01
  million triangles. In raw pages it is about 31,000 pages, or 510 MB.
- **V1 probably has many hidden repeats** (inferred), because code builds and merges
  its parts. Keeping those as copies is the likely fix. I didn't test the saving.
- **Proposed:** make 52 MB a warning, not a refusal. What protects memory is the
  fixed page pool, and it doesn't depend on file size. The costs of a big file are
  download and disk.
- **The far record is too small for V1 as well.** 224 triangles can't show nine
  stacked floors open at the sides. V1 needs the larger far shape that the plan
  gives Sky Reach (inferred).

### 5.3 Fixed materials: already overturned

Jake's correction is right, and the live zones prove it. All five of the largest
bring at least 27 shaders of their own. Two things follow:

- **Use the 111 operations as the test list** for the new shader language. If all
  198 graphs convert, the language covers the live zones. The clean rooms' raw
  shaders go further and need porting by hand.
- **The proposed limit of 12 pipelines a zone will bite.** The Nine Dragon piece has
  46 graphs and Sky Reach has 38. They must be grouped, as Codex proposes. The public
  program lists show 32 to 114 compiled programs a zone today (measured).

### 5.4 One sun: gone, but "one sun per zone" isn't enough

- **All 27 live zones have a different sky and sun set-up** (measured).
- **V1 has nine in one zone,** stacked and joined by five open wells. You can see from
  one into the next.
- **Six of the eight rooms have layers with their own light:** all but Brasscap and
  Sky Reach (read).
- **Proposed:** attach the light and sky to a *space* inside a zone, not to the zone.
  Most zones have one space. V1 has nine and Cratefall has five. The file already has
  separate rooms behind openings, so this extends an existing idea.
- **Day cycles are undecided.** Five rooms have one, and the plan stores light baked
  at a single hour. Either each zone is frozen at its best hour, or colour and shade
  are stored apart and lit live. I'd freeze them for the first demo.
- **Some looks are full-screen passes.** V1 and Driftwood draw ink lines by comparing
  neighbouring pixels of the finished picture (read). With several zones in view, one
  setting can't suit all of them. Either the pass reads which zone each pixel came
  from, or the look moves into the surface shader.

### 5.5 A flat grid of 500 m squares

- **The grid works for every sample** if solid things may overhang.
- **V1 and V2 overhang to 310 m.** Cells are 562.5 m apart, so the neighbour's edge
  is at 312.5 m. Two Nine Dragons side by side would run into each other.
- **Roads arrive at different heights.** V2's enter halfway up, at 250 m. The live
  piece starts players at 125 m. A road at ground level reaches neither.
- **Some edges are cliffs.** Live Nalati is up to 100 m high at its border, Pine
  Hollow 62 m and Mirror Salt 45 m (measured). Dropping to a flat road 31 m away
  means slopes of 73, 63 and 55 degrees. Those are cliffs, not verges.
- **Proposed, for a generic engine:** the world file gives each zone a position, a
  height and its own bounds. The 81 x 81 grid becomes one layout among many. Page
  selection already works by distance, so it needn't know about squares.

### 5.6 Height range

- **Everything fits in 500 m, with almost no slack.** V1 uses all of it, Brasscap
  492 m, Driftwood 489 m, Sky Reach 455 m.
- **The zero point differs.** Brasscap runs 0 to 492. Driftwood runs -246 to 243. The
  file wants -250 to 250, so each zone needs a stored offset to ground level.
- **The camera and haze must not assume ground is near zero.** V2's streets sit
  between 189 and 334 m.

### 5.7 Textures

- **The plan's pool is 96 MB for nine zones,** about 11 MB each.
- **The clean rooms go far past that.** Pine Hollow has 267 MB of source pictures and
  Nalati 288 MB. Compressed to a quarter, each would still take about 70 MB
  (inferred).
- **Proposed:** stream texture tiles by what is on screen, as the engine does for
  triangles, from a pool of fixed size. Pictures then need no per-zone limit.
- **Also needed:** odd sizes (the cook can resize or pack them), array and 3D
  textures, and photo skies for three live zones.

### 5.8 Draw calls

The Nine Dragon piece takes 3,943 draws at its spawn point, for 1.56 million
triangles (read). V2 has 393 to 484 materials. They are the best tests of the plan's
rule that nothing is drawn object by object.

## 6. The test set

### 6.1 Build these first

Seven zones, in this order (proposed). Together they use every row of the matrices
except three: over 256 materials, photo skies and a zone's own final pass. V1's ink
lines test that last idea in a harder form.

| # | Zone | What it proves |
|---|---|---|
| 1 | Glowfen, live | Whole path end to end, in 7 MB: |
| | | height map, pool, raft, one script |
| 2 | Sky Reach room | Dense islands, no ground, 78 shaders |
| 3 | Nine Dragon V1 | Size, stacking, nine skies, overhang |
| 4 | Pine Hollow room | 57 million placed, wind, pictures |
| 5 | Nalati room | Grass, river, storms, 126 pictures |
| 6 | Driftwood room | Sea, tide, three stacked grounds |
| 7 | Cratefall room | Most movers, five kinds of light |

- **Glowfen goes first because it is small,** not because it is hard. A fault there is
  quick to find.
- **V1 is third on purpose.** It is the best attack on the format before the format is
  frozen. One level is enough to start; all nine come later.
- **Use the live Nine Dragon piece for shaders only.** Its 46 graphs hold all the
  loops, 3D textures and number tables.
- **Later:** Mossgate, Brasscap and Signal Dunes, which the first demo needs anyway.
  Then V2, once it stops changing.
- **Add Night Market** as the one open plot. It is the densest of the 17.

### 6.2 Skip these

| Skip | Why |
|---|---|
| The other 16 open plots | One generator, same features |
| Seven old live rooms | The clean rooms replace them |
| `shard-showcase` | Empty ground |
| `script-demo`, `stranger` | Tests, not places |
| Templates | Samples of the SDK |
| Mirror Salt | A fine zone, but adds little new |

The open plots still help as cheap fill: 17 different skies, day and night, to judge
the seams between zones.

### 6.3 Making 6,561 zones that are truly different

**The plan's stamp isn't enough.** Writing the cell number into a copy defeats the
cache, but the shapes, shaders and pictures stay the same. It never tests thousands
of different shaders.

**Proposed: a seeded generator, written with the same zone SDK as real zones.** Two
things suggest it can work. The open plots' generators made 1,508 unique tiles. V1
builds each level in code from a random-number seed (read).

Each seed picks from these lists, then builds everything new:

| Part | Choices |
|---|---|
| Land | plain, dunes, canyon, islands, stacked floors, |
| | forest, city, sea with caves |
| Shape | new geometry from the seed, no shared models |
| Shaders | 5 to 80 new graphs from the 111 operations |
| Pictures | 0 to 126, painted from the seed |
| Light | own sun, sky and haze; 1 to 9 spaces |
| Extras | movers, water, grass, overhang, high edges |

**Rules that keep the test honest:**

1. **Shaders must differ in structure,** not in a colour or a number. Codex's worst
   case is 524,880 different functions, or 80 for each zone.
2. **Sizes follow the real samples,** including the worst. My suggestion is 70% light
   (8 MB), 25% middling (26 MB) and 5% heavy (52 MB or more).
3. **Put the worst nine together on purpose.** A random spread hides the peak. One
   block should be nine V1-sized zones, another nine forests.
4. **Cover every pair of features at least once,** such as sea with stacked floors.
5. **Check the result by machine:** no page, shader or picture shared between any two
   zones, and no big saving when two zones are compressed together.

**Cost:**

| Set | Disk |
|---|---:|
| All 6,561 at the 26 MB average | 171 GB |
| All 6,561 at the 52 MB limit | 341 GB |
| The 70/25/5 mix | about 96 GB |

This Mac has 1.6 TB free (measured), so they can be real files, cooked once. Cooking
time is unknown because the Rust cook doesn't exist. If a zone took one minute on one
core, all of them would take about six hours on this Mac's 18 cores. Start with 81
zones, then 729, then all.

**Real zones may multiply too** (inferred). V1's seed is a fixed text for each level,
in `world/level.ts`. Changing it should give new levels that still look designed,
though landmarks and wells are placed by hand. I didn't try it, and I didn't check
the clean rooms' generators for this.

## 7. Changes I'd make to the plan

All proposed, most important first:

1. Give each page a point layout from a table, instead of one fixed point.
2. Attach sun, sky and haze to a space inside a zone.
3. Store each zone's position, height and bounds in the world file. Allow overhang.
4. Stream texture tiles, and drop the limit of 16 pictured materials.
5. Add a small table of live numbers per zone for day, tide, weather and story.
6. Use the 198 graphs and their 111 operations as the shader language's test.
7. Turn the 52 MB limit into a warning, and raise 256 materials to 1,024.
8. Put V1 before the format freeze, and replace the stamp with generated zones.

## 8. What I couldn't verify

- **Which Nine Dragon Jake means by "V1".** I took the first complete game. It
  belongs in the test set either way, because it is the hardest geometry.
- **V2's full size.** It was still loading when measured.
- **V1's real size in pages,** and how much finding repeats would save.
- **Copies stored in binary files** in the live zones. I counted only those in JSON.
- **Brasscap's live build.** I measured the older local one.
- **Frame rates.** I ran nothing for speed, on the laptop or a phone.
- **Cells marked `?`** in section 4.

The counting scripts and raw output are in a temporary folder,
`/private/tmp/claude-501/s/418837297372/scratchpad/zone-samples/`. It will be
cleared at some point. Copy its `tools/` folder out if the counts need repeating.
