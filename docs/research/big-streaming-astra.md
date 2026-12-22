# A world priced by the next second of flight

## 1. Answer in ten lines

1. Publish continuous world coverage and optional local detail separately.
2. At 500 m/s a zone goes by in 1.125 s. The mean current file is 76.39 MB.
3. Even one new file per crossing costs 543 Mbit/s before turns or neighbours.
4. Move five-by-five windows of small meshes at doubling scales. Keep one root.
5. Budget 16 KiB per zone and 8 KiB per larger square for coverage.
6. At 4 Mbit/s this covers any turn given the service bounds below.
7. At 50 and 500 add up to 256 KiB and 2 MiB per incoming zone respectively.
8. Cold targets for 81² are 8.24, 3.35 and 2.60 s including a 1.5 s allowance.
9. Cap owned desktop buffers at 448 MiB, phone at 224 MiB. Measure process cost separately.
10. Promise continuity, subject to the cook tests. Full fidelity at every speed is unproved.

## 2. Design

The camera can spin in one frame. It travels only 4.17 m in that frame.
Keep all directions covered and predict translation only to spend spare bytes.
A slow or stopped player accumulates detail. A fast player sees a version we
can actually deliver. Show the same mountains, roads, skylines and light in both.
That is an authoring and acceptance requirement. Today's distant meshes alone
fail as a near view. If the unchanged pixel rule is mandatory, fail the build
or raise the line requirement. A scheduler cannot manufacture missing surfaces.

Use the nested windows of [geometry clipmaps](https://hhoppe.com/geomclipmap.pdf),
with independent coloured 3D meshes for overhangs and buildings. Borrow the
[cooked regional proxy](https://dev.epicgames.com/documentation/unreal-engine/world-partition-hierarchical-level-of-detail-in-unreal-engine)
idea. Build each parent offline from four children, preserving outline, depth,
border heights and landmark identity. A distant island remains geometry when
the camera flies under it. Never average a bridge into the ground.

A 256 B bootstrap descriptor suffices before choosing a view. Reserve 32 B for
magic, version, scale, levels, flags and grid extent, 32 for spawn and epoch,
32 for immutable revision, 32 for root digest, 128 for limits and defaults.
Pad to 128² or 1024², infer children by coordinates. Outside is a known
empty tile. Address by revision, level and integer x,z. No placement list,
global names, negative cache, visited set or per-kind vector. A flat 32 B
directory would be 209,952 B or 32 MB for a million. The current 4 KiB far
records alone would be 25.63 MiB or 3.81 GiB if all different.

Pin one 8 KiB root. Hold 25 tiles per level from zone width up to half the
padded side, at most 10 levels plus root for both sizes. Charge empty slots too.
For larger worlds freeze the top scale and use a moving regional horizon beyond
it. Seeing every arbitrary feature at unbounded distance is impossible at fixed
cost. Keep integer cell plus local metres as in `stream/pos.rs`.

Proposed bytes, little endian, including references and padding.

- Both kinds start with 256 B. Use 32 B for key, counts, bounds and error,
  64 B for four 16 B child digests, 32 B for detail root hash, 64 B for
  sky, sun, fog and ambient colours, 64 B for a short label or name key.
  Fetch directly by revision. Verify against the parent before publication,
  down from root. Quarantine until verified. At first use a point 0.7 W
  away is only 0.35 parent widths away, inside the parent’s ready region.
- Regional tile has 7,936 B left for local quantised points, indexed
  triangles, edge joins and correspondence. Repack the 8 KiB block.
- Leaf has 4,096 B for WRLD, 4,096 for a coloured ground grid, 4,096 for
  conservative flight obstacles, 3,840 for silhouettes, transitions and lights.
  These are design limits. Cook and check every crossing including stacked
  roads. A failed fit requires a better proxy or a more expensive edition.
- Detail is a spatial tree of separately fetched 4 KiB directories, each
  with a 64 B header and 84 × 48 B entries. Reuse segment offset, sizes,
  codec and digest. Bound fanout, depth (8), output (16 × 16 KiB), dependency
  count and decoded workspace. Include material, instance and shader costs
  in each replacement. Split shared models by content key, charge cold misses.
  Ship a complete first cut before refinements. Never fetch a whole model
  catalogue, shader library or zone to interpret one group.

### A turn bound independent of the route

At width W start each axis centred on the spawn tile. Shift its centre by
one W only when the camera is a full W from that centre. This hysteresis is
important. Crossing a line back and forth cannot repeatedly reload a strip.
Each axis adds at most five tiles per shift, with at least W/500 seconds
between shifts on that axis. At the threshold the new strip starts 1.5 W away.
Ask then. Start showing it at box distance 0.7 W, finish by 0.5 W. This gives
0.8 W / 500, or 0.9 s at the leaf, for *any* turn. Use horizontal distance
even on dives. At most one 120 Hz tick is lost to detection. Charge both axes
even for simultaneous shifts. Keep the intersection including pending jobs.

Assume useful payload at 80% of nominal and a further 200 ms per strip for
request latency, queuing, validation, decode and publication combined. This
requires concurrent service with bounded interference. It is a test condition,
not a browser guarantee. Reserve per **axis** as follows.

- Leaf, 120 KiB/s. Five × 16 / 120 + 0.2 = 0.867 s, leaving 25 ms after a tick.
- Level j ≥ 1, 28 / 2^(j−1) KiB/s. First parent takes 1.629 s of 1.8 s.
  Doubling transfer time at each step still fits. Total below 352 KiB/s
  (360,448 B/s) including leaves, against 400,000 B/s on the slow line.
- On 50 add 2 MiB/s per axis for five × 256 KiB. On 500 add 16 MiB/s per
  axis for five × 2 MiB. Both take 0.625 s plus overhead, concurrent with
  coverage. Totals below 5 and 50 MB/s respectively. These are alternative
  first cuts including tables, solids, tiles and baked materials. Reject
  over-budget cuts. Optional closer refinement gets only unclaimed service.

Serve strips as one framed response per axis and level, records in order of
use. Bound to 20 coverage streams and two detail streams, subdivide detail
into ≤128 KiB frames. A revision-aware edge can gather five immutable objects
or prebuild row and column runs. Test delivery shares on the wire. Browser
fetch priority alone cannot enforce them. Cancel optional transfers on a
fall in goodput, account for bytes still in transit, downgrade immediately,
upgrade only after refilling all directions. On plain static hosting use
parallel objects and measure the extra waits before claiming the bound.

For a lone extra request add these metres to its use distance, rounded up.
Use 500 × (0.2 + bytes / useful B/s). For a queue use outstanding bytes
ahead, remaining service and measured tail latency instead. Never reserve
the same bandwidth twice.

| Extra work | 4 Mbit/s | 50 | 500 |
|---|---:|---:|---:|
| 16 KiB sky or table | 121 | 102 | 101 |
| 128 KiB segment | 264 | 114 | 102 |
| 256 KiB material set | 428 | 127 | 103 |
| 2 MiB solids or geometry | 2722 | 310 | 121 |

Admit by earliest possible arrival at the swept bounds, then benefit per byte.
Include ancestor and texture closure, the next mover pose and its stopping
distance. Keep the current complete cut until its replacement and joins are
ready. Morph shared vertices and edges using world coordinates and parent
targets. Fade unmatched coverage with complementary stable masks over ≥100 ms.
Reverse before eviction. If late, stay on the ancestor and its texture mip,
baked light and sky. Never step instantly to a late result. A long outage
eventually leaves just the root. Keep free flight responsive. For physical
travel only allow reachable space proved clear. Brake before the unverified
frontier using reaction distance plus v²/(2a). Never turn missing data into air.

### Ownership from origin to display

Publish immutable snapshots over HTTPS. Revalidate the tiny revision pointer.
Cache content keys for a year with immutable HTTP responses, tolerate zero
retention. Use identity-encoded packed data. For old shards require matching
[206](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests), Content-Range, length and hash. Cancel ignored ranges at headers. Cap
even chunked reads before allocation. [Cache.put](https://w3c.github.io/ServiceWorker/#cache-put)
rejects 206. Use whole 200 objects only. Keep the running revision until
a new boot set verifies. No mid-flight mixture.

Use one dedicated I/O worker with [OPFS sync handles](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle)
(two open files, close older on rotation). Use 8 MiB files and 128 KiB
blocks, two for larger legacy segments, small records packed together. Keep
a fixed clock index keyed by digest with offset, length, generation and
checksum. Verify, append, publish. Recheck hits, treat torn writes as misses.
Rotate the coldest unpinned file, never require a second copy of the cache.
On lock conflict use read-through network. No disk wait on the draw thread.

[Chrome](https://web.dev/articles/storage-for-the-web) and
[Safari 17+](https://webkit.org/blog/14403/updates-to-storage-policy/) can
allow up to 60% of total disk per browser origin, with overall limits around
80%. These are ceilings shared across storage APIs. Free space, eviction,
private sessions and inactivity can make actual availability zero. Sample
estimate(), request persistence opportunistically, cap at the smaller of
512 MiB Mac or 96 MiB phone and one quarter of estimated headroom. Round
down to files. On quota error evict, retry once, then bypass. On startup
probe write/read/delete in a worker. No permission prompt on the critical path.

Fallback to IndexedDB keyed binary records in small transactions, then Cache
API for complete objects, then network alone. Choose one application cache.
Never accumulate Blob URLs or whole-file Blobs. Read slices only from an
already available file. HTTP cache and browser process buffers remain outside
the application limit. A refusal changes revisit cost, never the working set.

### Recycle the whole dependency chain

Replace `Brain::new` copying all placements and all ZoneInfo, and the loader
loop over every kind. A ticket carries revision, cell, resource key, slot and
64-bit generation. Reserve input, decoded bytes, GPU place and dependencies
before dispatch. Keep at most 4,096 outstanding keys in a fixed hash table.
Merge duplicates. Saturation refuses lowest-value optional work. Dedicate
256 entries to coverage. Cache hits skip fetch, never validation or admission.
On completion compare generation again, including asynchronous GPU pipelines.
A stale completion only returns its reservation. Cancel on last reference.
No task per world cell, no accumulating promises, URLs, timing entries or logs.

Use a fixed [Wasm memory](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow)
per worker. Set initial equal to maximum, include stacks and codec scratch.
Reuse slabs. Preflight all vector capacities. If [isolated](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated)
(COOP same-origin and COEP require-corp, compatible asset headers), use
SharedArrayBuffer queues with atomic indices. Otherwise transfer the same
number of ArrayBuffers back and forth. Never block input or rendering.
Pause reads without free buffers. Stop cache writes before delaying coverage.

One render worker owns WebGPU. Upload from two rotating staging buffers,
at most one half of staging per frame, queue depth two. Reserve the next
coverage upload first. Reuse ranges only after the relevant
[submission completes](https://www.w3.org/TR/webgpu/#dom-gpuqueue-onsubmittedworkdone).
Poll completed batches without awaiting on the frame path. Include the
old cut, new cut and retiring objects in every limit. If busy hold or thin
the draw. On device loss rebuild coverage first from retained CPU bytes.

Keep the existing 4 live shader owners × 8 groups but make all IDs local.
One fixed baked path handles every group. Compile at most two jobs at once.
Cap actual pipelines including pass variants, warmups and retiring jobs at
64 Mac or 32 phone, with 16 reserved for common passes. Evict unused variants
by last draw, clear source, module, bind group and pipeline together as in
`gpu/pipelines.rs::release`, extended to all references. If process memory
still grows, ship only the finite baked/material family on that adapter.
No browser API can bound driver code caches. Keep four blended skies, use
coefficients until their specialised draws are ready. Reconstruct movers
from world time and local tracks. Persist changed state only with a bounded
save journal plus external checkpoints, never evict unsaved player state.
If persistence fails, stop accepting durable changes when the journal fills.

Native later uses the same Rust cuts, deadlines, archive and replay. Replace
worker transport with bounded channels, OPFS with positional reads into slabs,
WebGPU calls with wgpu. No native client assumed. Library choices under
existing licences are blake3 (Apache-2.0), ruzstd (MIT), zstd (BSD-3-Clause,
sys bindings also BSD-2-Clause) and wgpu (MIT or Apache-2.0).

## 3. Budgets

Decimal MB for measurements, MiB for allocation limits. Today is the supplied
nine-zone run. Cheap means the pending disk and side-table fix plus selective
fetch. Final columns are proposed limits. Process rows are test targets.

| Memory | Today | Cheap | Mac MiB | Phone MiB |
|---|---:|---:|---:|---:|
| Page and workers | 2.6 GB | test ≤1 GB | 128 | 64 |
| Of that, retained files | 636 MB | ~31.5 MB | ≤8 | ≤4 |
| GPU application pools | 1381 MB | same | 320 | 160 |
| Other GPU process | ~2 GB | unknown | probe | probe |
| Owned buffers | unknown | unknown | 448 | 224 |
| Whole page | 6.0 GB | test ≤4.4 GB | test ≤1 GB | test ≤600 MB |

Mac ledger in MiB. Halve these allowances on phone. Count both versions
during transitions. Trim idle data by last use before reducing detail.
First cut per zone may decode to at most 3 MiB pages, 768 KiB tiles,
192 KiB solids, 96 KiB directory and 128 KiB GPU rows on Mac. Charge 35
copies for 25 live and two arriving strips. Use baked data for the rest.
Reject a richer edition before requesting if any resource would overflow.

| Owner | MiB | Contents and action at cap |
|---|---:|---|
| Main | 8 | UI, input, 256 log entries, overwrite oldest |
| Render worker | 48 | see split below |
| I/O worker | 24 | 4 index, 8 network, 8 cache scratch, 4 runtime |
| Two decode workers | 32 | 16 each, recycle after upload |
| Shared or transferred | 16 | fixed queue and data blocks, backpressure |
| GPU pages | 128 | 8192 slots, evict fine leaves first |
| GPU texture tiles | 48 | 3072 slots, keep parent mip |
| GPU coverage | 16 | fixed windows, rotate dead strips |
| GPU triangles | 32 | split draws into batches or raise error |
| GPU parts and fields | 16 | thin distant instances first |
| GPU tables and materials | 16 | release with last owner |
| GPU staging | 8 | hold when both halves busy |
| GPU render targets | 56 | lower internal resolution before allocating |

Render worker gets 8 MiB runtime and scheduler, 8 directory and cut
records, 4 coverage, 12 swept solids, 4 mover and light rows, 4 shader and
sky data, 1 interned text, 3 save journal, 4 frame lists. Unpin solids only
behind the safety margin. Cap named owners at 25 local zones and 251 far
slots. Use anonymous arrivals. Fit 2,208 KiB phone coverage in
2 MiB by lending 256 KiB from directory space. Start at 1920×1080 Mac or
1280×720 phone. Count actual format, samples and padding. Canvas compositor,
VM, pipeline internals and browser network copies need process tests.

| Transfer or disk | Today | Cheap | Final |
|---|---:|---:|---:|
| Cold world on 50 | 636.4 MB | ≤60 MB goal | 9.25 MB incl app |
| Ten source shards | 763.93 MB | same + tables | optional detail |
| Far set, unique 81² | ≥25.63 MiB¹ | same | ≤1608 KiB |
| App disk limit | none assumed | 512 MiB | 512 or 96 MiB |

¹ Flat 4 KiB records extrapolated versus active windows. Publishing every
nonempty square costs 126.28 MB for 81² (6,561 leaves and 2,293 parents),
19.12 GB for 1000² before detail or CDN replication. No finite lifetime
download cap for endless travel. Charge cancellations and repeats too.

Bind once, stream the initial windows as a single spawn bundle, then enable
controls. Budget 1 MiB for shell, Wasm, descriptor and shared shaders plus
25 × (16 + 6 × 8) + 8 KiB coverage. Add 25 first cuts for each faster edition.

| Line Mbit/s | Cold KiB | Wire seconds | With 1.5 s |
|---|---:|---:|---:|
| 4 | 2632 | 6.74 | 8.24 |
| 50 | 9032 | 1.85 | 3.35 |
| 500 | 53832 | 1.10 | 2.60 |

The allowance covers connection, first pipeline, worker start and first
picture, unmeasured. A million cells add at most 600 KiB. Drop editions on a missed gate.

## 4. Measurements and reproduction

I scanned unversioned names only (exactly one dot in each filename).
Read chunk headers and segment tables without unpacking.
Read u32 count at byte 24, far page count at 96, pinned count at 112.
Walk 48 B entries from byte 256. For SEGS sum stored bytes at +8 where
first page at +16 is below each cutoff. Check WRLD f32 error at +32.

| Actual data | out/all-* | out/v2/roads/look/* |
|---|---:|---:|
| Files | 9 | 10 |
| Total B | 636415088 | 763928808 |
| Geometry segments | 8546 | 9789 |
| Stored bytes before near split | 135011787 | 180998119 |
| Pinned pages decoded B | 409600 | 376832 |
| GRUP EDGE PTAB SEGS TSEG B | 11261692 | 13040336 |
| SOLI + SOLD B | 0 | 36097300 |
| WGSL B | 598020 | 719516 |

The split is a table boundary, not proof all those bytes are requested.
The ten contain 46 SHDR groups. Compressed geometry segments have median
78,104 B, p95 120,887 B, max 199,058 B. Ten WRLDs take 40,960 B raw,
28,402 B separately gzip compressed. Header errors range 22.96–255.06 m,
not measured screen error. Client Wasm gzip was 397,636 B at first scan, 416,362 B after a rebuild.

I also traced a continuous straight crossing of each real look file at
ground + 30 m, x from −281.25 to 281.25 m, z = 0. For each model-zero
GRUP include it if segment-to-sphere surface distance < K × error per
[the format](../format.md). Always include MODL[0].top, follow EDGE parents,
union PTAB segment IDs per file, sum stored bytes once. No view culling,
other models, neighbours, near attributes, textures or runtime heuristics.
This is a specific all-direction demand test, neither a normal frame nor a
lower bound on another renderer. Ten crossings take 11.25 s.

| K | Distinct pages summed | Cold MB | Useful Mbit/s |
|---|---:|---:|---:|
| 1000.5 | 61686 | 389.78 | 277.2 |
| 250 | 42976 | 318.44 | 226.4 |
| 62.5 | 25827 | 227.08 | 161.5 |
| 15.625 | 18443 | 185.31 | 131.8 |
| top alone | 59 | 0.498 | 0.354 |

Moving to z = 225 m still costs 253.2 Mbit/s at K = 1000.5. At centre
Sky Reach alone needs 134.20 MB. Top segments span 24–101 KiB. So even
the first ordinary step can exceed the slow edition. Lowering K by 64×
only halves the bytes. This is why I would cook a new middle distance.

I simulated 360 s per path at 120 Hz on a 1024² unique map. Start at
(512.5,512.5) cells. Step 1/135 cell per tick. Set-difference each shifted
window, charge full cold bytes even on returns. Delay new tiles by the full
axis service time above. Check time until the closest possible 0.7 W crossing.
This tests geometry and arithmetic. Actual network scheduling remains untested.

| Heading in radians | KiB/s | Peak KiB/tick | Least spare ms |
|---|---:|---:|---:|
| 0 | 105.7 | 80 | 33.3 |
| π/4 | 134.0 | 144 | 27.5 |
| π/4, reverse every 1.75 s | 82.0 | 144 | 32.9 |
| 1.45 sin(1.4t) | 92.1 | 144 | 25.3 |

All held 251 logical slots including root. The peak here is a sample,
not a bound on coincident shifts across levels. No optional detail counted.

I also ran headless Chrome 159 on an M5 Max, fresh profile, GPU disabled.
In an isolated dedicated worker take 32 MiB at offset 8 MiB of Sky Reach.
Write once, flush, keep the handle open. Compare a memory Blob, IndexedDB
(one transaction per key) and Cache API (one 200 per key). Random aligned
reads, seed 311, LCG 1664525 × seed + 1013904223 mod 2³², block from seed
shifted right eight modulo block count. Skip eight calls, time 512 one by
one through usable bytes, check length and byte 41. Hot p95 in milliseconds.

| Request | OPFS | Blob | IndexedDB | Cache API |
|---|---:|---:|---:|---:|
| 16 KiB | 0.005 | 0.260 | 0.205 | 0.605 |
| 128 KiB | 0.010 | 0.335 | 0.560 | 0.655 |

Timer step 0.005 ms. OPFS reused a destination, other paths allocated.
Write plus flush took 5.06 ms. All reads were warm. Cold media may be slower.
I did not run on iPhone. [Published iPhone 17 Pro data](https://opfs.dev/benchmarks/)
give 2.10 ms median for a buffered OPFS VFS read phase over 100 × 1 KiB
files in Safari, three runs. Different workload, no inference to our p95.
Run the same worker on device before enabling disk prefetch there.

## 5. Costs and early failures

- The largest risk is the picture. A 255 m error at 16 km projects to about
  16 pixels at 1000 px focal length. Compare both sides of every handoff
  against the full cut, including dives, silhouettes and underpasses. Require
  the existing pop test and blind review. Fail if the 16 m far rule drifts.
- Artificially delay all streams together, drop disk access and spin 180°.
  Log worst per-strip service, stale writes, misses and holes separately.
  Even 250 ms overhead breaks the leaf proof. Reduce payload or start earlier.
- Churn unique shaders and fields for an hour. Compare browser, renderer
  and GPU process deltas after warm-up. Reject growth over 5% on a second
  identical lap or two missed frames in succession. Test actual iPhone loss
  and background return separately. No 120 Hz or 60 MB process claim here.

## 6. Build order and pass marks

1. Ship the pending table and disk path. Remove whole-shard retention and
   opening decode. Require zero page inflation at open, ≤60 MB cold at 50.
2. Range-load top segments and current far shapes first. Replace permanent
   kind arrays and shader IDs with leased owners. Cross 32 unique zones
   with no slot failure, no stale completion, no whole-shard fallback.
3. Cook the three costed views. Keep the detail DAG inside optional regions.
   Reject bad joins, blocked routes and missed visual thresholds before roll-out.
4. Replace flat world preload and permanent pins with moving windows. Replay
   81² then a million unique keys, zero coverage misses under stated bounds.
5. Shrink each GPU pool with measured high-water marks. Gate on process
   caps, 4 ms GPU time and 99.9% frames on time at 120 Hz on a quiet Mac.

## 7. Turned down

- All far shapes pinned would spend 3.81 GiB at a million before upgrades.
- Direction-only fetch cannot cover an instant turn.
- One file per OPFS tile makes handle churn part of every frame.
- Lower detail distance alone still costs 132 Mbit/s in the centre test.
