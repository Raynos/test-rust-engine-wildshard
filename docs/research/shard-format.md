# A new shard file format for Engine 2

> Written by: Claude (research, 2026-12-22). Read-only on every source; this is
> the only file written.

**How to read the numbers.** *Measured* means I read it from a file or ran it
here, on an Apple M5 Max. *Recorded* means an earlier project document says so.
*Estimate* means arithmetic or judgement. MB is 10^6 bytes; MiB is 2^20.
"Wire" is compressed bytes; "raw" is bytes in memory.

## 0. The recommendation

Make a new binary format, `.wshard`, built around **one fixed 16 KiB page**.

1. **Every page is the same size.** The GPU and CPU pools are allocated once,
   at start, and never grow. Any page fits any slot, so there is nothing to
   fragment.
2. **Detail is a tree of triangle groups, not a height map.** One page holds
   one group of small triangle clusters, in full 3D. Caves, stacked floors,
   tree houses and floating islands need no special case.
3. **The whole world is always there.** A 4 KiB record for each of the 6,561
   cells stays in memory (25.6 MiB). Finer pages only ever replace something
   that is already drawn, so a late page looks soft, never missing.
4. **Changes of detail happen at about one pixel or less, and they morph.** Each
   vertex stores where it goes in the coarser version, so the swap happens when
   both versions have the same shape.
5. **No code in the file.** No scripts, no shaders. Materials are rows of
   numbers that pick from a short, fixed list the engine compiles at start.
6. **Sharing the eight zone files is only a cache hit.** All sizes below assume
   6,561 different cells. A test switch turns sharing off.

The main risk is item 4. The exact morph needs a simplifier that reports which
vertex collapsed into which, and the JavaScript meshoptimizer interface I
checked does not. Prototype that first (section 9).

## 1. What the current shard file holds

### 1.1 Container

A `.shardfile` is a plain **tar** of many small files. `shard.json` is the
index: each blob has a SHA-256 name, sizes and a kind. Around it are:

- `sections/**.json`: world, look, actors, combat, quests, UI, sound, state;
- `blobs/`: `.glb` models, `.wtt` terrain tiles, images, JSON, sound, WASM;
- `mounts/`: files to serve at fixed URLs;
- `validation.json` and `cook.json`: receipts and preparation.

The format version is `0.1.0.6` [S1]. The main spec is 3,912 lines, and the
script interface document is another 1,797 (measured).

`shard-showcase.shardfile`, 2,515,968 bytes (measured):

| Part                         | Files | Bytes     |
|------------------------------|-------|-----------|
| Terrain tiles (`.wtt`)       | 81    | 1,455,908 |
| Models (`.glb`)              | 2     | 798,028   |
| All JSON sections            | 33    | 96,145    |
| `shard.json` index           | 1     | 31,112    |
| Far-view picture (PNG)       | 1     | 10,865    |
| Mounts, receipts             | 3     | 7,065     |
| Tar headers and padding      | -     | 116,845   |

It has no material textures, hero or scripts, so it says little about a real
zone.

Real zones, MB by family (measured):

| Zone          | Total | GLB  | Image | Mounts | Bin  | JSON | WASM |
|---------------|-------|------|-------|--------|------|------|------|
| Nalati        | 210.0 | 21.2 | 65.4  | 83.6   | 26.0 | 13.3 | 0.64 |
| Pine Hollow   | 164.1 | 44.0 | 36.6  | 53.1   | 13.0 | 16.7 | 0.45 |
| Nine Dragon   | 148.7 | 65.8 | 4.8   | 64.9   | 3.0  | 11.4 | 0.03 |
| Driftwood     | 98.6  | 60.4 | 10.8  | 12.0   | 9.4  | 5.8  | 0.18 |
| Sky Reach     | 54.8  | 24.6 | 15.0  | 11.2   | 1.8  | -    | 0.02 |
| Brasscap      | 21.9  | 19.1 | 0.3   | 0.3    | -    | -    | 0.01 |
| Night Market  | 18.3  | 13.4 | 2.6   | 0.7    | 0.6  | -    | -    |
| Sunscar Dunes | 12.3  | 3.9  | 3.6   | 2.4    | 0.04 | -    | 0.05 |

"JSON" counts every JSON file, including some in Mounts, so it overlaps. "-"
means not totalled, or none.

### 1.2 Cook and load

1. The author's tool bakes models, tiles and JSON and writes the tar.
2. The **cook** (a Node job) checks every hash, turns images into KTX2 (phone
   and desktop sets), and groups files into Brotli "spawn parts" [S2]. It writes
   an "entry" and a "whole" list for each device class.
3. The page downloads the lists and parts, parses JSON, runs a glTF loader and
   meshopt decoder, builds three.js objects, then compiles shaders.
4. The server reads **every** `bin`, `json` and `wasm` file, plus one terrain
   tile [S3].

Detail levels today: 64 tiles of 62.5 m, 16 tiles of 125 m, one far mesh of up
to 8,000 triangles, and a far picture. The tile grid is flat: x and z only.

## 2. What is wrong, and what to keep

| Problem              | Evidence                                          |
|----------------------|---------------------------------------------------|
| Memory per zone      | 431 to 1,332 MB modelled for one zone; iOS kills  |
|                      | the tab near 2,147 MB (recorded [S4])             |
| Loading              | about 30 s crossing screen in one headless test   |
|                      | (recorded [S5])                                   |
| Shaders at load      | 5.3 s for 118 programs, same test (recorded [S5]) |
| Unpacking bloat      | Night Market fine tiles: 21.6 MB stored, 106.9 MB |
|                      | decoded (measured, from its index)                |
| Too much JSON        | Pine 16.7 MB, Nalati 13.3 MB, Nine 11.4 MB        |
| Too many materials   | Nine: 2,190 materials, 2,212 mesh parts           |
| Fat vertices         | Pine: 11.1 MB of float UVs, 8.2 MB of float       |
|                      | normals, 11.1 MB of 32-bit indices, unpacked      |
| Code in the zone     | Nalati has 14 WASM blobs, Pine has 10             |
| Few detail steps     | fine, coarse, then an 8,000-triangle far mesh     |
| Flat tiles           | a cave shares a tile with the hill above it       |
| Terrain is a grid    | `.wtt` is one float height per point: no holes,   |
|                      | no overhangs                                      |

Rows without a source are measured. The crossing test ran on software graphics
with a cold cache, so its seconds are not phone seconds.

**Root cause:** the unit of loading is a *file of any size* that becomes *many
objects of any size*. Memory then depends on content. Fixed pages remove that.

**Keep:** content-hash names with "cache forever"; a check of size and hash
before use; hard limits checked at build time; deterministic builds; explicit
little-endian binary; cell-local coordinates; the 500 m cube on a 562.5 m
spacing; index written last when publishing; and meshopt compression.

**Drop:** tar, JSON at run time, scripts, per-zone shaders, mounts, separate
entry and whole sets, and the height-map collider.

## 3. The design: detail tiers and the far view

### 3.1 The rule for changing detail

Every group stores an **error** in metres: how wrong the picture is if you show
the coarser version instead. On screen:

    error in pixels = error in metres x K / distance

K is about 1,044 for a 1,206-pixel-high view with a 60 degree lens. This report
uses **K = 1,000 and a limit of 1 pixel**, so 1 m of error is allowed from 1 km
away. A 1,964-pixel laptop screen has K near 1,700; there I allow 1.7 device
pixels (0.85 CSS pixels), which gives the same distances. On the phone I allow
1.5 device pixels (half a CSS pixel), which gives K/limit of about 700.

### 3.2 The tiers

"Tier" is a name for a band of error. The table is for K/limit = 1,000.

| Tier  | Error    | Used from | To     | Resident            |
|-------|----------|-----------|--------|---------------------|
| T0    | source   | 0         | 31 m   | pages, near camera  |
| T1    | 3 cm     | 31 m      | 62 m   | pages               |
| T2    | 6 cm     | 62 m      | 125 m  | pages               |
| T3    | 12.5 cm  | 125 m     | 250 m  | pages               |
| T4    | 25 cm    | 250 m     | 500 m  | pages               |
| T5    | 50 cm    | 500 m     | 1 km   | pages               |
| T6    | 1 m      | 1 km      | 2 km   | pages               |
| T7    | 2 m      | 2 km      | 4 km   | pages               |
| T8    | 4 m      | 4 km      | 8 km   | pages               |
| T9    | 8 m      | 8 km      | 16 km  | pages               |
| **W** | 16 m     | 16 km     | 32 km  | **always, all**     |
| **B1**| 32 m     | 32 km     | beyond | **always, all**     |
| **B2**| coarser  | first paint | -    | **always, all**     |

- **W** is one 4 KiB record per cell: up to 128 vertices, 224 triangles and a
  32 x 32 colour tile. 6,561 records are 25.6 MiB.
- **B1** covers a 3 x 3 block of cells: 729 records of 8 KiB, 5.7 MiB. It keeps
  the triangle count down when the camera is very high.
- **B2** covers 9 x 9 blocks: 81 records of 4 KiB, 324 KiB. It is the first
  picture on screen. (81 is 3 x 3 x 3 x 3, so the blocks divide evenly.)

B1 and B2 depend on the layout, so they live in the world file, not in a shard.

**Do real zones fit?** I merged the fine tiles of five real zones and simplified
them with meshoptimizer (measured). Triangles per zone at each error:

| Error   | Night Mkt | Brasscap | Glowfen | Mossgate | Driftwood |
|---------|-----------|----------|---------|----------|-----------|
| source  | 567,863   | 252,999  | 227,466 | 273,034  | 94,821    |
| 3 cm    | 237,119   | 115,713  | 127,003 | 78,470   | 40,605    |
| 6 cm    | 196,611   | 80,538   | 79,080  | 35,850   | 29,838    |
| 12.5 cm | 156,578   | 53,949   | 48,263  | 16,518   | 19,527    |
| 25 cm   | 103,124   | 35,838   | 32,611  | 7,626    | 11,679    |
| 50 cm   | 51,621    | 21,189   | 12,594  | 2,322    | 6,879     |
| 1 m     | 23,654    | 9,242    | 4,864   | 668      | 3,593     |
| 2 m     | 11,699    | 4,263    | 581     | 234      | 1,351     |
| 4 m     | 5,791     | 2,210    | 68      | 95       | 575       |
| 8 m     | 1,777     | 770      | 25      | 29       | 58        |

Mossgate's and Driftwood's tiles may leave out separately placed props, so read
those two as low. These zones are also flatter than the new ones.

The far tiers need a triangle cap. I use **one triangle per 2.5 x 2.5 errors**:
50,400 per cell at 1 m, 12,600 at 2 m, 3,150 at 4 m, 790 at 8 m, 200 at 16 m.
Best error I could reach at those caps, taking the better of two simplifiers on
four zones (measured):

| Triangles | Tier | Night Mkt | Brasscap | Glowfen | Mossgate |
|-----------|------|-----------|----------|---------|----------|
| 12,600    | T7   | 2.0 m     | 0.8 m    | 0.5 m   | 0.2 m    |
| 3,150     | T8   | 5.2 m     | 4.1 m    | 1.3 m   | 0.5 m    |
| 790       | T9   | 9.6 m     | 10.5 m   | 2.1 m   | 1.0 m    |
| 200       | W    | 17.2 m    | 15.3 m   | 3.1 m   | 2.5 m    |

The two hardest zones miss by up to about 30%. This is why W starts at 16 km
and not 8 km: 200 triangles cannot hold 8 m of error in a city. The cook must
refuse a zone that misses, or build its far tiers with a purpose-made tool.

### 3.3 Why the change is invisible

The structure is a cluster tree of the kind Nanite made well known. The open
`clusterlod.h` in meshoptimizer builds one [W1]. The steps for each group:

1. take 6 to 10 neighbouring clusters (up to 64 vertices and 96 triangles each);
2. **lock the group's border**, simplify the inside to about half;
3. split the result into new clusters; regroup differently at the next level.

**One page is one group.** So a group is present or absent as a whole.

Each group G has one number, `w`, from 0 (coarse shape) to 1 (fine shape):

    position = mix(coarse position, own position, w)

The same mix applies to normal and colour. Four things make it invisible:

- **Same shape at the swap.** At `w` = 0 the fine triangles lie exactly on the
  coarse ones. Only then does the engine swap them.
- **No cracks.** Border vertices are locked and never move, so neighbours at
  different detail still meet.
- **Small.** The whole movement is about one pixel or less if the page is on
  time.
- **Late pages ease in.** `w` goes from 0 to 1 in no less than 0.4 s (48
  frames). A page that arrives late sharpens smoothly.

The data this needs is **2 bytes per vertex**: the index, in the same page, of
the vertex it collapses into. The survivors of a group are a subset of its own
vertices, so the target is always in the page. The coarser clusters carry the
page number they came from, so both sides read the same `w`.

Two cases cannot morph, and use a **dithered cross-fade** over the last 15% of
the distance band, with both versions drawn:

- leaves, grass and other see-through cards;
- placed props (trees, rocks) that merge into the zone mesh at T4.

Other sources of popping:

| Source             | Answer                                             |
|--------------------|----------------------------------------------------|
| Textures arriving  | stored relative to their own average; the average  |
|                    | is in the vertex colour, so a missing texture is   |
|                    | soft, not wrong; its sharpness limit eases down    |
| Shadows            | live near the camera; past 300 m, baked sun        |
|                    | visibility per vertex, cross-faded                 |
| Horizon            | no draw limit; reversed depth, no far plane        |
| Cave mouths        | see section 4                                      |
| Turning round      | pages load all around, not only in view            |

### 3.4 What is resident, and the fixed pools

Pages load to 1.25 times the distance at which they are needed. Pool need when
**every cell is different** (computed from the measured counts, 20-byte
vertices, pages 85% full):

| Tier  | Radius  | All cells Night Mkt | Five-zone mean |
|-------|---------|---------------------|----------------|
| T0-T3 | 344 m   | 8.2 MB              | 3.7 MB         |
| T4    | 688 m   | 13.2 MB             | 5.9 MB         |
| T5    | 1.3 km  | 20.4 MB             | 9.0 MB         |
| T6    | 2.6 km  | 41.6 MB             | 16.7 MB        |
| T7    | 5.3 km  | 87.0 MB             | 30.3 MB        |
| T8    | 10.3 km | 95.0 MB             | 50.2 MB        |
| T9    | 20.3 km | 87.1 MB             | 88.3 MB        |
| Total | K 1,000 | 352 MB              | 204 MB         |
| Total | K 700   | 178 MB              | 103 MB         |

**The surprise: distance costs more than closeness.** T7 to T9 are more than
three quarters of the total. The two T9 figures match because each cell needs at
least one page. Three times the near detail, for zones with several floors, adds
only 19 MB (mean) or 43 MB (dense), because it only counts within 700 m.

Fixed pools (K 1,000 for the laptop, 700 for the phone):

| Pool                              | Laptop    | Phone     |
|-----------------------------------|-----------|-----------|
| Page pool, 16 KiB slots           | 256 MiB   | 128 MiB   |
| W, B1 and B2                      | 31.6 MiB  | 31.6 MiB  |
| Texture array, 192 x 512 px       | 64 MiB    | 64 MiB    |
| Small-texture array               | 3 MiB     | 3 MiB     |
| Index output, page tables         | 20 MiB    | 14 MiB    |
| CPU ring for download and decode  | 32 MiB    | 16 MiB    |
| **Total, fixed**                  | **407**   | **257**   |

These are choices, not measurements, and leave out screen targets, the browser
and the engine. The project's own target is 1.0 GB [S4].

The page pool is split into 128 MiB buffers. The WebGPU defaults are 128 MiB per
storage binding, 256 MiB per buffer, 256 array layers and 8 storage buffers per
stage [W2], so no raised limit is needed.

**If the pool is too small** (a world of only Night Markets), the engine raises
the pixel limit smoothly for everything, from 1 to about 1.2 pixels. It never
allocates, and it never drops a coarse page to make room for a fine one.

**Eviction:** a page may go only when none of its finer pages is present. Among
those, the one least useful for its size on screen goes first. One free list.

### 3.5 From tens of kilometres down to the ground

- At 40 km up, looking down, the lens sees the whole 45.6 km grid. Each cell is
  about 14 pixels wide. Everything drawn is always resident, so nothing loads.
- Coming down, a tier starts to load when the camera is within its radius. Each
  halving of height brings in one new tier.
- To hold the promise on any link, **flying speed scales with height**. Data per
  second then stays fairly level instead of rising as you go down.

Loading every page for a straight dive from 16 km to the ground takes 51 MB on
the wire for the mean world, 112 MB for all Night Markets. At 100 Mbit/s with an
empty cache that is **4 s or 9 s**. A faster dive still shows no hole and no pop,
but the ground sharpens after you arrive. On the laptop, served locally, the link
is not the limit.

A cold start draws the whole world after W, B1 and B2 (about 16 MB on the wire,
estimate). Filling every tier around the camera takes 78 MB more (mean).

Triangles in a 90 degree view, before hidden and back-facing ones are removed:
546,000 (mean) or 1,466,000 (all Night Market) at K 1,000; 268,000 or 718,000 on
the phone. Pine Hollow draws 889,007 on phone Low today (recorded [S4]).

## 4. Up, down and underground

The zone briefs ask for all of this: Nine Dragon's Undercity is the bottom 110 m,
Pine Hollow has a cave network and places in the trees, and Sky Reach has
"islands under islands" [S6].

- **Terrain is only triangles.** A cave mouth is a missing piece of surface. A
  bridge over a street over a tunnel is three surfaces. Nothing is per column.
- **Pages split in all three axes.** Each has a 3D sphere for distance, culling
  and streaming. Being 200 m above a cave counts as 200 m away.
- **Realms.** The cook gives each page a realm number. 0 is open air; every cave
  system, sewer or closed interior gets its own. Groups never cross realms.
- **Portals.** Each opening between two realms is a flat polygon of 4 to 8
  corners with a **plug**: a baked-colour surface that stands in for the inside.

A realm is **drawn** only if a chain of portals from the camera's realm is on
screen. It is **loaded** by distance *through* the portals, whether or not they
are on screen, so turning round never shows a gap. From far away the plug hides
the interior; it dithers out as the interior dithers in, once the opening is
bigger than about 4 pixels and the pages are there.

A second test catches what realms miss: draw what was visible last frame, build
a coarse depth image, then test the remaining clusters against it. Clusters also
carry a facing cone, so from above the underside of an island is skipped.

The world tier sees only realm 0, but it does include undersides: a camera below
the cube must not see through the ground.

## 5. The file

### 5.1 Two kinds of file

- **`<zone>.wshard`**: one zone. The author, the server and the tests use it as
  a single file. Publishing also cuts it into small files, each an exact slice.
- **`world.wsworld`**: the 81 x 81 table (which shard, which quarter turn), W,
  B1, B2, the road strips, and light and fog for each cell.

There are two builds of each shard, **ASTC 4x4** and **BC7**. Both use 16 bytes
for a 4 x 4 block, so every page, offset and pool is the same.

### 5.2 Rules for all data

- Little-endian only. WebAssembly and all target devices already are.
- Records are plain fixed-size structs, no hidden padding, no pointers. In Rust:
  `#[repr(C)]` with zerocopy or bytemuck, which check for safe layouts [W3][W4].
- Header, tables and segments start on 64-byte boundaries. Pages are exactly
  16,384 bytes once decoded.
- **Major version:** must match. **Minor:** may only add chunks. A chunk has a
  "required" bit: an unknown required chunk rejects the file, an unknown
  optional one is skipped.
- No migrations in the engine. Old files are exported again from source.

### 5.3 Header, 128 bytes

| At | Size | Field                                             |
|----|------|---------------------------------------------------|
| 0  | 8    | magic, `WSHARD2\n`                                |
| 8  | 4    | major u16, minor u16                              |
| 12 | 4    | directory length (header, tables, small chunks)   |
| 16 | 8    | file length u64                                   |
| 24 | 8    | chunk count u32, flags u32                        |
| 32 | 16   | zone id                                           |
| 48 | 24   | bounds, 6 x f32, inside +/-250 m                  |
| 72 | 8    | page count u32, segment count u32                 |
| 80 | 8    | page size u32 (16384), texture family u32         |
| 88 | 8    | copy stamp (0 normally; see section 7)            |
| 96 | 32   | BLAKE3 of the directory, with this field zero     |

**Chunk entry, 32 bytes:** tag u32, version u16, flags u16, offset u64, stored
u32, raw u32, record count u32, checksum u32.

**Segment entry, 48 bytes:** offset u64, stored u32, raw u32, first page u32,
page count u16, codec u8, tier u8, realm u16, spare 6 bytes, and a 16-byte
(shortened) BLAKE3 of the stored bytes.

### 5.4 Chunks, in file order

| Tag    | Holds                                    | Read by        |
|--------|------------------------------------------|----------------|
| `WRLD` | the zone's own 4 KiB W record            | world build    |
| `ENVR` | sky, sun, fog, wind: 256 bytes           | client         |
| `MATL` | up to 256 materials, 64 bytes each       | client         |
| `PTAB` | page table, 48 bytes a page              | client         |
| `SEGS` | segment table                            | both           |
| `RELM` | realms, portals and plugs                | client         |
| `GAME` | movement things, spawns, gates           | both, *later*  |
| `GEOM` | geometry pages, **T9 first, T0 last**    | client         |
| `INST` | placed-prop pages, 16 bytes a prop       | client         |
| `WATR` | water surfaces                           | client         |
| `TEXS` | small mips (64 px and down), all layers  | client         |
| `TEXL` | 512, 256 and 128 px mips                 | client         |
| `PROB` | light samples for moving things          | client, *later*|
| `COLL` | collision pages                          | both, *later*  |
| `HERO` | hero mesh, skeleton, clips               | client, *later*|

Everything up to `GAME` is the **directory**, one small read. Terrain and static
meshes are the same thing (`GEOM`); that is deliberate.

### 5.5 A geometry page, 16,384 bytes

Page header, 64 bytes: kind, version, tier, counts, offsets, realm, page number,
copy stamp, origin (3 x i32) and scale. The scale is a power of two and origins
sit on that grid, so two pages store a shared point identically: no hairline
gaps.

Cluster, 32 bytes:

| Bytes | Field                                                  |
|-------|--------------------------------------------------------|
| 8     | sphere: centre 3 x i16, radius u16                     |
| 4     | facing cone, 4 x i8                                    |
| 4     | first vertex u16, first triangle u16                   |
| 2     | vertex count u8 (max 64), triangle count u8 (max 96)   |
| 2     | material u16                                           |
| 4     | page this cluster is the coarse form of, or none       |
| 8     | flags u32, spare u32                                   |

Vertex, 20 bytes (five 32-bit words, which is how a shader reads them):

| Word | Field                                                   |
|------|---------------------------------------------------------|
| 0    | x u16, y u16                                            |
| 1    | z u16, **morph target** u16                             |
| 2    | colour RGB, sky visibility (8 bits each)                |
| 3    | normal 2 x i8, baked bounce light RGB565                |
| 4    | UV 2 x u16; from T5 out, sun visibility and glow instead|

A triangle is 4 bytes: three 8-bit vertex numbers and a flag byte. A full page
holds about 550 to 900 triangles.

Page table entry, 48 bytes: sphere (4 x f32), error f32, segment u32, slot, tier,
kind and flags (4 x u8), realm u16, cluster count u16, coarse-page list (first
u32, count u32), vertex and triangle counts (2 x u16), spare 4 bytes.

### 5.6 Other layouts that matter

- **Prop, 16 bytes:** position 3 x u16, scale u16, rotation 4 x i8, model u16,
  tint u16. The model is ordinary geometry pages.
- **Material, 64 bytes:** surface kind, flags, texture layers, colour, roughness,
  metal, glow, wind, scroll speed and UV scale. The kinds are a fixed list of
  about eight: solid, blended ground, leaves, water, glass, glow, cloth, hero.
- **Texture page:** 128 x 128 texels at 16 bytes a block is exactly 16 KiB. A
  512 px mip is 16 pages, 256 px is 4, 128 px is 1. Limit: 16 textured materials
  a zone, each with two layers (colour; normal and roughness).
- **Baked light:** in the vertices, so it needs no texture and it morphs.
- **Environment:** the client blends neighbouring cells' 256 bytes by camera
  position. Never a switch at a border.

### 5.7 Later chunks: room kept, not needed for God mode

**`GAME`**: fixed 64-byte records, plus a shared list of points. Fields: kind
u16, flags u16, id u32, centre 3 x f32, rotation 4 x i16, half size 3 x f32, four
f32 settings, first point u32, point count u32.

| Kind        | Uses                                                |
|-------------|-----------------------------------------------------|
| zipline     | points, speed, one-way flag                         |
| ladder      | box, facing                                         |
| climbable   | box; the surface itself is marked in `COLL`         |
| updraft     | box, push, top speed                                |
| lift        | points, speed, wait time, prop to move              |
| water       | box, surface height, flow, depth                    |
| mount, boat | place, type                                         |
| spawn, gate | place, facing, size                                 |

There is no kind for quests, enemies or NPCs. Lifts follow a formula of server
time, so nothing needs a script.

**`COLL`**: 16 KiB pages too, split in 3D, each a small box tree over triangles.
Each triangle has a surface byte: walk, climb, slide, water, no-hoverboard.
Holes, stacked floors and caves work as they are. Built separately at about 5 cm
of error; never a tier of the picture.

**`HERO`**: up to 25,000 triangles in the same clusters, 4 bone weights a vertex,
up to 128 bones, clips at 30 samples a second in 16-bit values. A hero's pages go
in a small pool of their own, because they are needed at a known moment.

## 6. Streaming

### 6.1 Compression, order and arrival

- **Segment:** up to 16 neighbouring pages, 256 KiB raw, about 100 KB on the
  wire. It is the unit of download, checksum and disk cache.
- **Codec:** meshopt's vertex codec for each stream, then zstd over the segment.
  Textures: zstd only.
- **Measured:** full-detail Night Market with morph data is 6.8 MB on the wire.
  Its fine tiles today are 21.6 MB, before Brotli and with nothing to morph.
- **Browser zstd is not an option.** Safari and Chrome do not offer it to pages
  (Safari has Brotli) [W5], so the decoder ships in our own WebAssembly.

**Small files or ranges?** Use small, content-named files in the browser:
`/z/<shard hash>/<segment>.seg`, cached forever. Cloudflare can serve ranges from
cached files [W6], but small files are simpler to cache in the browser, retry and
count. Since they are exact slices, a range on the single file gives the same
bytes, and the server and tools use that. A zone is roughly 30 to 400 segments.

Order is coarse to fine. Within a tier, most pixels gained per byte goes first.
Pages are requested along a capsule from the camera to where it will be in one
second. That adds lead time without making the loaded strip wider.

What happens to a segment, with no step that can stall a frame:

1. a worker downloads it, checks its length and hash, decodes it into the ring;
2. the worker checks the pages (section 8);
3. the render thread copies whole pages into free slots with `writeBuffer`
   (textures: `writeTexture`);
4. the page table entry flips to "present" and `w` starts from 0.

No JSON, no object per mesh, no new buffer, texture, bind group or pipeline.
**This is not literally zero work:** pages are decompressed and checked. It is
zero *parsing*: decoded page bytes are the GPU's bytes.

Drawing: a compute pass culls clusters and writes one index buffer; each material
kind is then one indirect draw.

### 6.2 Crossing a cell at hoverboard speed

Bytes per metre depend on content, not speed. For each tier it is the loaded
width times bytes per square metre, computed from the measured counts:

| Per metre flown            | Wire    | Raw    |
|----------------------------|---------|--------|
| Mean, geometry             | 15.2 KB | 37 KB  |
| Night Market, geometry     | 32.7 KB | 79 KB  |
| Same, 3 stacked floors     | 65.5 KB | 159 KB |
| Textures, 16 new materials | + 11 KB | + 19 KB|

The texture wire figure assumes 60% after zstd (estimate). Textures included,
**every cell different and an empty cache**:

| Speed   | Cell time | Mean     | Night Mkt | 3 floors  |
|---------|-----------|----------|-----------|-----------|
| 30 m/s  | 18.8 s    | 0.8 MB/s | 1.3 MB/s  | 2.3 MB/s  |
| 60 m/s  | 9.4 s     | 1.6 MB/s | 2.6 MB/s  | 4.6 MB/s  |
| 100 m/s | 5.6 s     | 2.6 MB/s | 4.4 MB/s  | 7.7 MB/s  |
| Per cell| -         | 15 MB    | 25 MB     | 43 MB     |

At 100 m/s that is 21, 35 or 61 Mbit/s. Work at 100 m/s:

| At 100 m/s                   | Mean    | Night Mkt | 3 floors |
|------------------------------|---------|-----------|----------|
| Raw bytes a second           | 5.6 MB  | 9.8 MB    | 17.8 MB  |
| Upload per frame at 120 FPS  | 46 KB   | 82 KB     | 148 KB   |
| Pages per frame              | 3       | 5         | 9 to 10  |
| Decode a second, at 300 MB/s | 19 ms   | 33 ms     | 59 ms    |

- **Decode** runs on a worker, never in the frame. Meshopt in WebAssembly ran at
  roughly 1.2 to 1.9 GB/s on most tests here; native zstd ran at 2.2 GB/s
  (measured, M5 Max). 300 MB/s for both steps on a phone is a cautious estimate.
- **Upload limit:** 32 pages (512 KiB) a frame, or 63 MB a second, over three
  times the worst row. The copy should take well under 0.5 ms of the 8.33 ms
  frame (estimate; measure it).

If the link is too slow, detail stays one tier softer for longer. The engine
should also know its safe speed: at 100 Mbit/s, about 480 m/s over the mean world
and 160 m/s over the worst one.

### 6.3 What the server reads

The server opens the single file, reads the directory, then only the `COLL`
segments (`GAME` is in the directory). It never touches geometry or textures. It
can hold the collision of all nine files (about 27 MB, estimate), or page it by
where players are if every cell is different. Client and server run the same Rust
reader.

## 7. Proving the streaming honestly

With eight files on 6,561 cells, a cache could hide a slow streamer. So page
identity is `(content id, page number)`, and the switch changes the content id:

- **Normal:** content id = shard hash. A second copy is a cache hit.
- **`unique` test mode:** content id = shard hash + cell number. The URL includes
  the cell. The test server puts the cell number in a stamp at the front of each
  segment and recomputes the hash. URLs, file bytes, disk cache entries and GPU
  slots of two copies then differ, and nothing is shared at any layer.

The stamp also tints each cell a little, so a page from the wrong cell is visible.
The far tier is built per cell too. The mode costs the server a copy and a hash;
it does not need thousands of zones on disk.

A run counts as proof only if the log shows:

1. shared-page hits = 0;
2. bytes received = the sum of the segments asked for;
3. pool sizes the same at start and end; no GPU object made after start;
4. no frame over 8.33 ms because of streaming;
5. largest on-screen error over time, and the number of late pages.

The test route: 81 cells in a line, 45.6 km. At 100 m/s it takes 7.6 minutes and
streams about 1.2 GB (mean) or 3.5 GB (three dense floors).

**Limit of this test:** the *look* of each cell repeats, so it proves streaming,
not that 6,561 unique zones would be as light as these.

## 8. Bad and corrupt files

The chain of trust: the page build knows the world file's hash; the world file
holds each shard's directory hash; the directory holds each segment's hash.

1. Read 128 bytes. Check magic, version, flags and file length. Reject a
   directory over 4 MB before allocating.
2. Check the directory hash. Then check that every offset and length is inside
   the file, with overflow-safe arithmetic and no overlaps.
3. Check each segment's stored length and hash **before** decoding. The decoded
   size must be exactly 16 KiB per page; decoders write into fixed buffers and
   stop at the end.
4. Scan each page once: vertex numbers, morph targets, material numbers and
   coarse-page links in range; floats finite; bounds inside the cube.
5. On failure, drop the page and retry once. The coarser version stays on screen.
   A bad directory leaves that cell on its W record.

Step 4 matters even with good hashes, since a cook bug would be hashed too. The
reader should use no `unsafe` code of its own and be fuzz-tested. BLAKE3 finds
damage and swaps. It does not prove who made the file: files from strangers would
need a signature.

## 9. Compared with other formats

- **A. GLB + sidecar:** one GLB per tile with meshopt and KTX2, plus a binary
  file for collision, movement things and the detail tree.
- **B. 3D Tiles 1.1:** an open standard for huge streamed worlds: a tree of glTF
  tiles, each with a geometric error [W7].
- **C. rkyv:** the whole zone as one Rust structure, read in place.
- **D. The current shard file**, improved.

| Need                    | .wshard | A       | B       | C      | D    |
|-------------------------|---------|---------|---------|--------|------|
| Fixed-size pages        | yes     | no      | no      | custom | no   |
| No parsing on arrival   | yes     | no      | no      | yes    | no   |
| Coarse-to-fine tree     | yes     | sidecar | yes     | custom | weak |
| Morph data              | yes     | custom  | custom  | custom | no   |
| Caves and stacks        | yes     | partly  | yes     | custom | no   |
| Server reads part       | yes     | sidecar | no      | partly | yes  |
| Opens in Blender        | no      | yes     | partly  | no     | GLBs |
| Ready-made tools        | few     | many    | many    | few    | ours |
| Work to build           | most    | some    | some    | some   | least|

**A** is the best fallback and the fastest start. It loses on arrival: JSON per
file, buffers of any size, and the engine must still repack everything into pages
and morph links. EXT_meshopt_compression is good [W8], and I keep its codec.

**B** has the right idea about error and trees, and I borrow it. But its content
is glTF, so it has A's arrival problem, and it does not make changes invisible.

**C** is safe and quick: rkyv can check untrusted bytes and has a fixed byte
order [W9]. But it solves reading structures, and our bulk is GPU pages. It also
ties the file to one Rust library's layout. Plain structs are easier to write
from any tool.

**KTX2** is a good container, but one more header to parse; the blocks inside are
what we store. **Basis** would give one file for all devices, at the cost of
transcoding on arrival. We have two targets, so two builds are simpler.

**So `.wshard` wins for this job,** because constant memory and invisible changes
are the hard requirements and only it stores data in that shape. It loses on
tools and on up-front work. Use **GLB as the exchange format** between the
three.js games and the cook: each game exports GLB plus a small list of movement
things, and the Rust cook writes `.wshard`. The source stays easy to inspect.

Build order, riskiest first:

1. the cook's group simplifier with a collapse map, checked by drawing each group
   at `w` = 0 over its coarse form;
2. the W tier and all 6,561 cells on screen;
3. paging and the `unique` test;
4. realms and portals;
5. then collision, movement things and heroes.

If step 1 fails, swap at under one pixel without a morph. The file does not
change; the morph targets are just unused.

## 10. Byte budgets

### 10.1 One zone

These are **limits for the cook to enforce**. "Expected" is an estimate: the
five-zone mean, with near tiers tripled for zones with several floors.

| Chunk                 | Expected raw | Wire     | Limit, wire |
|-----------------------|--------------|----------|-------------|
| Directory             | 0.25 MB      | 0.1 MB   | 0.5 MB      |
| `GEOM` T0 to T4       | 47 MB        | 18 MB    | 40 MB       |
| `GEOM` T5 to T9       | 0.9 MB       | 0.4 MB   | 1 MB        |
| `INST`                | 0.5 MB       | 0.3 MB   | 1 MB        |
| `WATR`, `RELM`        | 0.2 MB       | 0.1 MB   | 0.5 MB      |
| `TEXS`, `TEXL`        | 11.2 MB      | 6.7 MB   | 8 MB        |
| `PROB` (later)        | 0.5 MB       | 0.3 MB   | 0.5 MB      |
| `COLL`, `GAME` (later)| 3 MB         | 1.2 MB   | 3 MB        |
| `HERO` (later)        | 5 MB         | 3 MB     | 5 MB        |
| **Total**             | **69 MB**    | **30 MB**| **60 MB**   |

Without the last three rows (God mode): about 60 MB raw, 26 MB on the wire.
Night Market alone, with one floor, comes to 36.4 MB raw and 13.9 MB wire of
`GEOM`. For scale, today's phone downloads run from 2.0 to 79.8 MB a zone
(recorded [S4]).

Props drawn many times from one model would cut `GEOM` below this. The measured
zones had theirs baked in or left out, so I cannot say by how much.

### 10.2 All nine, and the world

| Case                               | Wire        | In memory      |
|------------------------------------|-------------|----------------|
| Nine zones, expected               | 270 MB      | fixed pools    |
| Nine zones, at the limit           | 540 MB      | fixed pools    |
| Nine zones, if all kept whole      | 270 MB      | about 620 MB   |
| World tiers, shared mode           | about 3 MB  | 31.6 MiB       |
| World tiers, every cell different  | about 16 MB | 31.6 MiB       |
| 6,561 different zones, streamed    | as flown    | fixed pools    |

All figures here are estimates. Memory is the same in every streamed row: 407 MiB
on the laptop, 257 MiB on the phone. The third row shows why "keep all nine
whole" was the weaker plan: it costs more and stops working at the tenth zone.

## 11. What I could not verify

- **Nothing ran on an iPhone.** Decode, upload and frame times there are
  estimates. The 2,147 MB kill line and the per-zone memory come from project
  documents, which call their model good to about 15% either way.
- **Phone limits.** I read them in WebKit's source and the WebGPU standard. The
  source on `main` lists ASTC for Apple GPUs [W10], but I did not query a device.
- **The exact morph.** No prototype exists. My triangle counts come from
  simplifying a whole zone freely; locked group borders will do somewhat worse.
- **The nine source zones.** I measured older shard versions, not exports of the
  new games. Those are meant to fill the whole 500 m cube. "Three times the near
  detail" is my guess for that.
- **Colour at a distance.** Vertex colour in T8 and T9 may be too coarse. If so,
  a 64 px tile per cell adds about 22 MB.
- **zstd in WebAssembly.** I measured native speed only.
- **Texture compression** (60%), and hero, collision and probe sizes.
- **Realms by tool.** Whether the cook can find caves without hand marking.
- **Custom shaders.** Many source files in the games use custom shaders. Whether
  eight material kinds can match their look is open, and may be the largest
  export cost.
- **"The old format."** I took "present" to mean Shardfile 0.1 and its cooked
  packs, and "old" to mean its earlier tile and mount layout. If Jake meant
  another one, section 2 misses it.

## Sources

Local, under `/Users/raynos/projects/games/` unless noted:

- [S1] `wildshard/shard-format/docs/SHARDFILE.md`, and in `src/format/`:
  `terrainTileBytes.ts`, `contentBounds.ts`; `cook-version.json` in the engine
- [S2] `wildshard/engine/src/cook/game/shardCook.ts`, `spawnParts.ts`
- [S3] `wildshard/shard-format/src/format/server-reads.ts`
- [S4] `project-wildshard-meta/docs/plans-adam/support/seamless-traversal/`
  `appendix-a-data-and-budgets.md`
- [S5] `survey.md` in the same folder
- [S6] `ZONE-DESCRIPTION.md` in each
  `/Users/raynos/projects/game-demos/*-clean-room`
- Measured files: `wildshard/shard-*/out/*.shardfile`, the open plots, and the
  Brasscap and Mossgate builds in scratch folders under `wildshard/`

Web, read 2026-12-22:

- [W1] meshoptimizer:
  <https://github.com/zeux/meshoptimizer/blob/master/demo/clusterlod.h>
- [W2] WebGPU limits: <https://www.w3.org/TR/webgpu/>
- [W3] zerocopy: <https://docs.rs/zerocopy/latest/zerocopy/>
- [W4] bytemuck `Pod`:
  <https://docs.rs/bytemuck/latest/bytemuck/trait.Pod.html>
- [W5] MDN browser data:
  <https://github.com/mdn/browser-compat-data/blob/main/api/DecompressionStream.json>
- [W6] Cloudflare ranges:
  <https://developers.cloudflare.com/cache/reference/range-requests/>
- [W7] 3D Tiles:
  <https://github.com/CesiumGS/3d-tiles/tree/main/specification>
- [W8] EXT_meshopt_compression:
  <https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Vendor/EXT_meshopt_compression>
- [W9] rkyv: <https://rkyv.org/validation.html>, <https://rkyv.org/format.html>
- [W10] WebKit limits:
  <https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/HardwareCapabilities.mm>
- KTX2: <https://registry.khronos.org/KTX/specs/2.0/ktxspec.v2.html>
- Basis: <https://github.com/BinomialLLC/basis_universal>
- CDLOD, an earlier height-map morphing method:
  <https://github.com/fstrugar/CDLOD>
