# How small can a flying world be?

## 1. Answer in ten lines

1. I would reject a 60 MB whole-tab promise at 3456 × 2234.
2. Just one 4-byte canvas and one resolved light image are 61.8 MB logical.
3. I would cap explicit GPU pools at 352 MB and aim for 1,350 MB all in.
4. Those are design gates. Only measurement can certify the browser total.
5. My encoder took 2,553 MB of decoded pages to 969 MB, 1,052 MB rounded.
6. On a fast turn test, one view peaked at 100 MB packed, before textures.
7. The same test already missed deadlines. Simply shrinking pools will fail.
8. Pay for today's view, a short turn and a cheap view in every direction.
9. For files, fit land and light first. My entropy trial saved just 4%.
10. Aim for 500 MB per current ten, then admit new art by cost per view.

## 2. Design

### Count what the eye gets

Decimal MB throughout. At 120 Hz there are 8.33 ms and 4.17 m per picture.
A full screen has 7,720,704 pixels. Eight million triangles already average
under one output pixel apiece before overlap. One bit of independent
information per pixel per picture would cost 926 Mbit/s. The way out is
reuse across views and time. No such bound applies to a constant sky.
Arbitrary different art has no guaranteed compression ratio.

A single BGRA8 surface costs 30.88 MB. The resolved light target in
`gpu/renderer.rs` needs another 30.88 or 61.77 MB. Add bloom, presentation
queue, panel when present, browser, workers and driver. Depth32 and 4×
samples have logical sizes too, but the engine requests transient storage
and discards them. Do not book those as physical DRAM without evidence
([WebGPU](https://gpuweb.github.io/gpuweb/#dom-gputextureusage-transient_attachment)).
Measure blank tab, configured canvas, clear, populated pools and heavy draw
in fresh processes. Keep process deltas separate from GPU resource sizes.
Unified memory makes adding the same allocations twice particularly easy.

Even away from the screen, 60 MB holds 3,662 current pages, or 5 million
triangles' current u32 indices alone. At 8 M triangles, 96 MB of indices
are produced and consumed each picture, up to 23 GB/s of logical traffic.
At 50 Mbit/s a straight crossing buys 7.03 MB in 1.125 s before overhead,
at 4 Mbit/s just 0.56 MB. No file target below is a licence to fetch a zone.

### Make the expensive view narrow

Keep a continuous coarse surface in every direction, including behind the
camera. Keep the current replacement rule and common edge samples. Refine
by uncovered screen error per **additional resident byte**, counting the
whole dependency set and the cost of fading between cuts. Reserve room for
both before starting. Use the previous depth pyramid only to lower priority
behind opaque surfaces. An occlusion guess may never open a hole.

Build the far surface independently over blocks of zones. A 4 KiB record
per unique zone already takes 26.9 MB here and 4.1 GB at a million. Use a
paged quadtree with fixed root and bounded frontier. Try 33² u16 height
samples with shared edges plus 32² RGB565 colour per patch (4,226 B).
Add silhouettes as sparse ordinary meshes for towers, bridges and overhangs.
At 1,024 patches that is 4.33 MB before exceptions. Keep cell-local skies
as small fitted colour and cloud parameters until close. A picture on a
vertical card fails from above. A dense 256³ RGBA volume costs 67 MB alone.

Keep full detail in the eye and swept frustum, a lower cut for the next
half-second of turns, then just the fallback. Predict the sweep from speed,
angular velocity and measured fetch latency. At a teleport or surprise
turn, hold the fallback, then morph. This can blur detail. If a sudden
turn must be indistinguishable from a warm view, pay the all-direction
cost or impose a turn and art bound. Evict spare first, then speculative
children, then least visible refinements at a legal cut. Fence reuse behind
GPU completion. Budget by bytes including in-flight destinations.

### Same points, fewer bytes on the card

The file already differences coordinates, target shifts, light, UVs and
triangle lanes before Zstandard. On the card a point is **20 B**, an
optional near point **16 B**, a triangle **4 B**. Each near page holds
attributes for just its matching geometry page. This wastes much of
16 KiB, especially for small groups. Keep page numbers as logical IDs.
Replace slot × 16 KiB with a bounded offset table and variable extents.

Prototype layout, little endian, per logical page.

- Keep the 64 B header and 64 B cluster records. Instance pages just keep
  their runs and 32 B placements. Trim the zero tail.
- Store x, y, z, target, colour/glow, normal/light and UV as seven unsigned
  columns. Target zero means self, otherwise index + 1. Store near values
  as four columns of paired half floats treated as bits.
- Each column gets base or palette count u32, width u8, mode u8, length
  in 32-bit words u16. Choose minimum plus fixed-width differences or a
  first-use u32 palette and packed indices. Zero width means constant.
  Round streams to words. Triangle corners form one more column, normally
  6 bits each. The unused fourth byte vanishes. Keep raw if smaller.
- For WGSL transpose descriptors into a fixed directory with start offsets,
  handle widths 0 and 32, extract from at most two words, then optionally
  look up a palette. Keep the original integer grid, morph references and
  UV frame. Decode just the needed columns. Reject invalid extents at load.
  Use a fast raw path for hot models if repeated unpacking costs too much.

### Stop expanding the source

Keep TypeScript and three.js in the cook. Capture typed operations before
tessellation. A zone may emit a dictionary of prototypes, placements,
sweeps, grids, height residuals and seeded scatter, plus a literal escape.
Hash canonical bytes including units, version, materials and seed rules.
Share immutable blocks across zones. Keep only active handles. A small
program can emit unbounded work. Check output counts, stack, loop bounds,
temporary bytes, edge samples and maximum expansion time before admission.
No author JavaScript or arbitrary downloaded code runs during a frame.

Start with land and baked light. Fit regular patches to a displaced grid.
A 33² patch with u16 heights and RGB565 uses 4,356 B before prediction,
versus 29,972 B for 1,089 raw points and 2,048 four-byte triangles, even
before cluster headers. Grid spacing and diagonal rule imply connectivity.
Derive normals from a one-sample border. Send edge values once, predict
odd samples from the parent, bit-pack signed residuals by block. Interpolate
to the parent triangular surface, using its diagonal. Keep literal cliffs,
folds, cutouts and thin rails. Only select a fit after comparing **encoded**
bytes, geometric and lighting error and decode cost against the mesh.

Treat the quarter-metre join separately. Today copies have placements,
then become independent geometry in the land tree. Keep a cheap crown or
shell per model and the placements through this band. Bin placements by
cell and cull once per bin. Bake the next coarse surface only where the
shell no longer wins on projected error and triangle cost. Match the old
cut with a common transition shape or keep the literal join. Reconstruct
lighting from instance tint and light plus a coarse irradiance grid, with
residuals for sharp shadows. Preserve unlit, alpha and emissive exceptions.
For author values, analyse shader reads, then constant-fold per material,
model and instance before emitting per-point residuals. Keep an exact path
for arbitrary shader arithmetic.

### Reduce work after culling

Today `fill.wgsl` emits (seen row << 6) | local corner into a u32 list.
Bucket each pipeline into runs of at most 1,024 seen rows. Emit u16 indices
relative to the first row and set indirect baseVertex to first row × 64.
Pack pairs into aligned u32 writes, pad an odd run and prefix-sum offsets.
Keep blend order. At 8 M triangles this halves 96 MB to 48 MB before
padding. Run at 7.2 M or less for slack. Shrink plant fields to visible
cells plus a guard ring. Allocate part rows only for active groups and
their transition partners. Carry generations in recycled handles.

The vertex shader exports 32 user scalars plus clip xyzw, 144 logical B.
At 10.4 M invocations this is 1.50 GB **of output**, with no inference
about simultaneous residence. [Apple describes the tiled vertex buffer](https://developer.apple.com/videos/play/wwdc2020/10602/).
First specialise an opaque baked pass. Pass position, normal, baked RGBA,
light and a row ID plus clip (68 B). Reconstruct eye vector and fetch flat
IDs and lamps once per shaded pixel. Leave the near shader path intact.
If that fails, test a [visibility buffer](https://jcgt.org/published/0002/02/04/)
for opaque far geometry. One u32 pixel can identify a seen row and triangle.
Recompute barycentrics and gradients from projected corners. This costs
30.88 MB at full resolution plus reads and a resolve pass. Keep masked,
displaced and blended exceptions forward. Verify the triangle ID path on
each device before relying on it. Expanding every corner can erase the win.

## 3. Budgets

Today is the brief's nine-zone browser run. Cheap and full are proposed
ceilings in MB, including headroom. Browser rows are test allowances.
The disk-backed loader fixes are assumed in both future columns.

| At rest, MB | Today | Cheap | Full |
|---|---:|---:|---:|
| Pages, including far | 805 | 640 | 160 |
| Texture tiles | 268 | 134 | 67 |
| Triangle list | 164 | 120 | 48 |
| Plant fields | 50 | 32 | 16 |
| Parts | 42 | 24 | 12 |
| Other GPU pools | 52 | 50 | 49 |
| GPU pool subtotal | 1,381 | 1,000 | 352 |
| Other graphics process | 2,019 | 2,000 | 750 |
| Page and workers | 2,600 | 400 | 248 |
| Whole | 6,000 | 3,400 | 1,350 |

Full page allowance splits into 64 main, 64 streaming worker, 32 decode
worker, 24 shared staging counted once, 64 JS and browser overhead. Cap
Wasm maxima at construction. Recycle scratch per segment. On overflow,
decline refinement. A browser exceeding its allowance fails the total.
The 160 MB page pool allows 140 for the sampled window, 8 for fallback
and 12 for transfers and fragmentation. Real dependencies must also fit.
The measured window alone leaves very little margin.

Files are the separate ten-shard roads set. Assign all non-tile, non-solid,
non-page bytes to the last row. Count all page kinds together.

| Stored, MB | Today | Cheap | Full |
|---|---:|---:|---:|
| Shape, near and placement segments | 605 | 585 | 392 |
| Tiles | 100 | 100 | 60 |
| Solids | 36 | 36 | 28 |
| Tables and remainder | 23 | 15 | 15 |
| Total | 764 | 736 | 495 |

The cheap page-segment goal extrapolates a sample. The full goal tests
what the cook can remove. Demand a measured 213 MB page reduction on successive cooks,
for example 20 from coding, 55 from lighting, 25 from author attributes,
20 from copy joins and 93 from fitted surfaces and rules. These are quotas,
not additive measured gains. Even deleting the whole 162 MB band in the
brief leaves 602 MB. A 100× file goal leaves 7.64 MB, below the solids alone.

## 4. Measurements and repeat recipe

CPU only, release Rust, read-only inputs. Use current `format::Shard`,
`Decoder`, `Page`, and the stream simulator. The experiments live outside
the repository. No browser process measurement or GPU speed claim here.
Take unversioned filenames only, excluding extra hash-suffixed cooks.
The ten total 763,928,808 bytes and the nine 636,415,088. Scratch binaries
are `size`, `proof`, `wire`, `parent`, `join`, `other` and `ride`. Pass sorted
paths to each file trial. For the ride use the layout and poses below.
The local replay copy also tolerated spaces after JSON keys, used the
current position field and enabled the counter after construction.

| Input | File MB | Decoded pages | Packed MB | Rounded MB |
|---|---:|---:|---:|---:|
| Nine out/all-* | 636.42 | 2,226.81 | 842.60 | 914.34 |
| Ten out/v2/roads/look/* | 763.93 | 2,553.00 | 969.10 | 1,051.87 |

For each set in filename order, decode one segment at a time. Emit the
columns above, sum actual vector lengths capped at the original page,
then round each independently to 1,024 B. Shape 1,405 → 802 MB, near
1,059 → 147, placements 89 → 20 on the ten. Trimming padding alone gives
1,152 + 591 + 20 MB. The CPU decoder reconstructed all 155,823 pages
of the ten byte for byte, including padding, with no raw fallback. Packed
base points averaged 13.98 B, triangles 2.27 B including descriptors.
The approximate 11 B in the brief is a compressed-file comparison.
GPU extraction remains untested.

The ten contain 48.09 M stored points, 40.39 M cluster points, 34.80 M
triangles and 713,360 clusters. 7.70 M points are appended morph targets.
21.86 M target indices name self. Across each segment 44.36 M distinct
point records remain ignoring target, versus 30.63 M within whole files.
Those are raw bit matches. Different frames and near data prevent assuming
semantic sharing. Hash ordered grid offsets from the first point, grid
exponent and ordered triangles per cluster. Within files 1.134 M cluster
points repeated (2.81%). Only 10,529 more matched earlier files among
local first occurrences. Hashes are 64-bit estimates. Rotation, rescaling
and reordering are missed. Capture sharing before tessellation.

Wire experiment on segment numbers 0, 8, 16, … restarting per file, 1,228
segments. Concatenate page headers and runs, transpose cluster bytes, pool
the existing 23 filtered point lanes and three index lanes across pages,
difference near and placement bytes by column resetting each page. Infer
lengths from headers. Try Zstandard level 7 and a binary range coder with
per-lane bit trees conditioned on previous byte class (zero, 1–4, 252–255,
other within 32 of zero modulo 256, rest). Start counts at one, add two,
halve above 4096. Restart per segment. Include four final range bytes.

| Same sample | MB |
|---|---:|
| Original filtered Zstandard 17 | 75.56 |
| New lanes Zstandard 7 | 79.15 |
| New lanes range coder | 78.68 |
| Best of three plus one mode byte per segment | 72.53 |

In pure geometry segments range bytes split into 2.10 MB headers and
clusters, 21.39 positions, 2.79 targets, 32.23 attributes and 5.76
connectivity. Thus even free connectivity buys only 9% here. Range coding
near data lost badly. These are encoder trials, excluding new container
alignment and integration. Retain the old mode.

Three further tests changed the priorities.

1. On the 672 pure geometry segments in that sample, rebuild a dictionary
   per finer group in parent page order from cluster `source`. Replace equal
   point records excluding target by zero with target preserved, append
   one-based unsigned base-128 IDs or zero per point. Keep the old filter.
   At level 7, 67.40 → 64.54 MB versus 65.17 MB shipped. About 31% matched
   including mixed segments. Hardly worth the dependency. Instead quantise
   baked RGB to 5 bits and sun/sky to 4 each and get 61.59 MB at level 7.
   Zeroing colour, glow and both light bytes gave 48.46 MB. This destructive
   ablation prices the opportunity before paying for a predictor.
   Nearest rounding to 31 and 15 intervals can move normalised encoded
   channels by 1/62 and 1/30. Check gradients after linearisation. Keep
   transition endpoints identical across levels, including UV frames.
2. Trace `Cluster.source` to groups flagged BATCH, as in `cook::make_batch`.
   Across all tiers these account for 2.11 M triangles. Segments containing
   any such cluster weigh 106.41 MB, pure ones just 0.98 MB. Apportion by
   64 B per cluster, 20 per own point and 4 per triangle within segment
   and get **31.92 MB estimated**. The broad tier
   contains other geometry. Non-fading runs have 33,289 placements whose
   model tops sum to 2.17 M triangles with multiplicity. Keeping those
   tops one band longer is worth testing, with per-instance overhead.
3. Count mip zero tiles outside packed tails on textures with lower mips.
   They take 11,000 of 16,494 slots. Segments wholly in this set are
   69.99 MB, all intersecting it 75.52 MB. Solid payloads split 31.75 MB
   land, 1.47 models and 2.24 copies, plus 0.63 tables. Split page, group,
   edge and segment tables by far/near, compress each in 64 KiB chunks at
   level 5 with 8 B index per chunk. 12.99 → 4.67 MB.

For flight use `out/all.json`, 81 placements of nine files, laptop defaults,
local simulated network, 2,234 rows, 3456/2234 aspect, 120 Hz. Use replay
ride with count 12. At 0, 2, 2.5 and 4 s use world x −1500, −500, −250,
500 m, y 60, z 120, pitch −0.12 radians, yaw −1.5708 for the first two,
+1.5708 for the last two. Settle then hold two seconds. Clear and enable
`Counter.seen_of` before each count and call `holds` before stepping.
Take 40 samples from 0 through 3.9 s. This is a simulated cut, including
frustum and cone tests, before pixel visibility. No claim of a worst case.

| Per sample | Median | Peak |
|---|---:|---:|
| Triangles, millions | 2.79 | 7.07 |
| Seen page references, including near | 4,381 | 10,940 |
| Around the eye but unseen | 17,504 | 24,250 |
| Ahead and other referenced | 9,476 | 18,159 |
| Needed, excluding spare | 32,363 | 45,236 |
| Tiles needed | 6,733 | 7,423 |
| Packed unique view, MB | 37.36 | 100.00 |
| Last six sampled views, union MB | 67.78 | 138.07 |

For bytes, deduplicate by file and logical page, append a matching near
page when nearest sighting is under 240 m, and sum rounded sizes. This
reconstructs requests, whereas `holds` counts referenced assets. Counts
differ. The union omits intermediate pictures and unknown future turns.
At 16 KiB per seen reference, the sampled views cost 39 to 179 MB.
The 49,152-slot pool buys turn coverage,
lead, coarse dependencies and slack. A 640 MB cheap pool only fits
40,960 slots before packing, below observed demand. Pack before shrinking.
The run **failed** with 2,328 late groups for pages, 4,190 behind others,
5% of frames over list capacity and land detail down to 0.124. The peak
view is already compromised. Treat 138 MB as a sizing experiment only.

## 5. Costs and early failure tests

- **2× to 4× smaller pages.** Near alone shrank 7.2×, base geometry 1.75×.
  Start with near. Each palette costs another dependent read. Morph may
  read twice. Benchmark raw, packed and compute-expanded hot pages on the
  same flight. Require bit equality and under 0.5 ms added GPU time p99.
  Decode in a bounded worker on arrival. Never repack every frame.
- **2× triangle memory.** Splitting runs adds indirect draws and prefix
  work. Test 400 full runs plus partial shader bins. Reject if the CPU
  or GPU loses over 0.4 ms p99 or sorted transparency changes.
- **The unexplained graphics GB.** Hold outputs live in the fragment
  shader. Cross 1, 4 and 8 M triangles with 144 B, 68 B and clip plus
  one ID. Repeat at half dimensions, then vary submissions in flight.
  Record process footprint before, at plateau and 30 s after idle, plus
  GPU times and unique (seen row, corner) counts as a reuse estimate.
  Compare slopes. Pixel scaling implicates targets, vertex scaling that
  follows output width supports tiler pressure, persistent steps suggest
  retained allocations. Do not spend the projected 1.27 GB saving twice.
- **2× tiles.** Try [ASTC](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/astc-does-it---part-ii-how-to-use-it)
  6×6 for low-frequency colour. A 120² core with 6-texel gutters takes
  22² × 16 = 7,744 B. Keep 4×4 for text, masks and normals. At 7,423 tiles
  even 15% at 4×4 takes about 67 MB total before slack. Require fewer
  tiles too. Tails and filtering need repacking. The current encoder only
  writes 4×4. First try dropping the top mip selectively. Compare signs,
  fences and specular crawl at grazing angles. Missing tiles use ancestors.
- **Solids.** Keep a bounded player sweep plus stopping distance. Fit land
  height cells only for single surfaces, retain mesh exceptions and tags.
  Rebuild acceleration boxes as today. Sweep feet, fast bodies and rays
  across every seam. Reject any new miss or earlier hit outside tolerance.
  Hold motion at the last safe boundary if the next collision set is late.
- **4× to 10× by changing representation.** Grid rules remove topology
  and some attributes. Reject on silhouettes, edge gaps, sun changes,
  shader-dependent colours or decode spikes. Test fine references from
  above, ground and tunnels through every transition. A 10× smaller source
  can expand to exactly today's VRAM. Limit generated triangles as well.
- **100×.** A separate 60 MB engine allocation could buy 16 MB of pages,
  8 MB of tiles, 6 MB of indices, 6 MB of other GPU resources, 16 MB of
  Wasm and 8 MB of staging at 640 × 360. That fits at most 1 M triangles
  at 6 B each. This is a different art budget
  with simpler materials and proxies. Browser and screen costs remain.

## 6. Build order and pass marks

1. Instrument the process ladder and per-view counts. Apply the pending
   opening fixes. Require page plus workers under 400 MB after repeated
   laps and no growth after lap two. Measure first-use spikes separately.
2. Replace whole near slots with packed columns, compress table blocks and
   trim top mips by measured screen use. Require under 160 MB decoded near
   for the ten, under 5 MB for the tested tables and no new visible blur.
3. Specialise baked varyings, then split u16 runs. Keep each only if the
   corresponding slope or pool improves, p99 stays under 8.33 ms and
   captures match. Retire the universal varying and global u32 path there.
4. Replace permanent parts and omnidirectional fine demand with the bounded
   frontier. Test 500 m/s, reversals and dives with every placement unique.
   Require no overflow, holes or late visible refinements on a warm store
   before lowering caps. When cold, measure time and pixels at fallback.
5. Replace fixed slot arithmetic, then replace literal terrain and join
   bands only where the cook wins. Require ≤1,060 MB rounded on the ten
   before semantic changes, ≤500 MB stored afterwards, 352 MB live pools
   and ≤1,350 MB whole at rest. If a gate fails, report the actual tier.

Do not buy a smaller file with a permanent quality regression. Publish
a per-zone receipt showing literals versus generated bytes, worst view,
scratch high-water mark and expansion time. For unbounded author input,
reject an over-budget build or require a cheaper fallback.

## 7. Alternatives turned down

- Whole-file dictionaries save matches but tie eviction to remote ancestors.
- [Nanite](https://advances.realtimerendering.com/s2021/index.html) style strips alone cannot recover the attribute bill.
- [Neural textures](https://research.nvidia.com/labs/rtr/neural_texture_compression/) need a decode and filtering budget before replacing hardware sampling.
- A learned radiance field per zone struggles with moving lights and collision.
- Executing authors' original programs at arrival makes peak work unbounded.
- A single texture atlas for the whole world grows with every new author.

No new runtime dependency proposed. Existing three.js is MIT, TypeScript
Apache-2.0, bytemuck and ruzstd MIT options, BLAKE3 Apache-2.0 option,
Zstandard and Rust zstd bindings BSD-3-Clause, zstd-sys BSD-3-Clause
and BSD-2-Clause. The range and column prototypes are original code.
