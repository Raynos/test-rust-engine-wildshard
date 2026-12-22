# The `.wshard` and `.wsworld` files

> Written by: Claude. Owned by `crates/format`. The field-by-field layout is
> [types.rs](../crates/format/src/types.rs) and
> [world.rs](../crates/format/src/world.rs): plain structs in file order with no hidden
> padding, whose sizes the compiler checks. This page says what they mean. **Not frozen**
> until step 4 of the plan.

Little-endian. Records have 4-byte alignment; chunks start on 16 bytes. Metres, linear
colour, Y up. "Hash" is BLAKE3; a 16-byte hash is its first half.

## 1. The file

```text
0     256  Header
256   48n  ChunkEntry table          header + table = the root, at most 16 KiB
.     .    chunks, in table order    each starts on a multiple of 16
```

`root_hash` covers the root, with the hash field itself zero. Each chunk entry holds the
hash of its chunk, and each segment entry the hash of its segment. So one hash of 32
bytes, kept in the world file, vouches for every byte.

A reader refuses another `major` version, and a chunk it doesn't know that is marked
`REQUIRED`. An empty chunk is left out of the file.

| Tag | Record | Bytes | Holds |
| --- | --- | ---: | --- |
| `WRLD` | `FarRecord` | 4096 | the zone's far shape |
| `SPAC` | `Space` | 256 | sun, sky, fog; starts with `ZoneRow` |
| `MODL` | `Model` | 64 | model 0 is the zone itself |
| `GRUP` | `Group` | 64 | detail groups, in two parts |
| `EDGE` | u32 | 4 | group numbers, in two parts |
| `PTAB` | `PageEntry` | 48 | page table, in two parts |
| `SEGS` | `Segment` | 48 | segments of pages, in two parts |
| `MOVR` | `Mover` | 128 | |
| `CLIP` | `ClipKey` | 32 | movers' keys |
| `LITE` | `Light` | 96 | |
| `LIVE` | `LiveValue` | 32 | |
| `MATL` | `Material` | 256 | ends with `MaterialRow` |
| `OPEN` | `Opening` | 64 | |
| `SHDR` | `ShaderGroup` | 64 | up to 8 functions, one job |
| `SHFN` | `ShaderFunction` | 64 | |
| `WGSL` | text | 1 | |
| `TEXT` | `Texture` | 64 | |
| `TMIP` | `TextureMip` | 16 | |
| `TSEG` | `Segment` | 48 | segments of texture tiles |
| `SPWN` | `Spawn` | 16 | not read in God mode |
| `RIDE` | `Ride` | 48 | not read in God mode |
| `ROUT` | `Route` | 32 | not read in God mode |
| `ROPT` | `RoutePoint` | 12 | not read in God mode |
| `COLL` | `Collider` | 48 | not read in God mode |
| `COLP` | point | 12 | colliders' points |
| `COLI` | u32 | 4 | colliders' triangles |
| `GEOM` | bytes | 1 | page segments, coarse first |
| `TEXD` | bytes | 1 | tile segments, coarse first |

**Two parts.** `GRUP`, `EDGE`, `PTAB` and `SEGS` are each cut in two. Part 0 has tiers 5
and up, which is all a cell more than 500 m away needs; part 1 has the rest. Numbering
runs on from part 0 into part 1. A far cell keeps only the root and part 0.

## 2. The detail tree

- A **cluster** is up to 64 points and 96 triangles of one material and one space.
- A **group** is a set of clusters that appear, move and go together. It has one morph
  weight `w`. This is the unit of detail.
- A **page** is 16,384 bytes. This is the unit of memory. In the zone's own shape one
  group is one page. Small models share pages, so a page can hold several groups; a
  group can also span pages.

Each cluster names two groups:

- `group`: the group it belongs to. It gives the cluster's `w`.
- `source`: the finer group that this cluster is the coarser form of, or `NONE`.

**A cluster is drawn when its `group` is drawn and its `source` is not.**

**A group may be drawn when** all its pages are loaded, its wanted weight is above 0, and
every parent is drawn with `w` = 1. Parents (`Group::first_edge`) are the groups that hold
its coarser form. It may go only when none of its children are drawn.

Those two rules are the whole replacement relation. They give no crack, no hole and no
double surface for any camera and any order of loading.

**The wanted weight** is in `format::lod`:

```text
d = max(|camera - sphere.xyz| - sphere.w, 0)
x = error * K / d                         K = 1000.5 on the laptop
w = clamp((x - 1) / 0.9, 0, 1)
```

`error` at least doubles from child to parent and spheres are nested, so when a child
wants `w` above 0 its parents already want `w` = 1. A late page breaks only that wish, not
the rule: the streamer holds the child back. If a parent's `w` is eased in by time, its
children wait for it.

Groups are sorted coarse first, so **a parent's number is always lower**. The order is:
pinned, then falling tier. Pages and segments follow the same order.

- Tier t: `error` is at most 2^(t+1) / 64 m. T0 is the finest.
- `error` = `NEVER` (`f32::MAX`): there is no coarser form, so `w` is always 1. The
  coarsest groups of a model are like this.
- The coarser form of the zone's own coarsest groups is the far record.
- `PINNED` groups are needed beyond 16 km. Load them with the world, never drop them.

## 3. Page contents

Every page of `GEOM` starts with a 64-byte `PageHeader`.

**`GEOMETRY`:** clusters (64 bytes), points (20), triangles (4: three point numbers inside
the cluster, and a zero), then zeros.

| Word | Point |
| ---: | --- |
| 0 | x: 18 bits; y: low 14 bits |
| 1 | y: high 4 bits; z: 18 bits; morph target: 10 bits |
| 2 | baked colour r, g, b as square roots; glow |
| 3 | octahedral normal, 2 x i8; sun and sky visibility, 2 x u8 |
| 4 | u, v as u16 |

- **Position** = cluster `origin` + coordinate x 2^-`grid_log2`. All pages of a model use
  the same grid, so a point on two pages has the same number on both.
- **Morph target** is a point number in the same page (from the start of the page, not of
  the cluster). The point's coarser form has that point's position, colour, normal, light
  and UV. Some points exist only as targets and no triangle uses them. At `w` = 0 a
  group is exactly its coarser form.
- **Morph like this,** in grid steps, so that points that stay give the same result in
  every group: `own + (target - own) * (1 - w)`.
- **UV** = `uv_offset` + stored x 2^-`uv_log2`, with the point's own cluster's numbers
  for the target too.
- **Glow** g: emission = colour x 16 (g/255)^2. With `UNLIT` that is the finished colour.
- `center`, `radius` and `cone` hold at every weight. Hide a cluster when
  `dot(normalize(center - eye), cone.xyz / 127) >= cone.w / 127 + radius / distance`. A
  `cone.w` of 127 means never.

**`NEAR`:** a header, then one 16-byte `NearPoint` for each point of its geometry page,
in the same order: the author's colour and the shader's extra value, as f16. Only pages
that can be seen within 240 m have one (`PageEntry::near_page`), and only if a shader
needs it. Until it is loaded, use the baked look.

**`INSTANCES`:** a header, `InstanceRun`s (one for each model), then 32-byte `Instance`s.
It belongs to a group with the `BATCH` flag.

- While a batch is drawn, each placement draws its model, with the model's own groups and
  distances taken in the placement's frame, and the largest scale applied to `error` and
  `sphere`.
- When it isn't, the same models are part of the zone's own shape: clusters whose
  `source` is the batch. They are the model's coarsest form, so the change can't be seen.
- A batch with `FADES` has no merged form. Placement `rank` / 65535 thins it out: all are
  there up to `thin_from`, none at `gone_at`.
- `PageHeader::mover` names the mover that carries them. Those batches never merge.

## 4. Segments

Up to 16 pages of one tier. `RAW` is the pages as they are. `ZSTD` is plain zstd.
`FILTER_ZSTD` first rearranges geometry pages: differences between neighbouring points,
one byte plane at a time ([codec.rs](../crates/format/src/codec.rs)). Unpacking is pure
Rust and writes into fixed buffers.

## 5. Textures

ASTC 4 x 4. A tile is 128 x 128 texels, exactly 16,384 bytes, with no header.

- A tile has 120 x 120 useful texels and a gutter of 4 on every side, filled from the
  neighbouring tile (or by wrapping, or by clamping).
- Small mips share **tail tiles**, each mip with its own gutter.
- `TMIP` number `first_mip + layer * mips + mip` says where a mip's tiles start, how many
  there are, and where in the tile its first useful texel is.
- Tile segments hold up to 16 tiles. Tails come first, then small mips to large.

## 6. The world file

A 128-byte header, up to 16 KiB of root, then the chunks listed in `world.rs`. Cell (x, z)
is number `(z + 40) * 81 + (x + 40)`.

- `CELL` gives each cell a shard, quarter turns, a height and its real bounds.
- `FARR` holds far records. Copies of a zone may share one here; in memory every cell has
  its own.
- `BLK1` and `BLK2` hold 3 x 3 and 9 x 9 blocks of cells. `FMRF` says where each far
  record's points go in the 3 x 3 block, so that change slides too.
- Memory for all of it is counted as if every cell were different. Over 40 MiB, the cook
  refuses.

## 7. Bad files

`Shard::parse`, `Tables::new`, `Decoder::decode` and `check_page` never panic and never
read outside their input. Call `check_page` once on each decoded page before upload: a
bug in the cook would be hashed too.
