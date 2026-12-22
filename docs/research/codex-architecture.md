# Wildshard Engine 2 — fly from orbit to the road

**Make the first flight work with the network unplugged.** There are 6,561
placements but only eight distinct zones, a grassy village and a road kit.
Bake a phone edition of each once. Keep every visual tier of that edition on
the GPU. Stream the list of things to draw each frame. A dive into a zone
never visited before then needs no extra asset work compared with a return.

This is a proposal. All budgets, rates and pass marks below are estimates
or targets, with no device results claimed. The first build has one Rust
camera, no physics, characters or simulation server. The two immediate ways
it can fail are Safari presentation cadence and the quality obtainable per
byte of unique art.

## Prove the display first

Run a changing frame number through a minimal WebGPU canvas on an actual
iPhone 17 Pro and desktop Chrome on a 120 Hz display. Measure foreground
requestAnimationFrame intervals and film the display at 240 fps to count
distinct presented numbers. Run stock Safari first. Record OS, browser,
power mode, display settings and temperature conditions.

If capped, disable Low Power Mode and Limit Frame Rate. Where available,
turn off **Prefer Page Rendering Updates near 60fps** under Settings →
Apps → Safari → Advanced → Feature Flags, reopen Safari and repeat.
See the [setting walkthrough](https://www.macrumors.com/how-to/enable-smoother-120hz-browsing-in-safari/)
and [WebKit device reports](https://bugs.webkit.org/show_bug.cgi?id=173434).
The page cannot force this. Two submissions per callback or a worker timer
cannot prove two presentations. A flag-only success qualifies a configured
demo. Stock 120 remains failed if stock presents 60. Keep flight speed
time-based at either cadence.

## What a distant zone looks like

Use a finite 45,562.5 m square including half roads at the perimeter. Keep
the centre unique. Show the actual perimeter from above. At 64° vertical
field of view the entire square fits in landscape looking down from 36.5 km.
At 720 pixels high the focal length is 576 pixels. A 500 m zone spans
7.9 pixels there, 29 at 10 km, 144 at 2 km and 576 at 500 m, face-on.
At the top, spend pixels on the colour pattern, road continuity, roof
clusters, water and ridgelines. A single tower can still break the horizon
in a shallow view at the same range.

Keep the parent coverage rule from the current engine's
`src/client/engine/world/tileStreamer.ts`. Replace the upright, azimuth-only
quad in `src/client/game/grid/farImpostorView.ts`. Looking down sees its
edge. Use one continuous family of textured 3D meshes, visible from above,
beside and below.

| Representation | Initial triangle allowance | What survives |
|---|---:|---|
| Whole-grid view | 32 per placement on average | Relief, roads, peaks |
| Distant cell | 128–512 | Roof masses, shores, cliffs |
| Neighbour | 1–6k | Bridges, canopy, island undersides |
| Close | 1–8k per visible patch | Facades, props, foliage |

These are starting costs, never distance switches. At the top, 6,561 × 32
is 209,952 triangles including road shares. At 10 km a 16:9 view straight
down covers about 880 cell areas. At 2.5 km it covers 55. Budget for the
oblique view that sees several scales at once. Give a flat grassland fewer
triangles and spend the difference on a complicated skyline.

Bake filtered surface colour, ambient occlusion and fixed sun shadows into
charts with padded mip levels. Keep tall landmarks as separate solids at
every scale where their parallax matters. Exclude them from the ground
colour bake to avoid duplicate roofs. Preserve average leaf coverage in
mips and merge distant trees into crown volumes. Paint roads into the same
filtered far footprint at subpixel widths so the grid doesn't flicker.
Use a shared atmospheric colour curve with a nonzero contrast floor even
across the 64.4 km diagonal. No distance cutoff inside the grid.

The importer must separate scenery from territory. Cratefall's
`src/world/vista/beyond.ts` builds land outside its square. Trim it and fit
the rim to a shared road edge. Preserve Sky Reach's tapered island keels
(`world/island.ts`), Driftwood's Dry Deep (`world/terrain.ts`) and Mossgate's
per-triangle openings and ceilings (`world/heights.ts`). A single height
per horizontal sample would seal or erase them. Use the trailer's eight
as the working roster, with Driftwood and the village. Confirm the roster
before baking, since the older 3 × 3 plan also includes Nine Dragon.

## Make changes invisible

Subdivide each template into 125 m groups, then 62.5 m patches with
separate vertical bounds for stacked surfaces. Split dense patches again.
Give each road strip and junction one owner. Weld shared boundary samples
in integer coordinates. Build parents by constrained edge collapses.
Store each child's position on its parent, matching shading attributes,
and the maximum displacement including quantisation. Lock shared borders
or use the same collapse and weight on both sides. Never collapse a cave
mouth, arch or gap between islands into a solid sheet.

Project that error into pixels using focal length times displacement
divided by nearest positive view depth. Inflate for off-axis projection,
refine near-plane intersections, and test silhouettes from grazing angles.
Start the finer mesh exactly on its parent at 0.3 px, smoothly restore its
shape by 0.7 px, and release it below 0.2 px on retreat. Evaluate from the
current camera every frame, including the first frame after a reversal.
Draw one surface throughout. Blend parent and child material samples with
the same weight in linear light. Keep thin, high-contrast features until
their filtered contribution agrees. Reject a bake whose topology requires
a visible handoff. A timer-based fade after arrival would expose late data.

## Renderer and memory

Rust/Wasm drives one WebGPU canvas and one depth buffer. Subtract the
camera in double precision before emitting float instance offsets. Use
reversed floating-point depth with an infinite far plane. Cull a fixed
hierarchy of placement bounds against the frustum, descend only where
projected error demands it, then compact visible copies by template,
mesh level and material. Instance the far grid in roughly nine draws per
level. Merge small nearby props by patch and atlas. Draw opaque surfaces
front to back, then limited cutout foliage, water and sky. Use baked light,
one shared palette shader family and prewarmed pipelines. Avoid full-screen
post chains and shadow-map redraws in this build.

Target 1280 × 720 equivalent pixels on phone, preserving aspect ratio,
and 1920 × 1080 on desktop. Start at 350k visible triangles and 120 draws
on phone. Record actual worst views. If over budget, simplify the bake
or reduce overdraw. Dropping the last visible cells fails the demo.

| Overlapping work per 8.33 ms interval | Target ms |
|---|---:|
| CPU input and camera / selection / encoding and submit | 0.3 / 1.2 / 1.5 |
| GPU far / near opaque / leaves and water / finish | 1.5 / 2.5 / 1.2 / 0.8 |

CPU and GPU process successive frames concurrently. The longer lane leaves
2.33 ms for variability and presentation. Measure wall intervals as well
as GPU timestamps where supported. Cap outstanding submissions at two.
Count a skipped frame as a miss.

| Fixed allocation | MiB |
|---|---:|
| Main Wasm including hierarchy, lists and scratch | 48 |
| Two decoder Wasm heaps plus transferable pool | 24 + 8 |
| GPU geometry including morph data / textures including mips | 64 + 40 |
| GPU instances / targets and depth / upload staging | 8 + 24 + 8 |

That is 80 MiB CPU and 144 MiB GPU under application control. Account for
both on unified memory. Browser, compositor and driver overhead require
separate device measurements. A 16-byte placement record costs about
103 KiB for the grid. No per-copy scene graphs or travel history.
Fix Wasm maximums at startup. Preallocate frame lists, three rotating
buffer slices and bounded counters. Reuse only after queue completion.
Charge bytes before decode, including temporary copies. Fail oversized
content offline. On device loss invalidate the generation, release old
handles and rebuild from cached packs. Record that interruption separately.

Give the baker a concrete geometry test. At 24 bytes per vertex and two
indexed triangles per vertex, 64 MiB holds about 1.86 million vertices
including indices, before padding and metadata. Reserve a quarter for
coarser levels and shared assets. That leaves roughly 155,000 unique
fine vertices per template on average. Reuse trees, buildings and rocks
by transform. Measure unique storage and visible triangle counts separately.
Budget textures by actual device format and mip chain. Ship small palette
maps and tiled detail if block compression is unavailable.

## Shards, workers and bandwidth

One versioned world index holds the placement array, pitch, template hashes
and road rules. Each immutable shard has a 64-byte little-endian header
with magic, version, feature bits, bounds, directory offset, count and
total length. Each 64-byte directory row contains type and codec (2 bytes
each), page ID (4), offset (8), stored and decoded sizes (4 each),
dependency start and count (4 each), and a 32-byte digest. Align payloads
to 16 bytes. Publish independently compressed pages as hash-named objects
through Cloudflare so fetching one never depends on HTTP Range support.

Chunks hold bounds and error trees, child ranges, dependency IDs, mesh
streams, material tables, texture mip blocks and prop transforms. Use
patch-local 16-bit XYZ, octahedral normals, 16-bit UVs, parent deltas and
local 16-bit indices. Split before index overflow. Validate sizes, offsets,
indices, hashes, finite bounds and acyclic dependencies before publication.
No scripts or supplied shaders. Run donor generators offline only.

Keep input, animation callbacks and WebGPU submission on the main thread.
Two dedicated workers fetch and decode into reusable transferable buffers
with separate Rust/Wasm instances. No shared-memory or worker-canvas
dependency. Allow four fetches, 256 KiB stored and 1 MiB decoded per page.
Order by world coverage, village, then remaining detail. Cancel obsolete
fetches, check generation between pages, recycle stale replies and return
credits only when buffers return. Suspend on hide and reset time on resume.

Target 16 MiB cold including Wasm. At 10 Mbit/s with 8 Mbit/s usable
and 100 ms RTT, transfer alone takes 16.8 seconds. Put the overview and
boot code in the first 2 MiB. Show that live view as soon as ready, with
no loading screen. Cache immutable bytes and report time to free flight
honestly. **This trades startup for zero loading during flight.** Do not
claim instant cold entry. Enable unrestricted control once the full edition
and pipelines are ready. A warm cache still needs decode and upload.

For comparison, later optional detail at 128 KiB per fresh 62.5 m patch,
three patches across, costs 3 × speed / 62.5 pages per second on axis
before reuse. Pitch here includes the road (562.5 m). Diagonal travel
can cross √2 times as many grid lines.

| m/s | Seconds per pitch | Axial Mbit/s | Diagonal Mbit/s |
|---:|---:|---:|---:|
| 30 | 18.75 | 1.51 | 2.14 |
| 60 | 9.38 | 3.02 | 4.27 |
| 100 | 5.63 | 5.03 | 7.12 |

At 100 m/s a three-page row needs 0.39 s plus RTT, decode and upload.
Start at least two seconds ahead along swept velocity, prioritise earliest
visible deadlines, cancel after turns and keep the resident version on
misses. An unpredictable dive can expose many rows together. Required
flight traffic after startup is zero at all three speeds.

## Later multiplayer

Wrap cell indices modulo 81 for endless travel, using nearest periodic
offsets across seams. One Rust process shares immutable collision per
template. Run authoritative movement at 60 Hz with swept tests, client
prediction and replay. Keep one player through road/spirit and zone/hero
changes. Derive trains from tick and track. Support climbing, jumps,
boards, flight, mounts and boats with typed parameters. Avoid the old
`server/game/grid/simulation.ts` whole-world capture path, whose comments
report 122–134 ms stalls.

Use binary [Cloudflare WebSockets](https://developers.cloudflare.com/network/websockets/)
with heartbeat, resume and bounded queues. Query nearby 3D buckets, retain
the nearest 32 peers with hysteresis and interpolate snapshots. At 20 Hz,
32 × 20-byte states plus 24 bytes costs 13.28 kB/s down per player.
30 × 16-byte input batches cost 480 B/s up, before framing. Replace unsent
snapshots and reconnect slow readers. Reserve 64 KiB application state per
connection. Start with four cores and 4 GiB on the shared VPS.

## Build order and kill tests

1. **Display.** For 60 seconds require at least 119 distinct frames/s on
   average and p99 intervals ≤9 ms. Report default and configured separately.
2. **Worst views.** Fill all placements with alternating dense forest and
   floating islands. Sweep overhead, horizon and underneath for 20 minutes
   unplugged. Require the same cadence in every minute, zero intervals
   above 16.7 ms and no missing visible cells. Repeat in Chrome.
3. **Art and transitions.** Bake the hardest two donors first. Compare
   matched poses against full detail, then review slow oscillations, snap
   turns and 2 km/s dives at normal speed and frame by frame. Require zero
   visible pops, cracks or lost landmarks and ≤1 px silhouette deviation
   at handoffs. At each switch render the same pose twice, forcing each
   side of the switch with identical lighting and wind. Require matching
   coverage and ≥99.9% of affected pixels within 2/255 per colour channel.
   Compare cell IDs against an uncapped depth reference to catch missing
   neighbours hidden by haze. Repeat for every template within the byte caps.
4. **Residency.** Cold start on the shaped link in ≤22 s, disconnect,
   fly two hours, reverse repeatedly and cycle visibility. Require zero
   fetch dependencies, allocation overflows or reloads, flat pool counts
   and under 5% process-footprint drift between matched final-hour laps.
   Inject corrupt pages and device loss separately. Require safe rejection
   and successful recovery respectively.
5. **Later server.** Test 500 clustered and dispersed bots under those
   resource limits. Require p99 tick under 12 ms, bounded queues and no
   increase above 5% in the live game's p99 latency.

## Three decisions I would revisit

1. **Full residency.** If the best ground views cannot fit or startup
   misses, try local compressed storage and bounded GPU pages. Require
   the same blind dive test before accepting it.
2. **Mesh-only horizon.** If the grazing view exhausts GPU time, test
   depth-bearing multi-angle images for distant clusters. Keep geometry
   wherever parallax, undersides or silhouette tests fail.
3. **CPU selection.** If selection exceeds 1.2 ms p99, compare a WebGPU
   compute pass writing fixed indirect batches. Switch only if total frame
   time improves and visible coverage matches the CPU reference.
