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

The header also names the commit of the cook that wrote the file, and says if that cook had
other changes; `cook check` prints it. 0 means a file from before this was added.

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
| `GRAD` | `GradeTable` | 131072 | final colours, read when near |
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
| `FELD` | bytes | 1 | fields of plants; not `REQUIRED` |
| `GRND` | `Ground` | 64 | picture of the ground; not `REQUIRED` |
| `SOLI` | bytes | 1 | what is solid: tables; not `REQUIRED` |
| `GEOM` | bytes | 1 | page segments, coarse first |
| `TEXD` | bytes | 1 | tile segments, coarse first |
| `SOLD` | bytes | 1 | what is solid: pages; not `REQUIRED` |

**Two parts.** `GRUP`, `EDGE`, `PTAB` and `SEGS` are each cut in two. Part 0 has tiers 5
and up, which is all a cell more than 500 m away needs; part 1 has the rest. Numbering
runs on from part 0 into part 1. A far cell keeps only the root and part 0.

## 2. The detail tree

- A **cluster** is up to 64 points and 96 triangles of one material and one space.
- A **group** is a set of clusters that appear, move and go together. It has one morph
  weight `w`. This is the unit of detail.
- A **page** is 16,384 bytes. This is the unit of memory. In the zone's own shape one
  group is one page at tiers 0 to 3 and up to 16 pages at coarse ones. Small models share
  pages, so a page can hold several groups. Such a page's sphere is zero: go by its
  groups.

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
- `Model::top` is the model's last group. The zone's becomes the far record; another
  model's stays for good. A model is drawn only when its top group can be.
- Small things that shrink to nothing have no coarser form to lead to them. They are
  listed as children of a coarser group close by, so walking down from the roots finds
  every group. If none was close, the group is a root.
- `PINNED` groups are needed beyond 16 km. Load them with the world, never drop them.

### Far shapes

- From the 2 m step on, separate things that are close together join into one surface.
- A zone's shape gets about one triangle for every two pixels it covers when it is first
  seen at a step: 160,000 / error², with the error in metres. To get there, a step may
  stray up to 3 times past its error, and the last one 12 times.
- So `own_error` may be larger than `error` there. `error` says when the coarser form takes
  over, and nothing else. `own_error` says how far the shape really is from the source.
- Leaves have groups of their own, with the flag `LEAVES`: loose ones, and those joined
  into one mesh far away. Only the last two groups of a model and the last of a zone hold
  both leaves and other things.
- The last form of a model or a zone is never removed. Only what is smaller than the
  error can vanish.
- The zone's last group holds at most 192 KiB before packing. If the 16 m step leaves
  more, a further step halves what is there, and **each halving doubles the last error**:
  32 m, then 64 m. Too many triangles in merged copies are the usual reason.
- A model whose last form is too large for one group goes on in ordinary steps, up to the
  16 m one, and its copies merge that much further away.
- A model's last form is made simpler once more before its copies merge, if that keeps it
  within its error, or strays at most 3 times past it.
- A mesh with `leaves` is one crown, and always a model, even if it stands only once. Its
  last form may be a solid shell round the leaves; if none fits, the cook says why by name.
  With 1 to 14 triangles `each` the leaves follow the author's steps. With up to 80, or with
  `{each: 0, steps: []}` for islands of any size, they keep their geometry up close.
- A static thing with `far: none` that stands only once is a model too, lit where it
  stands. Over 10 m from its middle to its corners it stays whole and shrinks away from 470
  to 500 m, measured to its own origin; smaller ones thin out one by one.
- The author may say where things with `far: none` leave: `gone`, and `thin`, from where they
  thin out (0.35 of `gone`, and 0.8 at most). They end up in `InstanceRun`. Such blocks go one
  by one too, whatever their size. Those that stand on open ground leave it their colour. The
  cook warns of each kind that is over 12 pixels wide when it leaves, unless the space's
  `mist` hides nine tenths of it there. It takes `mist` for even: twice as far, twice as thick.
  What glows counts as seen through any mist, if its material is a standard one.
- What leaves has no steps past that: the last one begins about where its smallest copy is gone.
- What leaves far away hangs from a group that is coarser still, and there are few of those:
  past 2 km only some dozens of batches in a zone.

### How much colour counts

Up to the step of 1/4 m nothing here applies: only where the light is baked and copies have
become part of the zone's shape. There, triangles that cover less than 8 square pixels on
average, at the distance their step begins, are smaller than what anyone can make out. So a
group with more of them than that lets colour, light and normals count for less, down to a
tenth, until few enough are left. Shape counts in full, mean colours stay, and so do strong
edges between colours.

### Borders between cells

Neighbours are cooked apart and drawn at different steps, so nothing may open between
them. Two squares are lines the cook keeps to: the cell's border at 281.25 m, and at
250 m the line where the land ends and the road ring begins.

- An edge that lies on a line stays on it. Its points may only slide along it, and the
  corners of the square stay where they are. This holds for every edge on the line, also
  that of a wall which is joined to something on both sides.
- Up to 2 m beside the 250 m line, at any height, a point may only slide to a place that is as
  near to the same line, and from an open edge only along that edge. Else the foot of a wall
  could run far along the line or rise to the wall's top, and the wall would lean in under the
  land or be gone. This counts in steps of 1 m and more, and for the far record as long as it
  keeps that line.
- What a zone draws covers each line from end to end, at every step. Heights may change
  within the step's error, so the ground should run level across the border.
- `cook check` also tests that the two sides meet in height, at every step. At 250 m the
  land and the ring do, or who looks level across the line from the lower side sees a face
  there: at most 1.5 m away, or up to 12 m behind the line if it is steep. Backs count only
  where they are drawn. At 281.25 m each step meets the finest shape in the same way. Open
  may be a sixteenth of the step's error, or 5 cm if that is more. Two surfaces that share
  their edge points pass; two that only touch don't. Where the ground of a side reaches the
  line, a wall that touches it there and goes on above and below doesn't count as that
  side's end. The camera stands above the whole zone, so the finest steps already draw
  shapes with up to about half a metre of error near the line.
  At 281.25 m a thing up to 0.2 m high, such as a kerb, may be gone if the ground under it
  meets. Nothing taller should cross that line.
  What is reported is what a step opens past the finest shape, with that one's own opening
  beside it, at the three highest places of each step.
- The far record has few points. It holds one unbroken path along each side. If that is
  still too much it gives up the 250 m line, never the border. It never does so for the sake
  of a peak: `cook check` refuses a zone that is open there. A zone whose border needs
  more is refused, with the number of points on each side.
- **It keeps the skyline.** The highest place of each 60 m square may be a tenth of its height
  away from the far record, or 16 m if that is more; any other place 36 m. Where simplifying
  goes past that, the worst places are held and it is done again, up to 24 times for each way
  of joining. The best result counts.

### What the streamer allows

The limits are the streamer's own constants (`stream::meta`). The cook builds its groups
to fit them, then opens each finished file with the streamer's own code. A file that it
refuses is never written.

- A group has at most 16 pages, 32 finer groups and 8 coarser ones, and its error is at
  most 0.75 of each coarser group's.
- A batch counts as a finer group of the last group of every model it places. So a model
  with very many copies is written as several models of the same shape, one for each area.
- The cook stops at 10 finer groups under a model's last group, which leaves places for its
  batches. A model of at most 16 copies that leaves early may have 28: loose thin pieces, like
  neon tubes, go heap by heap, and each heap takes a place there. Waiting for fewer would take
  steps far past where the model is gone.
- A group that vanishes, or a batch that fades, must have a coarser group of the zone
  round it that reaches further. So such a batch never reaches past about half of what
  the zone's last group does. Larger movers are in the world file.
- Some far groups have wider spheres than their shape needs, so that every model and every
  fading batch has such a group.
- Where those groups have no places left, the zone gets holders: groups of one triangle with
  all three corners in one place, which draws nothing. A holder takes one place in a coarser
  group and has places of its own for others to hang from.
- The zone's last group may be 36 m wrong at most, or 72 m in a world of up to 9 x 9
  cells. `cook check` warns about the second case.

The page's own tables are of a fixed size too. The cook and `cook check` warn, by name, when
a zone takes more than its share of one: models, movers, pages of models, those seen from
2 km, words of textures and of field maps. The shares are in `crates/cook/src/tables.rs`.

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
- **Flags.** `VERTEX_COLOR` on a material means its shader reads the author's own point
  colour. `NO_FOG` means the engine leaves its result alone. `LOOSE` on a cluster means
  leaves: each is a closed piece of its own, and one that a coarser level leaves out
  shrinks to its middle while those that stay grow.
- **Leaves that all scale alike:** then bits 8 to 15 of a `LOOSE` cluster's flags give the
  points of each leaf (at least 3), and bits 16 to 31 how much wider those that stay get,
  x 4096. The page lets their area change evenly, not their width: a crown keeps its cover
  while it changes. 0 in bits 8 to 15 means the plain way, as in older files.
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
- `Instance::light` is how much sun and sky reach that spot. It multiplies the points'
  own, which know only the model's shade on itself.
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
- A page segment holds up to 4 pages of one tier, so that a picture on a slow line waits for
  little that it doesn't need. Older files hold up to 16, and readers must take both. `cook
  repack` turns the old into the new, byte for byte as the cook would. Files grow by about
  1% with it. `cook repack <in> <out> alone` gives every page and tile a segment of its own,
  so that one page can be unpacked without its neighbours. Those grow by about 6%. Pages keep their order: coarse tiers first, in a tier the
  zone's own shape before its models, and by place within each. A group's pages lie side by
  side. So one request can fetch many.
- `GEOM`, `TEXD` and `SOLD` are the last three chunks. Everything before them is needed to
  open a zone, and can be loaded alone from the front of a file.
- Tile segments hold up to 16 tiles. Tails come first, then small mips to large.

## 6. The picture of the ground

From 3 km away a zone's shape has too few points to hold the colours of fields and paths.
So a zone may have one picture of its ground from above, and each point says how much it
is ground. Zone authors do nothing for it. A zone without a `GRND` chunk has no picture.

**The picture** is a texture of the zone's own, which no material uses: sRGB, one layer,
mips of 240, 120 and 60 texels. That is 4 + 1 + 1 tiles, 96 KiB. It holds the baked colour
of the ground alone, without light. It covers one cell: `u = x / 562.5 + 0.5`, and `v` the
same from `z`, in zone metres. Where there is no ground it repeats the ground nearby.

**The weight** says how much a point is ground, 0 to 1. It is in the point's word 4, as `u`:

- In a cluster with the material `BAKED` and without `HAS_UV`, `u` read the usual way
  (`uv_offset` + stored x 2^-`uv_log2`) is the weight. In older files it is 0.
- In a far record it is stored / 65535, so give the clusters made of one a `uv_log2` of 16.
  In a block of cells it is 0.
- It morphs like every `u`, and averages like colour when points become one. So a house
  that melts into a field keeps its share of the point's own colour.

**What counts as ground:** the upward side of a wide surface that has no other wide surface
above or below it, in any space. Less than 0.6 m apart counts as one. It fades out on
slopes from 45 to 60 degrees, and beside places that don't count. Still water that ends all
round at a shore may have its bed below it. A zone where less than a tenth of the land inside
the road ring counts has no picture.

**Ground that lights itself**, like water that is a mirror, has no colour apart from its
light. The picture holds what it looks like divided by the record's `light`.

**For the renderer.** Only in the baked look, with `d` the metres from the eye to the pixel
and the bands from `GROUND_BANDS`:

```text
s      = weight * smoothstep(3000, 4000, d) * eased
ground = mix(mix(mip 240, mip 120, smoothstep(9000, 12000, d)),
             mip 60, smoothstep(18000, 23000, d))
colour = mix(point's colour, ground, s)
in an UNLIT cluster, before exposure:
seen   = mix(point's colour * glow, ground * light, s)
```

- Take `x` and `z` from the morphed position, so both sides of a change agree. At most two
  mips are ever needed at one distance. Light, glow and fog stay the point's own.
- `eased` goes from 0 to 1 in 0.4 s after the first mip arrives, and stays 1 if it came
  before 4 km. While a mip is missing, use the next smaller one, as `ws_tile` does.
- A far record that slides into its block of 3 x 3 cells also multiplies `s` by its own
  weight `w`: a block can't use the picture, so it must be gone by then.
- `ZoneRow.box_min.w` and `box_max.w` are free for the texture's number + 1, and for `eased`.
- With no `GRND` chunk, `s` is 0.
- Known: where the picture ends, at 16 to 18 km, a far record's own colours are close to it
  (means within 5 of 255 in the village and Glowfen). A block of 3 x 3 cells keeps the colour
  and light of only some points, so Glowfen's lake is gone in it. Blocks start at about 48 km.

**For the streamer.** The clusters that wear the picture are baked, and no material names it.
So list its three mips, one block each, on the zone's coarsest groups. Each mip may be let go
beyond the end of its band, 12 km for 240 and 23 km for 120, and the last ones stay as long
as the zone's top group does. Before they go, `eased` runs back to 0 in 0.4 s. Ask for each
early enough to be there where its band begins on the way in.

## 7. The world file

A 128-byte header, up to 16 KiB of root, then the chunks listed in `world.rs`. Cell (x, z)
is number `(z + 40) * 81 + (x + 40)`.

- `cook world <layout.json> <out.wsworld>` makes it. The layout is `half` (cells from
  the middle to the edge), `seed`, `shards` (files beside it), and either `fixed`
  (x, z, shard) with the rest shuffled, or all `cells` (`shard`, `turn`, `height`).
- `CELL` gives each cell a shard, quarter turns, a height and its real bounds.
- `FARR` holds far records. Copies of a zone may share one here; in memory every cell has
  its own.
- A far record's triangle is three 8-bit point numbers, a space (6 bits), and the flags
  flat (bit 30) and unlit (bit 31). A block's is three 10-bit numbers and the flags.
- `BLK1` and `BLK2` hold 3 x 3 and 9 x 9 blocks of cells, in metres from the middle of
  their middle cell, turned and lifted already. Block b covers cells 3b to 3b + 2 each
  way, counted from the corner.
- `FMRF` gives, for each point of a far record, the point of the same record it goes to.
  Those that are left are the zone's part of its 3 x 3 block, rounded to that block's
  grid, so that change slides too. 9 x 9 blocks are for the first picture only.
- `BMOV` and `BLIT` are in the zone's own metres: apply the cell's turn and height. A
  cell has at most 4 movers, 8 m or more across, and 16 lights.
- Memory for all of it is counted as if every cell were different. Over 40 MiB, the cook
  refuses.

## 8. Fields of plants

`FELD` is one chunk with everything about a zone's fields, laid out by
`crates/format/src/field.rs`. A zone without fields has none, and older readers skip it.

```text
0     32   FieldsHeader         version, fields, shapes, pages
.     128n FieldRow             one a field
.     24n  ShapeRow             shape x step of detail, finest step first
.     8n   FieldBlock           the pages' bytes, then those of each field's map
.     .    the blocks, one zstd frame each
```

- **Pages** are ordinary geometry pages, each followed by its near page. They are counted
  from 0 inside the chunk, and are in no page table or segment.
- **A map** has 8 bytes a sample: height u16, density u8, tall u8, tint 3 x u8 linear, and
  sun and sky in 4 bits each. It is stored as eight planes of bytes, each byte as its
  difference from the sample before it in the row. The height's difference is taken as a
  u16, low byte in the first plane.
- **Places** are whole numbers, 2^32 to a tile of 8 m, so the cook and every graphics card
  agree on them to the bit. Plant `i` stands at `start + i * a` with a little disorder,
  where the two `a` are those of the R2 sequence. That spreads any first part evenly.
- `Fields::parse` checks the numbers of each row, `unpack_pages` runs `check_page` on every
  page, and both check each count against what it counts.

## 9. What is solid

Two optional chunks say what a camera with noclip off can't fly through. Walking and
climbing will use the same ones. `crates/format/src/solid.rs` has the layout,
`crates/cook/src/solid.rs` says what counts as solid, and `crates/touch` finds the hits.
A zone without them still loads, and nothing in it is solid.

```text
SOLI  0     32   SolidHead        version, pages, shapes, needs, error in metres
      .     64n  SolidPage        box, offset in SOLD, stored bytes, hash, kind, needs
      .     40n  SolidShape       a model or a part of one: box, page, leaves, boxes
      .     4n   u32              needs: the pages with the shapes of a page's copies
SOLD  .     .    the pages, one zstd frame each, checked by the hash in their record
```

A page unpacks to at most 16 KiB, with the boxes that `Solid::unpack` adds:

```text
0     32   PageHead         kind, points, count, boxes, origin, step
.     6n   3 x u16          points, `origin + step * u16`          land and shapes
.     6n   3 x u16          triangles, front counter-clockwise     land and shapes
.     1n   u8               kind of surface; bit 7: from both sides
.     52n  Copy             3 rows of 4 f32, and a shape's number  copies
.     12n  Box16            not in the file: made by `Solid::unpack`
```

- **Packed.** Before zstd, points become the difference from the point before, and a corner
  how far it is below the next new point: 0 for one that wasn't used yet. Then points,
  triangles and copies are stored byte by byte: the first byte of every record, then the
  second. `filter` does that and `Solid::unpack` undoes it.
- **Kinds of page.** 0 is land, triangles where they stand. 1 is shapes, triangles of
  models round their own origin. 2 is copies, which say where models stand. A copy of a
  model that takes several shapes has one record for each.
- **The tree.** Triangles come in leaves of 8, the last one filled up with triangles whose
  corners are all 0, and copies in leaves of 2. Over `n` leaves stands a full binary tree
  as wide as the next power of two: box 1 is the root, boxes `2i` and `2i + 1` are inside
  box `i`, and box 0 isn't used. A page has at most 128 leaves.
- **One side.** A triangle stops what comes at its front. What is behind it can leave,
  unless bit 7 is set. So nothing is ever locked into a rock.
- **Any page may be missing.** Then nothing in it is solid, and the page says so.
- **Limits.** 8,192 pages, 512 KiB of tables, 32 needs for a page of copies.

## 10. Bad files

`Shard::parse`, `Tables::new`, `Decoder::decode` and `check_page` never panic and never
read outside their input. Call `check_page` once on each decoded page before upload: a
bug in the cook would be hashed too.

## 11. The proof

`cook check <file.wshard>` and `crates/cook/tests/cracks.rs` follow every triangle of the
finest level through random cuts, moving cameras and every order of loading. What is
drawn must be exactly those triangles, each once, with its points where the cut puts
them. Points that were one at the finest level must be in one place in every cut.

The first cuts are no random ones: everything at its finest, each step by itself, and the
far record alone. Each cut is also checked for the outlines: a line that the finest level
covers from end to end must be covered in every cut.

Each triangle is also followed to what it becomes, and may not end up further away than
its step allows: 1 time the error up to the 0.125 m step, 3 times up to the 4 m step and
12 times after that, or 5 times for leaves. Two grid steps and 2% are added for rounding.

`crates/cook/tests/bad_files.rs` damages files in thousands of ways, makes every hash
right again, and reads them to the end.

**What "no crack" covers.** It holds within the zone's own shape, and among the copies of
one batch. Copies of different batches that only touch were never one surface: each has
its own detail, and they join the zone's shape at different distances.

- A thin slit can open between two such copies. Each stays within its groups' errors, so
  the slit is at most the two errors together: about two pixels.
- In a dark wall a slit can show bright sky, so **let separate wall panels overlap a
  little**. The report names the models that share the most corners across batches.
- `separate_copies_that_touch` in `cracks.rs` measures it, on walls made of panels.

A piece can fold flat onto its neighbour while that neighbour is still moving. Nothing
drawn uses the folded points any more, so they go wherever the pieces they were joined
to go. If those disagree it is a crack, and if what folded was not flat, its triangles
are missing from the picture, which is one too.
