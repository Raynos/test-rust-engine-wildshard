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
other changes; `cook check` prints it. 0 means a file from before this was added. The bits behind that
say which switches the cook had, such as `rounded`: `bits` in `crates/cook/src/compare.rs`. `cook compare`
refuses two files cooked with different ones.

`root_hash` covers the root, with the hash field itself zero. Each chunk entry holds the
hash of its chunk, and each segment entry the hash of its segment. So one hash of 32
bytes, kept in the world file, vouches for every byte.

A reader refuses another `major` version, and a chunk it doesn't know that is marked
`REQUIRED`. An empty chunk is left out of the file.

| Tag | Record | Bytes | Holds |
| --- | --- | ---: | --- |
| `WRLD` | `FarRecord` | 4096 | the zone's far shape |
| `SPAC` | `Space` | 256 | sun, sky, fog and its colour to the sun, or with a power under 0 a veil over what is painted; starts with `ZoneRow` |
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
| `PLAC` | `Placed` | 16 | pictures read by place; not `REQUIRED` |
| `TBOX` | `TileBox` | 12 | where their tiles are read; not `REQUIRED` |
| `SOLI` | bytes | 1 | what is solid: tables; not `REQUIRED` |
| `GEOM` | bytes | 1 | page segments, coarse first |
| `TEXD` | bytes | 1 | tile segments, coarse first |
| `SOLD` | bytes | 1 | what is solid: pages; not `REQUIRED` |

**Two parts.** `GRUP`, `EDGE`, `PTAB` and `SEGS` are each cut in two. Part 0 has tiers 5
and up, which is all a cell more than 500 m away needs; part 1 has the rest. Numbering
runs on from part 0 into part 1. A far cell keeps only the root and part 0.

**How rough the painted look is** stands in bits 9 to 13 of `Cluster::flags`: 0 for 0.9, as it always was, 31 for no highlight
at all, else so many 16ths. So these bits mean different things on solid clusters and on loose leaves: those have their points
per leaf in bits 8 to 13, and bit 14 for the finish, matt or not. Clusters that differ in it never merge. It comes from the
shader's text, `const ws_matt_NAME = 31u;`. In the page it goes on in bits 24 to 26, 30 and 31 of `SeenRow::bits`, the last
that were free there. The names stand in `crates/format/src/far.rs` and not with `cluster_flags`, since `types.rs` counts for
the fingerprint of all tables: `MADE_BY` in `crates/client/build.rs`.

**What ends with its own look.** Bit 5 of `ShaderFunction::flags`, from the shader's text, `const ws_ends_NAME = 1u;`. The page
puts it into bit 24 of the material's word, and `cull`, `cover` and `trunks` read it there and clear it: past `blend.x` nothing
of such a thing is drawn. A page that doesn't know the bit shows it as before, and so does Low graphics, where all is painted.

**The fog's height and reach** lie in the first two of `Space.reserved`: metres over y 0 to which it stands, and the
share of it, 0 to 1, that also lies on what stands past the zone's border, seen from inside. 0 is as it was before either
existed: it ends with the zone's highest thing, and with its border.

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

### What a coarser step has to keep

A step may be coarser, but it has no holes that the author didn't make. An error is 1.7 pixels at 1,964 rows, and an
error of 1 m begins to be drawn 1,000.5 m away.

- **Up to 500 m** whatever is narrower than four errors keeps its width: at least 0.6 of what it showed from each side,
  0.9 if it lies flat, as floors, bridges and stairs do, and 0.98 if it is a board on a slope of up to 53 degrees, as in a
  roof. A side lower than half a pixel may close.
- **From 500 m on** only what is at least two pixels wide is looked after. If such a step begins nearer, what it lets go
  is under a pixel wide there. It leaves in the slow transition, like everything else.
- **A strip keeps its thickness:** it may lose half a pixel of it up to 62 m, then a whole one.
- **A ring stays closed.** Each narrow thing is drawn from nine sides, before and after, and where one would see a gap its
  points stay. A gap counts in what is half a pixel wide up to 250 m, one pixel up to 500 m, two from there on.
- **Small plants in crowds** are outside these rules from 60 m on: shapes up to 2 m high with 500 copies or more, counted
  by name over all their shapes. The cook prints which they are.
- **Hanging vines in crowds** (`hangVine`, taller than 2 m) lose the beads on their strands where those reach out by less
  than half a pixel. Strands and bulbs stay at every distance.
- **Bushes of cards.** No loose card can get simpler. So where over 80% of a shape is loose cut-out cards, half of them go
  at each step from 125 m on, and the others grow by as much. They may stray as far as leaves do, and the cook prints each
  model that needs it.
- **Long edges of large faces are cut** where the face is over 1 m wide, whether the thing throws shade or not, since
  light is kept at corners only.
- **Boards** keep both faces, **ridges** their height.
- **Light:** up to 4 km a group waits for a larger step if its light would jump by more than 8 of 255.

`cook thin` counts what is slim and broken at each step, `cook check` finds cracks, and `cook levels` writes every step
as plain numbers.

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
  At 250 m, where both sides are in the file, heights only say where to look. The check then
  looks across each such place from the lower side, in 9 directions from 4 distances up to
  10 m. It is open if a ray gets under the ground there: it meets the back of a face, or
  nothing with ground above it. A front that it meets more than 12 m behind the line closes
  it only if the finest shape shows the same there. The finest shape is looked at too.
  What is reported is what a step opens past the finest shape, with that one's own opening
  beside it, at the three highest places of each step, and from which height up.
  `cook border <file.wshard>` runs only this and the steps by themselves, in about a minute.
- **Where a line still opens, `cook <in> <out> shut` holds it.** The two sides get simpler in groups of their own, so
  either may be off by the step's error, and which way depends on everything else that was grouped. After a cook the
  proof looks for gaps. Up to 12 m past each of them, the places of the finest outline that matter more than 1/64 of the
  error, or 2.5 cm if that is more, stay on both sides, and the zone is cooked again: up to four times. Holding the
  whole of both lines instead would cost about 5% more triangles at 2 m of error and 40% at 8 m
  ([rim.rs](../crates/cook/src/rim.rs)). What the pack itself leaves open stays open.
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
a zone takes more than its share of one: see `ZoneHead::needs` below. The page, the cook and the
authors' `limits.ts` go by one list, `crates/format/src/limits.rs`.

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
  colour. `NO_FOG` means the engine leaves its result alone. `NEVER_PAINTED`: it wears its shader in
  Low graphics too, where solid things are painted instead. `MEANWHILE`: until its shader is ready,
  nothing of it stands there, or all of it without holes. `LOOSE` on a cluster means
  leaves: each is a closed piece of its own, and one that a coarser level leaves out
  shrinks to its middle while those that stay grow.
- **Leaves that all scale alike:** then bits 8 to 14 of a `LOOSE` cluster's flags give the
  points of each leaf (3 to 127), and bits 16 to 31 how much wider those that stay get,
  x 4096. The page lets their area change evenly, not their width: a crown keeps its cover
  while it changes. 0 in bits 8 to 14 means the plain way, as in older files.
- **No shadow:** bit 15 (`NO_SHADOW`) of any cluster's flags means that the thing throws no shadow, at every distance
  and also as a plant of a field. The page leaves it out of its picture of what the sun sees. It comes from
  `casts: false` in the pack, see below. Older files never set it: there everything throws one.
- **Balls hold what they are for,** since the page never draws what is outside. A cluster's holds each of its points and
  where that goes. A model's holds all of its points and its groups' spheres, that of a page of copies each copy's model
  sphere. The cook writes no file that breaks this, and `cook check` finds it.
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
- `thin_from` with a `gone_at` of 0 (`batch::starts`): these copies stand in from afar for something that thins out. Nearer than
  that they aren't drawn, as long as the thing itself is wholly there. An older page draws them at every distance.
- `InstanceRun::flags`, times 2 m (`batch::SHOWN`): nearer than that the model's own shader hides all of it (a tree's coarser crown
  inside its full one), so a copy that lies wholly nearer isn't drawn at all. 0, as in every older file: always drawn.
  The sun's shadow picture draws it all the same: it may be the one that throws the shadow.
  A model whose painted steps can show nearer than zones' own shaders end must have 0, since no shader hides those.
  `cook shown OLD NEW SHADER=NUMBER` writes it into a finished file and changes nothing else.
- A shape that throws no shade and stands exactly where others leave, which together have much the same size, has
  their light, each counted by how much of it is seen from around. Else it would lie in their shade. The cook warns
  if the mean light of any such kind changes by over 6 of 255 when it takes over.
- The plain trunk of a tree is much slimmer than the full one with its branches. It counts as its stand-in if it lies
  within its box and is as high to 5%.
- `Instance::light` is how much sun and sky reach that spot, measured just above the top. It multiplies the points'
  own, which know only the model's shade on itself. If no light at all comes there, the top lies inside something, and
  the copy has the mean light on its faces. This is so in every zone, not only where one asks for it: files cooked
  before 1a2a3e6 have such copies black, so the same pack gives other bytes since then.
- **Puffs.** Smoke, flames and mist are often squares folded to a line, which only their shader opens. The cook drops
  triangles without area, but not those of a puff: a material that blends or adds, whose shader moves points, and whose
  triangles are all closed at rest (area under 1/10,000 of the square of `max_offset`). They stay as they are, with their
  near data, up to the first painted step, and end there. One that is folded to next to nothing closes for good on the
  way there: the shortest side of each of its triangles goes to one point. Two corners in one place must differ in `uv` or `extra` that the
  shader reads; if they don't, the report names the material.
- **Corners inside something.** Where a corner lies in a post or under a rib, no light comes to it, and it would darken
  the whole face. In a space with `faceLight: true` the light of corners isn't that at the corner alone: it is what
  gives the faces around them the light that reaches them, as closely as least squares get. No point is added for it,
  and the edges of shadows stay blurred, on open ground sometimes more so. The report says how many large faces are
  still off. It is off unless a zone asks for it: hold the zone against its room first, with `cook light` and pictures.
- **Where the sun's shade is asked for.** 2 cm in front of a point, and further out if the pack's
  `sun.offset { normal, along }` says so: `max(0.02, normal)` metres along the point's normal, then `along` metres
  towards the sun. That is what `normalBias` and `bias` of a room's shadow picture do: what stands nearer throws no
  shade there, such as a beam on its own wall. The sky's light always starts at 2 cm.
- **`casts: false`** on copies or on a field is a three.js mesh whose `castShadow` is false: the sun shines through it, in
  the baked light too. The sky's light doesn't, since a room has none of it to compare with. This is about what one
  sees; `shade: false` is about the bake alone, for shapes that stand in for others, and leaves out both sun and sky.
  A zone has to say it. Without it nothing changes, not a byte.
- **`takesShade: false`** on a material gives all that wears it the whole sun, wherever it stands. The sky's light stays
  as it is, and it still throws shade. In a space without a sun nothing changes.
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

**Pictures that are read by place.** The light in a room is a picture whose texels belong to places in the zone, not to a
surface. A zone says so with `placed(texture, { reach, squares, missing })` in the SDK: for each square of texels the box in
whose places a shader reads them, and how many metres from a surface it asks at most. Such a picture has its full size
alone, since a smaller one would mix places that lie side by side on the picture and nowhere else. The file has two more
tables for it, neither of them `REQUIRED`: `PLAC` (`Placed`, 16 bytes: texture, reach, the first of its boxes, and what a
lookup gives until its tile is there, four numbers of 7 bits) and `TBOX` (`TileBox`, 12 bytes: the box of each tile, in
whole metres, rounded outwards; a tile that nothing reads has its lowest corner above its highest). A group then lists the
tiles whose box, grown by the reach, touches the ball round one of its clusters, for as far as the group itself is seen.
It lists them 16 in a row, counted from the picture's first tile, so a zone should lay its texels so that what lies in one
such row lies together in the zone too: one by one, a group that sees far would need more places than its list has. What a model wears its batches list, each for the place where it stands. Clusters with the baked look read
none. A reader that doesn't know the tables loads the whole picture for every group. `crates/cook/tests/placed.rs` asks at
random points whether the tile they read is listed.

**Pictures of numbers.** A picture may hold heights or distances and not colours. Blocks of ASTC mix up
what lies side by side: on Brasscap's roads 5 % of the heights were 8 m or more off before any packing, and
the shader paints no road from 8 m on. So a zone can mark such a picture as **exact** (`exact(texture)`
in the SDK, `exact: true` in the pack, left out otherwise). It has one channel, the same in red, green
and blue, 255 in the fourth, no sRGB and one layer; the cook refuses any other.

- `Texture::form` is 1. Its tiles have the same size, gutter, mips and tails, but a byte a texel: 16,384 bytes
  as well. Mips are rounded to whole steps of 255.
- `ws_tex` gives the number as red, green and blue alike, and 1 as the fourth, so a shader reads it as before.
- On the card these tiles have a pool of their own (r8unorm, 256 tiles, 4 MiB, and 256 more whenever it is full, up to 1,024), since one texture can't hold both
  forms. It is made when the first such tile comes; a world without one takes nothing for it. The streamer knows nothing of it: a tile gets its slot as always, and the page keeps a list of
  which slot has which place in that pool. If all places are taken, a smaller mip stands in, and the report counts it
  (`numbers_lost`).
- One number a picture. What changes at a hard edge or is a place in metres needs it; how much moss lies
  somewhere doesn't.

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

> For zones of either form, also mixed, as long as the page draws pages. A zone in the new form has 0 for
> `pinned_pages` and `page_count`. The world file of section 13 is for a page that draws packs.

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

What a shader bends isn't solid, but for the pieces that it leaves where they are in every copy: a deck in one
shape with its sail. What grows (plant, crown, moss, reed, bough and the like, by its material's name) isn't solid even
then, except where it lies on a floor to which the author gave a collider. Moss on a roof and cushions on a slope else
made pits that nobody got out of.

`cargo run --release -p cook --example solid -- zone.wspack zone.solid` makes only what is solid, in one or two minutes, and
`tools/ways/ways.sh` takes such a file in place of a zone: look at the ways on foot before the long part of a cook.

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
.     1n   u8               kind of surface; bit 7: from both sides; bit 6: holds only
.                           whoever is on foot, from its front, and never pushes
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

**Light.** `cook light <in.wspack> <its shard> [one face in how many [x y z metres]]` holds the light in a finished
file against the light that rays find at 15 places on each face of 0.1 m2 and more. It prints square metres off by over
20 of 255, for each material:

- sunny faces with a corner in the shade: over 80% of the face stands in the sun, but one corner lies under a beam or a
  rib and darkens it. The report also says how many such faces over 1 m2 there are;
- faces with the edge of a sun shadow on them. There it is only blurred;
- faces evenly in the sun or in its shade with too little or too much of it;
- the same for the sky's light. Too little mostly means corners that lie inside something.

A shader that finishes its own light (`lit` 1) and never reads `p.sky` shows no sky light, however wrong it is. That
isn't counted, and the report says on how many square metres. The same holds for the sun.

Only the zone's own shape counts. With a place and a distance, copies count too, and the worst faces are listed.
Leaves are listed as wrong there, though they take their light in their own way. It is a yardstick and refuses nothing:
compare a new file with the one before it.

## 12. Zone files: the new form

> Since 2026-12-22. `cook renew <old.wshard> <new.wshard>` writes one from a finished file and
> compares the two, point by point, so the proof of section 11 holds for both. Sections 1 to 11
> describe the files of version 2, which stay readable until every zone is in the new form. The
> code is [zone.rs](../crates/format/src/zone.rs), [group.rs](../crates/format/src/group.rs) and
> [batch.rs](../crates/format/src/batch.rs); the writer is
> [renew.rs](../crates/cook/src/renew.rs). Why it is so: section 8 of
> [big-size-opus.md](research/big-size-opus.md).

### The file

```text
0      256  ZoneHead     same magic, version 3: an old reader refuses it by its version
256    48n  Part table   head + table = the root, at most 16 KiB
.      .    parts        without gaps, in table order
```

Fetch the first 16 KiB, always. They hold the root, and `Front::parse` checks it against its own
hash; the world file vouches for that hash. Then each part can be fetched, checked and opened by
itself, with `Front::unpack`. A release still puts `name.tables` beside it: the lists that a page would
otherwise work out by itself ([links.rs](../crates/client/src/links.rs)), bound to the file by its hash.

| Order | Part | Holds |
| ---: | --- | --- |
| 1 | `LOOK` | far shape, first space, picture of the ground: `Look` |
| 2 | `GRUP` 11 to 6 | records of the coarse steps' groups, and their parents |
| 3 | `PACK` 11 to 6 | where their packs lie |
| 4 | `DATA` 11 to 6 | those packs |
| 5 | `TABL` | all tables that drawing needs |
| 6 | `GRUP` 5 to 0 | records of the fine steps |
| 7 | `PACK` 5 to 0, tiles, solid pages | where those packs lie |
| 8 | `PAGE`, `MORE`, `FELD` | how pages are made (below); what only the game needs; fields of plants |
| 9 | `DATA` 5 to 0, tiles, solid pages | those packs |

So parts 1 to 4 are one range: the whole zone from afar. A part whose tag a reader doesn't know is
left alone.

`TABL` and `MORE` are bundles: the number of tables, then tag, bytes a record and number of
records for each, then the records. The records are those of section 1. New is `REAC`, a `Reach`
for each model: the frame of its boxes, and where its copies stand. `EDGE` has only the lists
that `Model::first_root` counts in.

`ZoneHead::needs` says what a zone takes of a seat in the page, before anything else of it is
loaded ([architecture.md](architecture.md), section 7): materials, spaces, lamps, live values,
words about textures, bytes that stay in main memory, fields, shapes and pages of plants, blocks of
field maps (128 x 64 samples, which share their last row and column), own shaders, own skies,
models, shapes of parts of models (one for each page of a model's groups). `cook check` warns past
a ninth of what may be taken of the budget at once, or a quarter for plants and shaders.

### Packs

A group, a group's near part, a texture tile and a page of solid shapes are one **pack** each,
fetched and kept by itself. Packs are numbered through the file: steps 11 to 0, in each step
first its groups and then its near parts, then tiles, then solid pages. A `PACK` part holds, as
columns: length (u16), checksum (u32), way of packing (u8: 4 bits, and the 4 highest of a length
of 20 bits), and where every 256th pack starts
(u32, from the start of its `DATA`). 7 bytes a pack, which is all that a loading worker needs.

- **Checksum:** the first 4 bytes of the BLAKE3 of the pack's number (u32) and its bytes. With the
  number in it, a pack from another place is noticed.
- **No pack is over 1,048,575 bytes**, and nearly all are under 45,000. The largest so far has 66,423.
- **Way of packing:** 0 plain, 1 zstd, 2 a solid page as in section 9, 3 the coder of
  [coder.rs](../crates/format/src/coder.rs), for groups and near parts. A solid page by that coder
  has 3 as its first byte. 4 is a texture tile by
  [picture.rs](../crates/format/src/coder/picture.rs), as below. A reader refuses a number it doesn't know,
  so a new packer is a new number
  and no new format.
- **The coder's tables are in the reader**, not in the file: how often each number occurs, learnt once
  from all zones. New tables or new guesses need a new number as soon as a file with 3 is online; until
  then the files are cooked again. A near part can only be opened with its group's shape. What reading the
  group finds on its way can be kept for that (`Ways`, 8 bytes a point); otherwise the reader walks over it again.
- **5 and 6** are groups and near parts with better guesses and a table of their own
  ([linked.rs](../crates/format/src/coder/linked.rs)), about a tenth smaller than with 3. A group of packing 6
  is written with the coarser groups in view that its slots name, since most of its points are theirs too. No
  other group may lead into such a group, so a reader opens at most those first, and every page needs them
  anyway. `cook renew --linked` writes them, where a group gets at least 2 % smaller by it. With more than 1,024 of the
  coarser points in one place none is looked at.
- **9** is a group of leaves as numbers ([leaves.rs](../crates/format/src/leaves.rs)): where each starts, which way it
  points, how it bends and folds, how long and how broad it is and what it is dyed, 19 bytes a leaf and about 9 once
  zstd is over them. The few shapes that all of them share stand in front. A reader unfolds them into the same points
  and triangles that the other packings open to, to the last bit on every machine, and from there on nothing knows
  the difference. At most 1,024 leaves a group, so that a phone's loader has one in about 5 ms, and never a near part.
  The zone says so with `foliage()`, the cook makes the steps itself
  ([foliage.rs](../crates/cook/src/foliage.rs)): fewer corners from 20 m on, half as many and larger leaves from 80 m, a
  quarter from 160 m. `cook renew` writes them if it gets the zone's pack. A reader from before refuses the number.
  Stems are told the same way, in groups with a bit of their own (4, beside that of their next forms and that of their
  dyes): a tube of 3 to 5 sides round three points, with its foot in 1/512 m, the other two from there in 1/1024 m, how
  thick it is and how its first ring is turned. The zone says so with `stems()`. From 60 m on they are straight, and
  from 120 m on there are half as many, each as thick as two.
- **8** is a group of nothing but rectangles on walls ([panels.rs](../crates/format/src/coder/panels.rs)): panes, sills and
  the sides of boxes. Each has four corners on whole steps of 1/256 m in the frame of its wall, one paint, and the
  shader's numbers, which it only stores where they don't follow from the length of a side. The guesses and the table are
  its own. A reader unfolds them into points and triangles by whole numbers alone, sixteen rectangles a cluster. It is
  never a near part, and nothing coarser takes its place. The zone says so with `panels()`, and has to say when they are
  gone. `cook renew` writes them if it gets the zone's pack. A reader from before refuses the number.
- **10** is a list of copies whose places are whole steps of 1/1024 m ([places.rs](../crates/format/src/places.rs)), so
  each stands at most half a millimetre from where its maker put it. The copies of a run are sorted so that neighbours
  follow each other, and a place is stored as its way from the one before, three bytes for each axis. Turns, sizes,
  ranks, light and tint stay to the bit. It opens to the same list as the older form. Only a zone whose cook is told so
  has it: `cook renew --places`. A list with a copy more than 4 km out stays in the older form.
- **Tiles of packing 4** are pictures with loss. A tile's channels are turned onto axes of their own, cut
  into squares of 4, 8 or 16 texels and those into cosines, rounded to whole steps and packed by the coder.
  The reader makes the ASTC blocks from that ([astc.rs](../crates/format/src/coder/astc.rs)), 16,384 bytes as for
  every other tile. For a card that can't read ASTC it makes BC7 blocks in their place, and turns the ready-made
  tiles of the other packings into BC7 too ([bc7.rs](../crates/format/src/coder/bc7.rs)): as large, and the file
  stays the same. `cook renew` packs them like that if it gets the zone's pack as well: from the source, so
  that nothing is lost twice. Each tile is as small as it can be while it keeps to these rules, and stays as it
  was if it can't:
  - Its error against the source is at most 1 dB above that of the tile before, or 42 dB. Colour counts as much
    as it can be seen. It is never under 28 dB, and a tile that was under it before stays as it was: blocks hold
    some reliefs no better than 23 dB, and what is wrong with them is a pattern that shows from 1.5 m, so even a
    truer tile looks different. No solid texel's colour is more than 48 of 255 off, or 16 more than before.
  - The fourth channel is held to rules of its own, over every texel of the picture, seen or not. Where the
    source is 0 or 255 it is at most 4 off; if it isn't opacity but, say, roughness, as far as before if that
    was more, but no more texels than before turn from clear to solid or back. Anywhere it is at most 24 off, or 8 more than before, and on average at most 1 more than before.

  Cosines ripple beside an edge, so a tile says how near to 0 or 255 opacity is taken for those (`edges`), and
  blocks with such texels keep them exactly. The cook opens every tile of the finished file again and refuses
  the file if one breaks a rule. Transparent black in a source is a picture like any other: only the cook's
  layout says which texels of a tile belong to none. What was learnt for it is in `picture.bin`, by the cook's
  example `pictures`. Readers open a tile alike everywhere, but the cook chooses with logarithms, so two kinds of
  machine may write different tiles from the same picture. A better way of making blocks needs no new number, only new pictures to compare with.
- **Textures** say how their tiles are stored in `Texture::form`. 0 is ASTC 4 x 4 in tiles of
  128 x 128. 1 is a byte a texel in tiles of the same size, for numbers: see section 5.
- **Tiles of packing 7** are those of form 1: zstd of the 16,384 texels as they are. They are never packed in another
  way, not even where that is shorter, so a reader from before this refuses them and doesn't take them for blocks.
  The cook holds every one against its source, texel by texel.

### A group's record

`Record`, 36 bytes, what the streamer sees; as 16-bit differences and packed it is about 23.
Groups lie coarse first and keep their number for good. **Parents** are the coarser groups that
must be loaded before a group is drawn, and stay while it is. For placements that includes the
top groups of the models they place, which may come later in the file.

**The box** (6 x u16, in the frame of the group's model) is what the group draws, at every moment
of its change, and it grows where finer groups stick out too far. That way a plain walk from the
top finds everything, and no finer group is ever wanted without all coarser ones above it:

- A coarser group g is wanted from further away than a finer one k, by
  `room = (error g - error k) x 1000.5 m x q`, since its error is larger.
- So k's box may stick out of g's by `room`. What is past that, the cook adds to g's box.
- It does so for q = 1/16, which is 27 pixels of error. At finer detail there is more room.

`cook renew` checks it for every parent and child. Below 27 pixels a few groups are wanted too
early; they wait for their parents, so the picture is coarser there and never open.

`FINEST` in the flags says that some clusters have nothing finer, so they show at any distance.

### Pages for a renderer that has no packs yet

Until the renderer draws packs, the loader makes today's pages of 16 KiB from them, with
[today.rs](../crates/format/src/zone/today.rs). `Today::open` returns a front that `Shard::parse_front`
reads, with the same numbers of groups and pages as the shard that the zone file was made from.
`Today::needs` says which packs a page wants, and `Today::page` makes it. A page needs its own group
and those that it turns into, each with its near part.

What packs don't say is in the part `PAGE`:

- **For each page that isn't a near page, 10 bytes:** how many groups start on it (0: it goes on with
  the group before), clusters, points, triangles, space, and whether it has a near page.
- **For each group its ball**, 4 x f32, the high halves of all numbers first.
- **For each material** the baked colour as a multiple of the author's, 4 x f16, the last its glow.
  It stands in where a file leaves the baked colour out.

The pages show the same as the old ones, with these differences. All are in the rounding:

- **Places, triangles, both ends of every change, placements, tiles and solid shapes** are the same.
- **Normals, light and colours** are off by no more than the coarser steps of a pack: 1.9 degrees,
  4 and 2 of 255.
- **Every cluster keeps its material, flags, colour, normal, sun and sky at every step.** They are only
  rounded: painted colour by 2 of 255, sun and sky by 4, the share of ground by 2, a normal by 1.9 degrees.
- **At the end of a change** a point looks as the coarser shape does there. In old files a metal loses
  its shine only after the change, with a jump.
- **Where a page would be too full**, its clusters write their texture places in one common frame, and points
  become one that lie in one place and are the same in every value. If that isn't enough, the cook spreads the page's clusters over
  two pages. So a zone file can have a few pages more than the shard that it was made from.

`cook back <zone file> <shard> [old shard]` writes the whole shard that a loader would make, and
compares it with the old one. It also measures how far the light jumps where a group gives way to its
coarser form. `cook check-made` runs the crack proof on such a shard. Places have to be the same to the
bit there. The comparison refuses a file with more than the rounding above in any corner of any triangle,
where it is or where it ends, whatever that value is for ([rounds.rs](../crates/cook/src/rounds.rs)). It
lets four things pass, and counts them: a picture that ends in another place where the coarser form has
none, values for a zone's shader further away than any shader runs, a texture place on a page whose
numbers can't be as fine as its step (1/256 of a picture or twice what the old
page did at most), and an author's colour beside one in its
group that is many times brighter than white, or below 0 (4 of 255 at most).

Then it compares both files as the eye sees them ([sheen.rs](../crates/cook/src/sheen.rs), alone with `cook
check-screen <old shard> <new shard>`): the stored look with highlights, haze and the zone's final colours, from
24 sides. It refuses a file in which two clusters part by more than 3 of 255 where they meet and were the same
before, or in which more than one cluster in twenty is off by over 8 of 255 on the mean. It looks at one
border corner in eight. It doesn't see what a zone's own shaders draw nearer than 160 m.

**No zone ships finished light, and none may until this is cured:** over 24 grounds with 100 lamps each it jumps by
more than 8 of 255 at 121 corners where a group gives way to its coarser form, and no test guards it.
`cook renew --frozen` stores finished light from step 4 on instead. Such files are
smaller and only **nearly** the same: a wall has the light of its front from behind too, a shader finds a
made-up sun at the end of a change, and the share of ground is lost. So the comparison refuses such a file
unless `cook back <new> <out> <old> --frozen` says that it is meant. The check on the screen holds for it too,
and all ten zones failed that: finished light has no highlights, and even matt ground has a dull sheen under a
low sun. So a cluster without it stands out against its neighbour (Village: up to 126 of 255).
In one way finished light is truer than what it stands for. The renderer mixes colour and glow
separately across a triangle and multiplies them at each pixel. Between a dark corner that glows much and a
bright one that doesn't, that makes light which neither corner has: on the big pillar of Signal Dunes 131 of 255
where both corners say 70. Finished light has no glow to mix, so such streaks are gone.

`cook renew --near-first` leaves the baked colour out of steps 0 to 2 where the author gave one. Only a
renderer that never draws such a page without its near page may take such a file. None does so far.

### Numbers of a point

Which parts a cluster has is in its `parts`:

| Bit | Part | Bits | From step |
| ---: | --- | --- | --- |
| 0 | normal | 2 x 8, octahedral, in 63rds | live |
| 1 | sun and sky | 2 x 5 | live |
| 2 | u, v | 2 x 32 at most, in steps of `uv_unit` | live |
| 3 | aim | 16 | all |
| 4 | baked colour, glow | 4 x 6, square roots | live |
| 5 | finished light, share of ground | 4 x 6 | 3 up |
| 6 | author's colour | 4 x 8, square roots over a range | live |
| 7 | extra values | 4 x 10 over a range, 4 x 16 at most | live |

- **Live** parts except the author's colour and the extra values are in the base at every step. Those two
  are in the near part from step 4 on (half a metre), and only for clusters that can be seen from within
  240 m, since no zone's shader runs further away.
- **A near part never repeats a part that its group has.** A reader opens the group first and takes it from
  there. Files made before 24 December 2026 have the u, v of what stands more than once in both.
- **What a coarser step keeps** follows from the baked look, which is taken from 400 m, and from what a zone's own
  shader makes of the points' values from 12 m. Haze can hide from afar that a wall is dark in its middle.
- **Part 5** has three of its numbers in use, for a cluster in the baked look without u, v. The fourth is its
  share of ground. The first two say how much a point is of each look that keeps its picture far away
  (`material_flags::KEEPS`), in 63rds; the third is 0. In a zone without such looks both are 0 and cost nothing, and
  files from before them read the same way. A page has the two as one whole number in v, `a + 64 b`, in 4096ths:
  take them apart before anything is averaged (`far.rs`). A cluster with any such point has `FAR_LOOK` in its flags.
- **An end that no point of the coarser form says right** is a hidden point of its own.
- **The author's colour and the extra values have no end**: a renderer reads a point's own through the whole
  change. What a near page says for an end means nothing.
- With `--frozen` only: live parts are in steps 0 to 3 and in the near part from step 4 on, clusters seen
  only from beyond 240 m name the baked look, and what stands more than once has no finished light.
- **Without an author's colour** the baked one is meant. Extra values that aren't there are 0.
- **Finished light** `v` is `sqrt(v / (1 + v)) x 63`: colour under sun, sky and lamps that stand
  still, and glow, times exposure, before fog. Highlights are left out, since they follow the
  eye. A lamp that pulses counts with its mean.
  It counts every lamp. The renderer adds up only the first 8 in the file that reach a cluster, so
  whoever works a colour back from finished light counts those 8 (`light::SHOWN`), and clusters
  that show other lamps don't share the end of a point. Where a point doesn't move during a
  change, it keeps the light of its 8 until the coarser form comes. So the light may jump there
  if far more than 8 lamps stand together. In Pine Hollow, with 240, the largest jump is 12 of 255
  (online form: 77).
- **Any lamp of a zone may be among the 8**, whatever its number. Until 28 December 2026 the page looked at a
  zone's first 255 only, while the cook always counted all of them. A cluster on the card names its first lamp by its row, in 14
  bits, and the others by how many rows further they are, in 10: `ws_lamp_put` in crates/gpu/src/wgsl/world.wgsl.
  So a lamp stays dark on a cluster only if it is more than 1,023 behind the first one that reaches it. No file changes for this.
- **A cluster's ball picks its lamps.** They are the first 8 whose reach touches it, so with other
  balls other lamps go out. `cook renew` writes a ball that picks the same 8 as the shard's, at every
  place where a copy stands: the middle moves until it does. If none can be written, the comparison
  allows no point to get more than 8 of 255 brighter or darker (`LAMPS_OFF`), and the report counts
  such clusters. Lamps on something that moves aren't looked at.
  The middle is written within the box round the cluster's own points. If they all slide far to one
  side it may lie outside, and no ball will do: then the cluster gets one point more at the middle, the
  last of its points, which no triangle uses.
- **Ranges** belong to the group: lowest and highest of each of the 8 values. Whole numbers stay
  whole.
- **Where even steps would lose small extra values beside large ones**, such as a lamp's light beside a
  flame, that value's range in that group is `[shift, -1 - base]`: the second number is below the first.
  Its numbers are then 16-bit floats in the order of their size: 32,768 + the float's lower 15 bits, or
  minus them for a negative one. `shift` low bits are left out (0 to 6), and `base` is taken off. The cook
  does so where an even step would move any value by more than 1% of itself and more than 0.002, and
  takes the largest shift that keeps every value within that and no worse than even steps.
  `group::extra` reads both kinds.

**Places** are whole numbers of 2^`unit` m from the middle of the model, one unit a cluster. A
point that must stay as fine as a neighbour has it carries up to 16 more bits (`fine`). The cook
rounds places by where a cluster first appears: to an eighth of the error of the group it takes
the place of, never finer than 1/1024 m (`cook <in> <out> rounded`). What lies on the zone's border
stays exactly there, in models too, wherever their copies stand, and nothing else gets onto it. Places that can be drawn side by side keep the finest
unit among them, and two different places never become one.

**Aims** say what a point becomes at the end of its group's change: 4 bits slot, 6 bits cluster,
6 bits point; all ones for a point that stays. A slot names a group and a bank of 63 clusters in
it; slot 15 is the group itself. Aims lead into parents or into the own group and nowhere else.
Clusters **without triangles** at the end of a group hold places that no other point has: what
the zone's top group becomes (the far shape), and where pieces that vanish shrink to.

### Tried and left out

Measured in December 2026 on the ten zones, which had about 250 MB of shapes in this form, so that nobody has to
try them again. Dropping values that no shader uses looked like 9.6 MB as long as only the zones' shaders were
sampled, but sampling misses real readers: Sky Reach's metal reads its uv only within 54 m, and the search for the
ground under the hero reads the sun and sky of the points. What neither a shader's text nor sampling finds a
reader for is 0.7 MB. Coarser numbers looked like 9.8 MB. Normals must stay, since one step of theirs is up to
about 5 degrees, and places in steps of 1 mm could open cracks between zones and against things stored apart. The
author's colours and the uv alone save 3.7 MB of 409, less than 1%. The extra values in 256 steps would save about
3.8 MB, but only each zone's shader knows what they mean, so every zone would need its pictures judged again. Baked
and finished light off by 1 of 63 would save about 5.9 MB and makes the light jump more where a group gives way to
its coarser form. Storing repeated loose pieces once would save 5 to 8 MB by estimate: about a third of the
triangles in Sky Reach and Brasscap are such repeats, but a piece has only 17 to 19 triangles on average, so it is
a lot of code for little. The first two totals and those for extra values and light come from every fifth or
seventh group; only the 3.7 MB were measured on whole files.

### Line form

One group, before packing. All numbers are written as columns, since those pack best.

| Bytes | What |
| --- | --- |
| 12 | kind, flags + slots, clusters, textures, points u32, corners u32 |
| 64 | ranges, if a cluster has an author's colour or extra values |
| 4 each | textures: number, finest mip that can show |
| 4 each | slots: group, bank |
| 21 each | clusters, each byte a column |
| 1 each | corners: how far below the next new point |
| 32 columns | the points' numbers, below |

A column starts with the bytes that one of its numbers takes, 0 to 4. Then come the differences
from the point before, zigzag, first all lowest bytes, then the next. Order: place, fine bits of
the place, their count, then the parts in the order of the table above.

`Group::read_line` checks every count and every number before it uses them. A near part is kind 1:
all clusters of its group in the same order, without corners and places, and those without live
values are empty. Placements are kind 2: `InstanceRun` and `Instance` as in section 3, as 16-bit
differences.

### Card form

`Group::write_card` turns a group into one run of whole KB in which a shader finds any corner of
any triangle by itself. [group.rs](../crates/format/src/group.rs), `card`, reads it the same way
and is the model for the shader. The cook uses the same writer, so both count the same bytes.

| Word | Head, 12 words |
| ---: | --- |
| 0 | clusters 8, slots 4, 4 spare, kind 8 |
| 1 | the group's number |
| 2 to 9 | slots: groups, 16 bits each |
| 10 | slots: banks, 2 bits each |
| 11 | where the ranges start in the run, 0 for none |

| Word | Row of a cluster, 10 words |
| ---: | --- |
| 0 | points 7, triangles 7, bits of x, y, z 3 x 5, of a corner 3 |
| 1 to 3 | lowest x, y, z, i32 |
| 4 | group 16, source 16 (65,535: none) |
| 5 | material 16, space 8, log2 of unit 8 |
| 6 | ball: middle in the box 3 x 8, radius 8, as 2^(v / 11) units. It picks the lamps, see below |
| 7 | cone: axis 2 x 8, cutoff 8; parts 8 |
| 8 | where its words start 16, words of heads 11, bits of `fine` 5 |
| 9 | flags |

**No address here is one of the card's.** Words count from the start of the run, and other groups are
named by number. So runs may lie in as many buffers as a device needs: some phones bind no more than
128 MB at once. The page keeps the table that says which buffer and which KB a group is in.

Then the ranges, then each cluster's words: a head for each part, then the bits, from the low end
of each word: corners, places, `fine` (one bit a point, then the numbers of those that have it),
parts. All numbers of one part lie side by side.

- **Head of a part**, kind 0: 4 widths of 5 bits from bit 2 on, then the lowest values as 16-bit
  halves (u, v: two whole words). Each point has its differences from them.
- **Kind 1:** width of an index 5 bits, number of entries 7, then the entries, packed. Each point
  has an index. The writer takes the shorter kind, but extra values over 1,023 are always kind 0.
- The step of u and v is a word of its own behind their head.
- **Near run:** the same head, then one word a cluster: where its words start 16, words of heads
  16, 0 for none. The first of those words has its parts and points.

## 13. World files: the new form

> Since 2026-12-22. `cook world` writes it when the layout says `"new_form": true`, and then refuses
> zones in the old form. Same magic, version 3 (2 had a shorter `Kind`). The code is
> [worldfile.rs](../crates/format/src/worldfile.rs).

```text
0      128  WorldHead    magic, version, side, pitch, number of kinds, `front_len`
128    48n  Part table   as in a zone file; head + table = the root, at most 16 KiB
.      .    the front    KIND CELL BLK2 BLK1 BMOV BLIT NAME PACK, up to `front_len`
.      .    DATA         one piece for each kind of zone
```

**The front** is what a page needs at the start, in one range: `WorldFront::read` checks and opens
it. Its records are those of section 7, but for `Kind`, 192 bytes: the zone's root hash, length and
bounds, all 16 of its `needs`, its coarsest group as the streamer knows it (`top`), and how many
shader groups, pages of models and movers it has. So a page knows before it fetches a zone whether it
has room, and the streamer can plan with zones whose files nobody has opened.

**A piece** stands in for a zone without a seat: its far shape, first space and ground picture
(`Look`, the same as in the zone file), and what each far point becomes in the block of 3 x 3
cells. It is a pack like those of a zone, so each is fetched, checked and opened by itself, and a
page keeps only the pieces of kinds that are near. Kinds that first meet along a curve through the
cells (Hilbert's) lie one after another, so that neighbours are often one range.

Six kinds in 81 x 81 cells are 223,007 bytes: 203,851 of front and about 3.2 KB for each kind.
