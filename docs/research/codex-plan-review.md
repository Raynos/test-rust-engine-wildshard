# Engine 2 master plan review — M5 Max, Chrome, free flight

**Keep streaming, but do not freeze the format or promise the budgets yet.**
I would pin the nine templates' far geometry and stream fine detail in the
first demo. I withdraw my earlier recommendation to pin every level. The
export measurements and the requirement to pass with distinct cells change
that decision. The most dangerous failure is a correct, fast loader feeding
a renderer that cannot represent a continuous transition.

I reviewed the December 22 master plan and all seven requested reports.
Section numbers below refer to the master plan unless a report is named.
I checked the arithmetic, not a running engine. MB and kB are decimal,
MiB and KiB binary. Numbers derived from proposed content are estimates.

## 1. One pixel and two million triangles describe different views

**must fix before building** · §§7–8

**Claim.** Full laptop resolution, about one pixel of error and the listed
distances are compatible. The format report quietly allows 1.7 device
pixels. At 1,964 drawable rows and 60° vertical field of view, focal length
is 1,964 / (2 tan 30°) = 1,701 px. A 16 m miss at 16 km is 1.70 px on
axis. One device pixel pushes that boundary to 27.2 km. Unclipped circular
working sets then grow by 1.70² = 2.89. Euclidean distance also understates
error near the sides of a wide view. A point at 45° has only 0.707 times
its range in forward depth.

**Change.** Fix the actual canvas dimensions, field of view and error unit
in the flight recording. Call the present rule a **1.7 device-pixel target**
at that resolution. Use conservative projected displacement over each
group's bounds, including depth motion, near-plane and grazing views.
Measure the worst error against the source, including inherited error and
quantisation. A simplifier's error score alone cannot certify silhouettes.
Record every relaxation. An unbounded quality drop must fail the run.

## 2. The far pool estimate misses both the distribution and page rounding

**must fix before building** · §§6–7

**Claim.** Raising roughly 170 MB to 275 MB covers Sky Reach. The implied
multiplier, 7/8 + 6/8, assumes Sky costs six times the *mean*. At 4 m the
old five-zone mean is (5,791 + 2,210 + 68 + 95 + 575) / 5 = 1,748
triangles. Sky's 19,170 is **11 times** that mean. Six is relative to the
3,150 cap. The old sample even omits some props.

Here is a reproducible sensitivity calculation. Use the measured counts
in [rooms-export](rooms-export.md) and [shard-format §3](shard-format.md).
Assume a flat central region, one eighth Sky, seven eighths the old
five-zone distribution, no sharing, all directions, parents retained.
These are proxies for missing cooks, not a forecast for the eight rooms.

* Use 768 triangles/page as a worked case. Eight full clusters occupy
  64 + 8 × (32 + 64 × 20 + 96 × 4) = 13,632 bytes. Ten need 17,024
  bytes and cannot fit. Round pages **up per template per tier** before
  averaging. Real split groups, material seams and small tails cost more.
* Sky's three samples are 97,604 at 1.6 m, 19,170 at 4 m and 4,730 at
  9.7 m. Fit straight lines in log space between adjacent samples. That
  gives 19,170 × (4 / error) raised to 1.776 below 4 m and 1.580 above.
  The 1 m point is extrapolation. These meshes came from a new skin over
  2 m blocks, so none proves the cost of a locked-border hierarchy.
* Let A = 562.5² m², D the tier's outer draw distance and R = 1.25D.
  With mean pages P, resident slots = πR²P/A. New raw bytes per metre
  = 2RP × 16,384/A. A level 90° horizontal view on flat ground sees
  π(D² − previous D²)/(4A) cell equivalents times mean triangles.
  Count discs for memory, annuli for drawing.

| Tier | Sky tris | P | R km | Pool MB | kB/m | View tris |
|---|---:|---:|---:|---:|---:|---:|
| T6 | 224,925 | 46.60 | 2.5 | 47.4 | 12.07 | 264k |
| T7 | 65,664 | 15.30 | 5 | 62.2 | 7.92 | 339k |
| T8 | 19,170 | 5.575 | 10 | 90.7 | 5.77 | 468k |
| T9 | 6,413 | 2.525 | 20 | 164.3 | 5.23 | 604k |
| Total | | | | **364.6** | **30.99** | **1,675k** |

Independent check without the fit. Use A, B and C meshes only between
1.6–4, 4–9.7 and 9.7–16 km respectively. They need 128, 25 and 7 pages.
At one eighth density and load radii 5, 12.125 and 20 km, **Sky alone**
uses 65.1 + 74.7 + 56.9 = 196.7 MB and contributes 407k + 464k + 238k
= 1.109M triangles to that view. Add seven eighths of the old T6–9
model (182.4 MB × 7/8) and get 356.3 MB before Sky's 1–1.6 km gap.
This is one feasible selection policy, not a lower bound.

For a complete stress case assume Sky T0–5 counts of 2.30, 1.60, 1.10,
0.85, 0.65 and 0.50 million. These are invented test loads, starting at
the plan's one-third cut. With the same old distribution elsewhere and
outer radii 31, 62, 125, 250, 500 and 1,000 m before prefetch, add
40.8 MB, 40.21 kB/m and 228k triangles. Results follow.

| Case | Geometry MB | Slots needed | Slots available |
|---|---:|---:|---:|
| Laptop, 768 tris/page | 405.4 | 24,742 | 32,768 |
| Laptop, 550 tris/page | 537.7 | 32,817 | 32,768 |
| Phone, distances × 0.7, 768/page | 198.6 | 12,124 | 8,192 |

At one physical pixel the desktop model reaches **968 MB** even after
clipping the 34 km outer disc to all 6,561 cells. No extra segment pages,
lookahead capsule, retirement delay, roads or props are charged here.
The near counts also imply 9,531 Sky pages, 156.2 MB raw or 64 MB at
41% wire, over the 52 MB zone limit before textures. Cutting the finest
mesh to one third does not cut the entire hierarchy to one third.

**Change.** Define pools in MiB. The listed rows total 662.64 MiB
(694.83 MB) and 256.64 MiB (269.11 MB) using the actual world records.
Run a page-by-page residency simulation over the seeded layout before
locking limits. Charge dependency closure, reservations, in-flight slots,
actual segment waste, and page bounds. Require peak occupancy below 85%
of 32,768 slots as a proposed safety margin. Publish a separate phone
cook or cheaper far representation. Merely scaling distances fails here.

## 3. Independent page morphs can tear or draw a surface twice

**must fix before building** · §§6–7, 10

**Claim.** Locked group borders and a two-byte target suffice. They work
for one legal collapse with an unchanged boundary. Regrouping changes
which edges are boundaries. Suppose fine groups A and B share edge L–M–R.
Their coarse clusters are regrouped together in C. C's next simplification
removes M. A arrives while C is still halfway through restoring M, and B
is late. A's locked M is at full height while C's M is halfway down. A
2 m offset leaves a 1 m crack, about 17 px at 100 m. If A's coarse
triangles span two parent pages and only one is masked, part draws twice.
Suppress both entire parents and B can disappear.

The Sky voxel skin also changes topology. A sealed opening cannot generally
be reached by mapping every child vertex to another vertex in its page.
At T4/T5 even the final vertex word changes from UVs to lighting. Matching
positions does not reproduce the parent's colour, mip or shading.

**Change.** Encode the complete replacement relation between cluster sets,
including cross-page dependencies and exact parent shading. Only refine
when every covering parent is resident, fully expanded and pinned. Replace
exactly its covered triangles atomically at zero weight. Hold shared edges
at one canonical snapped position and weight. Reverse in dependency order
before eviction. Split groups that span incompatible materials. Give
remeshed islands, props, road joins and world blocks explicit transitions
or recook them with compatible topology. A subpixel opaque swap can still
flash a high-contrast pixel.

Force all arrival orders across **three levels**, pause mid-morph, reverse,
evict and reuse the same slot. Compare edge coordinates, coverage, depth
and colour at identical poses. Require zero unmatched edges, missing or
double-owned triangles and stale publications. Do this before freezing
the 16 KiB layout.

## 4. The renderer can overflow before it runs out of time

**must fix before building** · §§7–8

**Claim.** Two million triangles fit 20 MiB of lists and tables.
Three 32-bit indices per triangle need 24 MB = **22.89 MiB** alone.
32,768 × 48 bytes adds 1.5 MiB for one resident table. Sixteen-bit global
indices cannot address this pool. A shared vertex address alone cannot say
which copy, transform or morph weight to use. The same Sky page may be
close in one placement and distant in another.

The worked view already has 1.903M triangles before facing and occlusion.
From the centre, another (6,561 − π × 16,000²/A) / 4 ≈ 1,005 cell
equivalents remain to the edge, almost all within 32 km. At 224 each
that gives **2.13M candidates** before roads and foliage. At 0.7 distances
the first ten tiers alone give 933k against the phone's 600k. Sharing
saves storage, not triangles. Measure actual survivors separately.

**Change.** Reserve at least 32 MiB for the desktop output and budget
tables, scratch and multiple live copies separately. Count, prefix-sum
and scatter into one bounded allocation with per-material ranges. Pack
a visible-cluster instance ID and local vertex into each index. Fetch the
page, placement and morph state through that ID. Instance repeated trees
and far meshes directly. Before emitting, choose a complete coarser cut
if capacity is exceeded. Never truncate a list. Count this as a quality
failure in acceptance. Specify a separate depth order for blended surfaces.

## 5. The 224-triangle record is a fallback, not a proven horizon

**must fix before building** · §§6–7

**Claim.** One 4 KiB record suffices beyond 16 km. Using the ordinary
layout, 128 × 20 + 224 × 4 + 32² bytes even at one byte per texel
= 4,480 bytes before headers. A special encoding is missing. At 16 km
the zone spans 53 physical pixels at the example resolution. The 32-wide
tile undersamples it. The measured Sky C mesh misses by 1.03 physical
pixels there. The B–C slope suggests about 2,145 triangles at 16 m and
718 at 32 m. Extrapolating down to 224 implies 67 m error, about 7 px.
That extrapolation is a warning, not evidence of the actual 224 mesh.

Pine's canopy towns reach 210 m, about 22 px at 16 km. Painting them
onto the ground erases their skyline. No Pine simplification curve exists.
I would accept neither room at 224 without a new bake and comparison.

**Change.** Keep a small world record for indexing and immediate coverage.
Pin shared Sky C, test a 2.1k successor and a 700-triangle distant mesh.
For Pine test 512, 1,024 and 2,048 triangles of closed crown masses with
separate great tree and town silhouettes. Start at 64² filtered colour
with distinct top and side shading. Compare against source at 16, 24,
32 and 45 km from above, below and at the horizon, including block joins.
Pick the cheapest passing tier per view. At 25 km looking down with
90° × 60° angles, 3,293 cell centres are in the W band on the centred
grid. Using Sky C for one eighth and 224 elsewhere already costs 2.59M
triangles there. The 2.1k version gives 1.53M before B1 and Pine upgrades.
Do not substitute C everywhere. Charge distinct far payloads in the
unshared run or declare it a separate test with shared roots.

## 6. The upload cap is real. The quoted traffic is not a bound

**must fix before building** · §7

**Claim.** At 100 m/s expect 2.6–7.7 MB/s and 46–148 kB/frame,
with similar demand at altitude. The original arithmetic mostly checks
out for the old inputs. (37 + 19) × 100 / 120 = 46.7 kB/frame and
(159 + 19) × 100 / 120 = 148.3. Those figures assume one new set of
textures per pitch and perfect use of fetched pages.

The worked geometry takes 71.20 kB/m. A 512² ASTC 4×4 layer including
all mips takes 349,552 bytes. At 16 materials × 2 layers / 562.5 m,
add 19.89 kB/m per new row of cells. Using the report's approximate
41% geometry and 60% texture wire ratios gives the following at 100 m/s.

| Fresh rows | Raw kB/m | Wire kB/m | Wire MB/s | Upload kB/frame |
|---|---:|---:|---:|---:|
| 1 | 91.09 | 41.13 | 4.11 | 75.9 |
| 3 | 130.86 | 64.99 | 6.50 | 109.1 |

Three rows is a scenario, not a maximum. A 192-layer array fits six
complete zones. A moving 3 × 3 set needs 288 layers, about 96 MiB.
One useful page per 16-page segment can amplify decoded traffic 16×.
That affects upload only if unused pages are uploaded too.

**Dive.** The plan gives endpoints without a speed function. Test
v = 0.3 × height clamped to 100–2,000 m/s. In the same flat model, a
tier with ground footprint M bytes has M × max(0, 1 − h²/R²) loaded at
height h. From 16 km down, assuming the 59.1 MB already due at 16 km
has arrived, add 405.4 − 59.1 = **346.2 MB raw, 142 MB wire**.
Time = (16,000 − 6,667)/2,000 + ln(20)/0.3 + 333/100 = 18.0 s.
That averages 7.9 MB/s wire. Cold from above 20 km requires the entire
405.4 MB. The old 51 MB figure cannot size this flight.

The instantaneous rate is the sum of 2Mhv/R² over active tiers. Just
below 5 km that is **57.1 MB/s raw**, 23.4 MB/s wire, or 476 kB/frame
before textures. The cap is 32 pages × 16,384 × 120 = 62.91 MB/s.
At 550 triangles/page the same calculation gives **78.7 MB/s**, or
656 kB/frame. Maintaining the prefetch radius then requires starting
earlier or reducing demand. A local burst can be
sharper still. Over Sky's centre, descending from 2,500 to 2,487.5 m
opens a 250 m radius in T6 in about two frames. Uniformly spreading 293
pages over the pitch gives 293 × π250²/A = 182 pages against 64 uploads.
This is **demand entering prefetch**, not necessarily a missed deadline.
The 2.5 to 2 km approach buys ln(1.25)/0.3 = 0.74 s to clear the queue.

**Change.** Specify the speed curve relative to nearby surfaces, including
sideways approaches to towers and undersides. Schedule by time to first
nonzero morph, with all-direction coverage for reversals. Replay actual
segments through fetch, decode and upload queues. Log useful/requested
bytes, worst 2-, 16- and 120-frame windows, outstanding credits and
deadline slack. Require zero late pages on localhost under both byte
and 0.5 ms limits. Inject delay separately. Pin minimum mips and budget
texture residency by layer and mip, including replacement overlap.

## 7. A different URL does not prove bounded, independent streaming

**must fix before building** · §§2, 4, 6–7

**Claim.** Different filenames eliminate reuse and fixed pools establish
flat memory. A content-hash cache can reunite identical files. Equally
dangerous, 3,972 T9 cells × 0.25 MB raw directories is **993 MB** outside
the ledger if every nearby file needs its directory. Loading all 6,561
would cost 1.64 GB. Even a 1 kB leak per frame grows 432 MB/hour.

**Change.** Adopt the format report's stamped cell bytes, per-cell digest
chain and independent GPU keys. Verify zero cross-cell hits, read counts
and visible stamps. Distinguish repeat-lap disk hits from a cold run.
Put the compact far index in the world file and page finer directories.
Charge CPU metadata, Wasm heaps, transferable copies, queued responses,
GPU staging and targets separately. A worker transfer avoids one copy,
not the cost of getting bytes out of Wasm and into WebGPU.

Reserve bounded credits before fetch. Tag each completion with content,
slot generation and device generation. Delay reuse until prior reads are
ordered before overwrite. Budget retirement every frame. Inject reordered
responses, cancellation, corruption, queue saturation and device loss.
Measure renderer and GPU process footprints separately at matched lap
positions, including peaks and trend. The 5% endpoint test alone allows
about 35 MB/hour on the stated laptop allocations. Keep the phone's
actual memory and presentation tests independent of laptop emulation.

## 8. Compute culling is plausible. Four milliseconds is unproven

**can be settled by a test** · §§8, 10

**Claim.** The 4.8 versus 0.5 ms result supports the draw design.
[Platform §3](platform.md) timed tiny triangles from encoding to GPU
completion. It did not compact or shade two million triangles. Index
write plus read alone is 48 MB/frame or 5.76 GB/s at 120 Hz, excluding
vertex pulls, atomics and shading. Four 128 MiB geometry bindings consume
half the default eight storage buffers per stage. Check the actual device
limits and binding map against the [WebGPU limits](https://www.w3.org/TR/webgpu/#limits).

**Change.** Benchmark on visible Chrome with the shipped worker path.
Compare one indexed indirect draw per material class after compaction
against fixed instanced draws for shared meshes plus compacted unique
geometry. Neither requires multi-draw. Use real packed fetches, two
placements of one page at different weights, all materials, one dominant
material, heavy cutout overdraw and simultaneous 32-page uploads. Include
backface tests conservative under morph, wind and double-sided foliage.
Measure count, scan, scatter, raster and finish separately. Require
combined p99 GPU ≤4 ms, CPU ≤3 ms including upload ≤0.5 ms, zero overflow
and the §2 presentation marks. Time a no-cull reference as a control.

## 9. A stable seed cannot preserve foliage coverage by itself

**can be settled by a test** · §§5, 7, 10

**Claim.** Shrink some plants, widen others and switch to pictures.
Pine has 10,761 trees, averaging 44.8M / 10,761 = 4,163 triangles near,
493 middle and four on cards. Even uniform density in a 90° sector to
150 m gives π150² × 10,761 / (4 × 500²) = 761 trees or 3.17M near
triangles. For comparison, near to 31 m, middle to 84 m and cards to
250 m give 135k + 101k + 7.5k before overlap and ground cover.
These are stress examples. Real groves are uneven.

An 11 m oak spans 125 px at 150 m and 14 px at 1.3 km on this laptop.
At 120 m even 0.4 m grass spans 5.7 px. The village measured meadow
colour changing from (77,82,34) to (52,59,29) without grass. A fixed
list does not fix that brightness wave, changing depth, view selection
or silhouettes. Sky's 522,340 tufts alone need 8.36 MB at 16 bytes each,
well beyond the format's 0.5 MB expected instance allowance.

**Change.** Keep the real dense Pine grove and village crop edge from
the early experiment below in the step 2 flight.
Preserve projected coverage, wind phase, crown depth and shadows. Blend
neighbouring view samples including top and bottom. Mix bare and vegetated
ground by actual coverage. Use spatially distributed stable subsets.
Test grazing light, overhead spins, below-canopy climbs, stops and reverse
passes at multiple pixel offsets. Reject visible shimmer, density rings
or silhouette jumps. Include both sides of fades in GPU counters.

## 10. The decisive experiment belongs before the stand-in flight

**can be settled by a test** · §§2, 7, 10

**Claim.** Stand-ins settle the hard part and a full-detail replay detects
pops. A representative Sky bake, Pine cutouts and a road join must survive
the **same** frame. The eight rooms total about 90M placed triangles per
set, roughly 74 billion over 820 sets before grass. An all-source replay
of the world is impractical. Ordinary motion also changes pixels. At
100 m/s the camera moves 0.83 m per frame, enough for roughly 142 px of
lateral motion at 10 m depth. Block differences can miss a swap in that
motion or reject correct disocclusion.

**Change.** Keep step 1. Add a short step 1b before building the full
streamer. Cook the real three-level island, canopy and verge slice. Replay
one deterministic flight with all required pages pinned, then streamed,
then with one parent delayed through a reversal. Use the same timestamps,
wind, exposure and camera. Require identical selected coverage and images
in the first two runs on time. In the delayed run require continuous
coverage and a reversible handoff. At each switch render both alternatives
at the same pose. Compare ID, depth, silhouette and linear colour against
offline source crops. Separately count holes with an independent coverage
mask. A missing object in both runs otherwise passes.

Also fly through a wall into Pine's sealed mine. Portal-only scheduling
has **zero** approach time through a nonexistent door. Preload by distance
to interior bounds in free flight and define which surfaces hide it from
outside. Validate the frame trace with deliberate stalls and a filmed
worker-canvas counter. In one hour 99.9% allows 432 missed refreshes.
Count repeated presentations, report the worst interval and window,
and do not exclude first visits.

## 11. Keep streaming, for the right reason

**can be settled by a test** · §§6–7

**Claim.** Full residency costs 620 MB and stops working at zone ten.
That is 9 × 69 MB including later assets. The format's God-mode estimate
is 9 × 60 = 540 MB raw before common costs. There is no tenth-zone cliff.
But the measured 21.3M unique source triangles × 21 bytes ≈ 447 MB
already exceed my earlier 64 MiB geometry target by 6.7× before extra
tiers. The proposed 16 MiB cold boot is unsupported at this fidelity.

**Change.** Pin shared far pages in normal mode. The worked T6–9 set for
Sky and seven old-average templates is (413 + 7 × 21) × 16 KiB =
9.18 MB before the village. Including T5 raises it to 22.75 MB. Replace
the vague 8 MB claim with actual cooked counts by tier. Stream finer
levels and retain the independent stress run. Use the pinned run as the
control for isolating selection, rendering and scheduling faults.

## What checked out

The 45.5625 km pitch extent, 31.640625 MiB world-record sum, 32-page
upload ceiling and 8.33 ms interval check out. One long-lived renderer,
fixed application pools, parent coverage, pipeline warm-up and a visible
Chrome test before production art all address documented failures. Keep
them. The reports establish no measured 120 Hz result for this scene.
