# A small disk for a large world

**Ship the cache cap first.** The current ten need about 679 MB ready
to stream (reckoned). A 250 MB cache works if a return can miss. I have
no verified way to fit the complete ready world in it at full quality.
The best route to a small offline edition is to keep the programs and
their inputs. A candidate archive is 144 MB (reckoned), with rebuild
time and memory still blocking play. See the build order below.

## Count the right bytes first

M = measured, R = reckoned from counts, G = guess or proposed budget.
Labels apply to the whole row or paragraph unless changed. MB is decimal.
M, ten current out/play shards, including solids. Raw charges one full
slot per page, tile or solid page. It is a capacity comparison, not an
observed browser file size. Packed means bytes in the files as found.

| M, shapes including extras and copies | Packed | Raw MB |
| --- | ---: | ---: |
| T0 | 39.77 | 173.39 |
| T1 | 24.01 | 107.18 |
| T2 | 44.11 | 193.05 |
| T3 | 53.60 | 255.20 |
| T4, half metre | 225.71 | 1077.20 |
| T5 | 80.48 | 299.06 |
| T6 | 36.38 | 106.74 |
| T7 | 15.56 | 41.16 |
| T8 | 7.17 | 17.42 |
| T9 to T11 | 1.86 | 5.19 |
| **All shape segments** | **528.66** | **2275.59** |
| Texture segments | 99.95 | 270.24 |
| Solid land | 32.88 | 117.82 |
| Solid models | 1.39 | 6.08 |
| Solid copies | 2.25 | 6.39 |
| Group, edge, model, page and segment tables | 12.13 | 12.13 |
| Plant fields | 6.31 | 6.31 |
| Solid tables | 0.62 | 0.62 |
| Grade, clips, shaders, other tables, roots and gaps | 3.31 | 3.24 |
| **Ten shards** | **687.49** | **2698.42** |
| Derived .tables files | 12.53 | 12.53 |
| World and JSON | 11.26 | 11.26 |
| **Directory** | **711.28** | **2722.20** |

M raw, R packed breakdown of the same shape bytes. Split each mixed
segment by its pages' individual zstd level 1 sizes. Use first group for
model ownership. Land includes copies after merging. Extras are NEAR,
the author's point values. Columns show packed / raw MB.

| Shape | T0–3 | T4 | T5 up |
| --- | ---: | ---: | ---: |
| Land | 86.2 / 230.8 | 129.8 / 348.2 | 96.7 / 256.6 |
| Model trees | 52.3 / 145.6 | 58.3 / 161.3 | 40.2 / 104.3 |
| Extras | 22.7 / 346.9 | 28.6 / 498.6 | 4.3 / 102.2 |
| Copy pages | 0.35 / 5.51 | 9.05 / 69.12 | 0.27 / 6.54 |

M, 374,853 placements need only 12.00 MB of records. The 32.86 million
extra points need 525.70 MB plus headers. R, those two kinds alone leave
about 490 MB empty in slots. Changing placement precision buys little.

| Texture use and longest side | Packed R | Raw M |
| --- | ---: | ---: |
| Custom shader, up to 512 | 28.89 | 78.14 |
| 513–1023 | 2.58 | 7.88 |
| 1024 | 43.24 | 92.70 |
| 1025–2047 | 4.29 | 19.66 |
| 2048 | 15.30 | 41.47 |
| Above 2048 | 4.96 | 29.41 |
| Ground picture, 240 | 0.69 | 0.98 |

R, divide tile segments evenly by tile, assign tails to first mip.
Finest mip 72.60, next 19.89, rest 7.47 MB packed. M raw respectively
180.27, 56.05, 33.91 MB. Uses from material slots and GRND.

M, hash every decoded page and tile including headers across all zones.
Repeat bytes after first occurrence are zero for shapes, 11.99 MB for
tiles. Stored repeats by whole frame are zero for shape segments, 37 B
for tile segments and 726 B for solids. The derived .tables repeat work
(12.53 MB, 2.54 at zstd 9). Generating them needs a full decode today.
A repeated tree in different coordinates escapes this test. R, 226.56 MB
of coarse land is an upper bound on savings there. It includes real ground.

## What is actually in the half metre step?

M, read every T4 cluster. A direct merge names a source group with BATCH
set. Use that test before counting the rest of the zone mesh as land.
Earlier ancestry in a mixed simplification is not identifiable this way.
R, split land bytes by cluster, own point and triangle bytes, charging
targets and padding pro rata. This estimates gross space, before any
replacement has been paid for.

| T4 | Triangles M | Packed R | Slot MB R |
| --- | ---: | ---: | ---: |
| Land besides direct merges | 6,991,083 | 123.95 | 332.46 |
| Direct merges | 373,049 | 5.88 | 15.76 |
| Models | 2,807,120 | 58.26 | 161.25 |
| Extras | 0 | 28.58 | 498.60 |
| Placements | 0 | 9.05 | 69.12 |

| M, T4 triangles | All | Direct merges | Land with no finer source |
| --- | ---: | ---: | ---: |
| Sky Reach | 3,055,979 | 213,574 | 1,755,877 |
| Cratefall | 1,667,059 | 0 | 1,032,353 |
| Pine Hollow | 402,473 | 66,204 | 106,241 |
| Village | 252,480 | 36,636 | 39,887 |

R, direct merges are 3.67% of T4 triangles. M, just 2,617 out of 346,220
T4 placements belong to merging batches. The rest fade or move. T5 has
582,959 direct merge triangles. All tiers together have 1,072,757.
Delaying a join also owes a new handoff farther out. Skip that trial.
M, 4,538,945 land and 1,993,296 model triangles at T4 have no finer
source. R, that is 64% of the tier. Rebuilding from T0 would lose those
inputs. Tiers describe switching error, not a fixed number of reductions.

## Which inputs are worth keeping?

M, three CPU packing trials. Existing scene packs and leaf streams use
zstd 5 in 1 MiB blocks. Recipes use zstd 9 in 4 MB blocks. Last two
columns are today's stored bytes. Steps include extras and placements.

| MB M | Scene pack | Leaves | Recipe | T7 up | Solids |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sky Reach | 149.09 | 75.33 | 0.82 | 3.46 | 6.69 |
| Cratefall | 84.54 | 38.86 | 11.93 | 1.90 | 4.21 |
| Pine Hollow | 79.36 | 8.00 | 34.76 | 2.42 | 1.22 |
| Village | 32.62 | 14.18 | 0.019 | 0.95 | 1.63 |
| **Ten** | **572.77** | **290.83** | **68.45** | **24.59** | **36.51** |

**Keep the instructions before they expand.** M, count the zone trees
without dependencies, tools, viewers, pictures of play or trailers.
Include assets, TS, motion and shaders, plus the external inputs. Count
all public assets for Pine Hollow and Signal Dunes, the pinned kit and
available listed WebPs for Cratefall and port.glb for Driftwood. This
is 43.77 MB local plus 41.54 MB external before compression. It is an
inventory, not a runnable client. Check redistribution rights separately.
Do not ship an arbitrary author's Node program for execution.

M, Sky Reach rebuilt its scene pack in 107.5 s elapsed, 64.1 s user CPU,
3.05 GB peak resident, before cooking. Binary arrays matched the existing
pack exactly. Material and shader JSON differed. Pin versions of *all*
inputs, shader compiler, canvas, math and cook. Compare against the same
build by content, never patch unrelated versions together.

**Keeping only the finest authored clusters still costs too much.** M,
select source NONE at every tier, 16.71 million triangles. Keep cluster
origins, UV frames, IDs, flags and counts, own points, triangles, extra
values in byte columns, plus occupied copy records and runs. No separate
target points or trees. Points alone cost 206.44 MB, extras 51.44,
triangles 22.13, copies 9.63, headers 1.20. This is a size probe. A
rebuild still needs seam rules, materials, textures, fields and topology.
It does not recover the original simplifier input.

**Generate textures where they come from code.** M, independent of the
scene pack totals above, compressing the original RGBA arrays costs
169.73 MB. The smaller source images or drawing calls already counted
in recipes win. Keep the same tile gutters, linear filtering, colour
space, alpha, wrap and ASTC encoder. Preserve author's shader inputs.
Do not derive smaller mips from a lossy decoded top mip.

| M, SDK build only | Wall s | User CPU s | Peak GB | Binary arrays match |
| --- | ---: | ---: | ---: | --- |
| Sky Reach | 107.50 | 64.10 | 3.05 | yes |
| Cratefall | 64.55 | 63.00 | 3.09 | no |
| Pine Hollow | 6.75 | 7.73 | 1.42 | no |
| Village | 13.92 | 13.55 | 0.76 | yes |

M, Node 24.18.1, full build with --no-cook and file tracing, busy host.
Compare after the aligned JSON end with existing out/*.wspack. All four
JSON headers changed, Village in colliders alone. These are different
snapshots, not a test of same-version determinism. Dependencies excluded
above include Three, canvas, Rapier and the SDK. Pine Hollow actually
read 23.85 MB of external input, less than the conservative inventory.

## Read one answer at a time

M, all decoded geometry, extra, copy and texture pages. One frame per
16 KiB, use raw when smaller, no alignment, index or solid pages counted.
Each trial shuffles the entire index and reads 1,465 distinct pages
(24.00256 MB) from a single warm file with four native threads. One pread
per page, decode straight to original card layout. 31 wall-clock trials,
including thread start and destination allocation.

| M, MB | Raw | LZ4 | zstd 1 |
| --- | ---: | ---: | ---: |
| Sky Reach | 505.27 | 183.23 | 149.03 |
| Cratefall | 376.23 | 150.50 | 122.15 |
| Pine Hollow | 150.52 | 78.31 | 69.20 |
| Village | 166.54 | 62.39 | 50.23 |
| Ten | 2545.83 | 984.77 | 803.86 |
| Median ms | 3.07 | 8.31 | 8.24 |
| p95 ms | 6.52 | 15.55 | 12.04 |

R, 155,385 entries at 16 B add 2.49 MB. Native zstd adds 5.52 ms
at p95 versus raw. This isolates the cost of independent reads. It
does not prove browser, cold storage, integrity checks or upload time.
G, adding that difference to the brief's 55 ms gives 60.5 ms, too close
to call a pass. Time the actual four workers before committing. Hold
the last complete cut through a miss. At 60 Hz a 60 ms refill spans
about four frames (R). Keep the imminent turn in RAM. No whole segment
decode on that path. Use the section 8 group frames of big-size-opus
when available. They still need their own size and speed test.

## What to build, in order

1. **Cap the cache now.** G, one 250 MB file budget for any world.
   Reserve 42 MB for world data, 8 for index, journal and spare writes,
   24 for nearby coarse shapes and shader tables, 16 for imminent solids,
   120 for groups around the eye and 40 for tiles. Include file headers,
   hashes and alignment. No second permanent download cache. R, even
   6,561 distinct 4 KiB far records cost 26.87 MB. The existing world
   limit is 40 MiB (M, format §7). Beyond it page the block tree too.
   Keep only a fixed ring of detailed cells and bounded worker queues.
   Share by content and version across placements. Update the ring on
   motion, protect parents before children, evict speculative and distant
   detail first, then the least recently reused unpinned data. When full,
   defer work. Reclaim old extents before admitting a new version.

   Keep the current cut, collision neighbourhood and reverse view in
   RAM. On returning after eviction, see the far record, then the best
   complete parent, baked shading and resident mips until detail arrives.
   Never enter unknown solid space. Fetch or rebuild missing children,
   check them, then morph. New author data that cannot be generated
   uses literal group frames. No material whitelist. For arbitrary worlds
   the cap guarantees space only. A cold return can show change or stall.

2. **Shrink a complete ready library.** M, start at 711.28 MB. R, keep
   current frames, compress shard fronts (11.25 MB at zstd 9), side
   tables (2.54), world and JSON (0.41 at 19) for about 679.4 MB.
   No second raw copy. R, substitute the older section 8 shape result
   of 299 MB plus today's roughly 9.67 MB of placements for 528.66
   to reach about 459 MB. The slower 208 MB estimate still gives 368 MB.
   These mix file generations. Neither is a measured new library.
   Keep solid pages independent and rebuild their boxes on demand.

3. **Prototype a complete small archive.** R, keep the same compressed
   metadata, all solids, T7 and above and 68.45 MB of recipes instead
   of fine shapes and textures. Total 143.76 MB before runtime and
   scratch. Adding all ready textures gives 243.71 MB and leaves too
   little working space. G, prefer 16 MB for shared runtime and recipe
   overhead and 90 MB for bounded cache and journal, total 249.76 MB.
   This is a target for these ten, conditional on a working compiler.
   The current multi-GB build cannot run inside it.

   First implement a bounded generator for one high-cost Sky Reach
   mesh and one Pine Hollow texture. Emit versioned commands for
   shared meshes, transforms, seeded scatter, fields and image draws.
   Use fixed-size spatial jobs with locked border samples and explicit
   cross-job inputs for light, normals and collapse targets. Author
   shaders and unrepeatable data stay literal. Cook the reference with
   those same boundaries. Store every exception and charge it to the
   budget. For an offline edition, fail admission if it exceeds the cap.
   For online play use the literal streaming path. Give generators no
   access to the player's files.

R, the marginal source bill ranges from 0.010 MB for Glowfen and
0.019 MB for Village to 34.76 MB for Pine Hollow in this inventory.
Another placement of an existing zone only needs the cell record.
No size ceiling applies to a new author's unique pictures or geometry.

**First visit.** R, the compressed world and JSON are 0.41 MB. Loading
all ten fronts, derived tables and T7 up brings that to 38.80 MB before
nearby detail. Add only missing visible groups, tiles and nearby solids.
R, for a repeatable first-visit policy, prefetch the whole starting zone
on top of that base, subtracting its T7 up once. That gives 162.07 MB
for Sky Reach, 134.68 Cratefall, 93.36 Pine Hollow and 78.07 Village.
Those are payload budgets including all local mips and solids. They
exclude adjacent fine cells, client code and transfer overhead. Request
by view instead where possible. The older flight in big-size-astra §4
saw 37.36 MB median and 100 MB peak of unique shapes alone (M there).
Downloading the entire proposed offline archive would take about 144 MB
plus runtime (R), with a long first build unless prebuilt sectors are
also fetched and charged.

## What a player loses

R, identical decoded bytes at the same cut cost zero pixels. Demand this
for ready hits. With the format's reference camera, displacement in metres
times 1,701 divided by depth in metres estimates transverse pixels. A
late parent 2 m off would miss by 57 px at 60 m or 8.5 px at 400 m.
Use actual own_error, not the tier label. A finest mip omitted at one
texel per pixel changes a one-pixel footprint to two. Arbitrary shaders
can amplify even that across the screen. Neither loss is acceptable as
a permanent saving. A cold return has no universal pixel bound. To hold
the same picture, wait for the data before moving into that view.

G, bound memory independently of disk. For example, reserve 40 MiB of
world data, 64 MiB for active tables, four 8 MiB worker arenas and a
24 MB transfer ring, besides fixed render and collision pools. Split
jobs or refuse local generation if a job overflows. Test a reverse turn,
a cold return and a border in motion. Demand byte equality, matching
shader outputs, 218 proof cuts and 24 MB in under 60 ms end to end.

M, baseline cook check passed 218 cuts on each current shard tested,
Sky Reach, Cratefall, Pine Hollow and Village. No cracks, missing or
double surfaces. Repeating a single kind across a full grid drew cost
warnings for all except Village. No regenerated shard or browser run
has passed these gates yet.
