# Fixed size audit · Astra

The page streams detail only after opening the entire world. At 32 kinds
the test mix already needs 260 custom draws for 246 slots. Moving shard
bodies to disk leaves both that failure and per-kind memory in place.

Main at 799b820. CPU inspection only. File names below are relative to
crates/client/src unless prefixed by another crate (its src) or web or tools.
All constants, counts, bounds and projections are reckoned from code unless
marked M (measured from local files). No driver or browser byte estimates.

## What fills the card

* draw.rs:1150–58 picks fixed pools and a pipeline limit. gpu/rows.rs:400–462,
  gpu/pools.rs:145–246 reserve 768 MiB of pages and 256 MiB of ASTC tiles
  (2,048 layers, two views of the same texture), or 64 and 16 MiB small.
  The remaining buffers keep the same sizes, including 156 MiB of indices,
  48 MiB of fields, 393,216 placed and seen rows each, 262,144 instances,
  131,072 chores and 16,384 plant jobs. Bind groups follow passes and targets
  (gpu/pools.rs:250–398, gpu/renderer.rs:954–1076, gpu/cover.rs:123–263).
  Screen size, bloom and depth levels matter. No per-kind bindings.
* world.rs:650–721 checks totals across **all** kinds. Allow 1,022 spaces
  plus two shared, 8,192 materials, 16,384 models, 4,096 lamps, 1,024 live
  floats, 128 fields, 2,048 plant shapes and 12,582,912 field words including
  12,288 reserved. Texture directory limit 65,536 words. Charge four per
  texture, four per mip, one per tile and four per kind for the ground row.
  Counts exceeding any limit stop loading. Tile eviction frees no directory rows.
* world.rs:772–841 asks for every shader before play, home first. Equal hash
  and variant share a scheduler entry. gpu/scheduler.rs:62–70,228–288,321–369
  limits outstanding work to four, live to 192 by default, waiting plus live
  to 512. Jobs can be refused or displaced. gpu/pipelines.rs:230–238 keeps
  bounded references. Driver bytes per pipeline and module are unknown.
  Even identical shaders get separate lists per non-sky job. Eight baked
  and two notes leave 246 jobs (gpu/renderer.rs:370,749, gpu/timers.rs:30).
  gpu/wgsl/cut.wgsl:18,32 fixes 128 ranks and 256 counters. crowd.wgsl:18,81
  walks 256. The mask in fill.wgsl:16 adds no storage. Reuse lists by seat
  and request shaders on approach. Test 513 distinct and 247 repeated jobs
  with a fixed nearby set, asserting bounded requests and draws and recovery.
* gpu/rows.rs:42–85,242–318 and world.rs:489–574 charge 160 B/space,
  192 B/material plus 4 B/list mapping, 32 B/model, 64 B/lamp, 80 B/still
  and 64 B/cell row (one each per place and block). 7,680 cell rows is a
  hard stop. world.rs:685–714,1399–1440 and rooms.rs:27–54,93–134 already
  reclaim parts (1,310,720 × 32 B) and poses (first half of instances minus
  stills). Fragmentation means scans, shrinking, eviction or missing models.
* world.rs:1488–1523,1543–1575 takes 16 KiB per kind, per block and per
  plant page including near partners out of streaming forever. stream/brain.rs:
  710–719 separately pins each better far page, failing if out of slots.
  Even below the cap this cuts detail. Ground images use ordinary tile slots
  (world.rs:528–537,1152–1171, stream/brain.rs:892–909). Their metadata,
  plant maps and far records stay. Evict whole table sets and visible-region
  records after the last referring frame. Assert the same free slots, quality
  and mapped bytes after adding distant vegetation, textures and far pages.
* gpu/rows.rs:105–161,466, gpu/renderer.rs:526–545,1142–48 fix four skies,
  31 ordinary looks then approximation, and 16 grade slots × 128 KiB.
  CPU keeps every grade plus 5 B of position/distance per table. grade.rs:
  21–50, world.rs:574–648,725–743,1081–91 rescan places on cell changes,
  scan grades per swap, average light across kinds and rewrite all spaces.
  Also shared_space() sums K lengths for each block at fill (line 563).
  Cache offsets and local light, page in grades. Test distant grades neither
  change local light nor increase writes, even across a boundary.

## Scale of the problem

K = kinds, C = grid cells, P = populated cells, B = nonempty blocks at both
levels. In these full grids C = P. Read each K term below at the five column
counts, each P/B term at the rows shown. Fixed costs repeat in every column.
These are demands, even where the program would stop before allocating them.

M = file sizes or CPU samples. Used tools/zonegen/kinds.ts:15–23,32–47 order,
the existing native client library and Zone::open / Links::of on the first
two variants of each of five sources. Projected from the first five in order,
including different WGSL per variant (sample hashes differed). File sums M
use stat, including the first 128 of 1,000. Last column repeats the file mix.
There is no 128 fixture. At 100 M shards total 1,563.8 MiB. The tables below
exclude allocator slack, object headers, compression in transit and retries.

| Demand                     | 9 | 32 | 128 | 1,000 | 6,561 |
|----------------------------|--:|---:|----:|------:|------:|
| C                          |1089|1089|1089|1089|6561|
| B                          |137|137|137|137|810|
| Shards MiB                 |144.5 M|504.7 M|2009 M|15637 M|102589|
| World KiB once             |1917 M|2012 M|2407|6005 M|38260|
| Shards + four worlds MiB   |152|513|2019|15661|102739|
| Fronts MiB                 |3.43|12.2|49.2|384|2522|
| Links as files MiB         |1.39|4.81|19.2|149|979|
| Decoder scratch MiB        |2.70|9.60|38.4|300|1968|
| Segment payload max MiB    |36|128|512|4000|26244|
| Facts to draw MiB  |1.93|7.04|29.3|230|1512|
| WGSL UTF-8 MiB             |3.32|12.1|48.5|379|2486|
| Jobs including skies       |80|292|1177|9200|60358|
| Own draw lists             |71|260|1049|8200|53797|
| Spaces before shared       |20|74|305|2400|15745|
| Materials                  |653|2315|9254|72200|473672|
| Models                     |160|571|2232|17400|114158|
| Lamps                      |214|810|3437|27000|177120|
| Movers                     |28|101|386|3000|19680|
| Texture words              |10616|34416|136505|1064200|6981178|
| Fields (six shapes each)   |5|18|76|600|3936|
| Field map words            |230626|855228|3609342|28507600|187009856|
| Pinned pages incl. blocks  |166|241|569|3537|23115|

Samples had zero extra far pages, grade tables and live values, four plant
pages per field. At 9 the listed checks fit. At 32 the list check alone
fails even with perfect shader sharing. At 128 the material and texture
limits fail before list setup. At 1,000 add spaces, lamps, models, fields,
shapes and maps. At 6,561 the grid itself still fits (7,371 rows), but those
overflows worsen and worker address space is at risk. No flight inferred.

## Before flying, disk and network

* loader.rs:186–195, layout.rs:96–146, format/world.rs:138–201,263–330,
  cook/world.rs:483–494. Four independent full world fetches, aligned copies,
  hashes and block builds. World bytes W = 384 + 128K + 64C + 160C +
  4,096 per distinct far record (K here) + 8,192 per stored block + 128
  per big mover + 32 per big light. Estimates use about 512 B/cell for the last
  two together, matching the fixture mix approximately. M out/81-four.wsworld
  is 9,806,304 B. resident_bytes (36,663,392 M) counts a far record per
  cell (format/world.rs:355–360), neither file length nor page memory.
  Fetch once first, then index spatial chunks and page a bounded window.
  Assert one bounded start read and no distant block decoding as C grows.
* world.rs:144–168,320–357 waits for all shares. loader.rs:62–85,100–155,
  204–264 opens every file, one at a time per share. Range resumes to EOF.
  No .tables beside these fixtures M, but one GET attempted per kind even
  on an OPFS hit. With sidecars add their bytes. Otherwise zone.rs:336–359
  reads the entire shard again into temporary wasm and builds links, even
  warm. Cold data requests therefore cost the table's shards + 4W before
  flight and the same through flight (plus UI below). Warm complete OPFS
  can remove the shard term. HTTP reuse can reduce wire bytes. Restarts,
  retries and reloads can multiply them without bound. Flight reads local
  data. After real streaming, total transfer can grow with distinct misses
  and revisits. Gate start bytes and bytes per identical route separately.
* store.rs:21–29,43–104,132–161,178–254,268–280 retains a sync handle per
  shard under a hash prefix. OPFS can reach the shard row on disk, plus
  leftovers, partial files and other tabs. Only share zero tidies unwanted
  names after its own loads, linear search per directory entry. No byte
  budget. No hash, refused storage or write failure means whole browser
  Blobs, gathered every 8 MiB, even copying back a partial file. Storage
  backing is browser-dependent. Bound bytes across partial and complete
  entries, handles and RAM fallback. Test quota failure and interrupted
  switches between worlds under the 250 MB gate, with OPFS disabled too.
* server/http.rs:144 sends no-store. loader.rs:100–113,169–176 uses browser
  defaults, so cacheable hosting may retain another copy of shards, worlds,
  sidecars and pictures until browser eviction. tools/pages/isolate.js:4–19
  only adds headers. No game Cache Storage or IndexedDB store found. Use
  no-store for range data, count total profile delta on cacheable hosting.

## Where memory and frame time go

* loader.rs:204–213,275–312 keeps K inline Option<Zone> slots in EACH loader,
  even the empty ones. One owner per kind. zone.rs:315–414 leaks front words
  for static references. Per owner add 4 B/group for first_part, Links
  (links.rs:82–130, two 4 B offsets/group, 32 B/child, 12 B/texture link,
  8 B/field link, costs), plus a Decoder. format/codec.rs:14–18,183–195
  allocates 314,576 B scratch per kind even before use. zone.rs:36–37,516–535
  retains compressed high water and zstd state plus 16 segments of up to
  16 pages per visited kind. Revisits replace locally, flying farther fills
  more caches. Share decoder and segment LRU per worker, own and drop fronts,
  keep only occupied slots. Assert live and peak bytes plateau on two tours.
* layout.rs:149–170 serializes 4 + 12P + 16,392B bytes (2.15 or 12.74 MiB).
  Every loader builds and clones it. world.rs:325–357 eagerly decodes every
  reply even after choosing one. loader.rs:236–264,312 batches Facts arrays
  and JS shader strings and structured-clones them. Draw copies bytes then
  decodes vectors and keeps code handles. zone.rs:130–168,242–274 includes
  16 KiB/record, grades, all model parts, keys, maps, pages, 12 B/plant tile
  and costs. world.rs:338–357,490–540 adds sort, poses, lamp and space copies,
  job handles and spread floats. Transfer bounded chunks once, generate WGSL
  only on demand. Gate total in-flight bytes, including simultaneous replies.
* world.rs:382–435,1566–74 and stream/brain.rs:619–790,923–934 duplicate
  Placement (24 B) per P and ZoneInfo (60 B) per K in Source and Brain.
  Add 2 B/far slot and decoded Costs (8 B/group, 36/clump, 320/curve,
  stream/costs.rs:15–55) alongside Facts and Links. Brain::bytes misses
  nested payloads. Add 4 B/member, block vectors, one node plus wheels
  and queues per block above 73,728 nodes. E = 172,032 + P + B entries,
  32 B each by Brain's accounting plus 24 B reserved each on draw for two
  u16 maps, changed IDs and upload rows. Add 10 B/P counters, about 20 B/P
  optional room and free ranges. Brain stops above 50,000 placements, draw
  earlier. Packed place has 14 bits (world.rs:1337–40). Keep local IDs,
  costs and blocks only. Gate deep allocated bytes and stale ID reuse.
* world.rs:1152–1183,1458–1485 checks K ground pictures, fields × their
  kind's dependency lists, every mover chain and every lamp each frame.
  Only pose uploads get distance throttling. Lines 1213–1255,1307–1362,
  1399–1428 scan P for nearby plants, twice for rooms and again for poses.
  Pressure can repeat full scans per eviction. plants.rs:98–145 drops excess
  jobs. Lines 315–317,915–954,1007–1036,1056–60 and draw.rs:799–805,878–889,
  982–1022 add linear sky and HUD searches, two room totals, readiness and
  compiling scans, and job attribution up to jobs squared over startup.
  Index cells and jobs, update dirty rooms and active kinds only. Assert
  visits and writes per frame at the same view across both grid sizes.
* stream/brain.rs:947–999 paces cuts and wants. stream/steer.rs:605–655,
  710,850–858 sweeps cells, blocks and nodes over time and sometimes wakes
  the whole pool. stream/shaders.rs:9–17,92–99,125–163 reserves 4 B/P,
  rebuilds nearby IDs over P after 250 m and tracks 192 groups, four owners,
  eight groups each. This does not drive world.rs:772. gpu/renderer.rs:
  682–698,749–763 dispatches ceil(E/64) groups (2,708 or 2,804), possibly
  retries, and draws even empty lists. Compact active entries and lists.
  Gate dispatches, scans and sweep latency on jumps as well as steady flight.
* feet.rs:43–54,62–67,135–182 scans P on cell change or empty result but
  touch/pool.rs:12–15 holds nine zones within a fixed roughly 32 MiB pool.
  Ticket packs 15 kind bits. Test constant local queries across sparse maps.
  world.rs:359–380,1193–1305 and stream/load.rs:119–150,692–768 track 1,024
  ordinary tickets. Transferred JS replies cost 16 KiB/page or tile plus
  1,808 B/group (zone.rs:31–35). Deque capacity isn't a bound on late replies
  or posted messages after retries or loss. Add byte credits and test stalled
  consumers. world.rs:458–471 rebuilds Brain and refills on loss. Check live
  callbacks over repeated loss (gpu/renderer.rs:192, gpu/timers.rs:296–297).
* shared.rs:44–52, report.rs:35–37,64–65 fix shared rings at 16 and 1.25 MiB
  plus controls and counters. page.rs:156–199,326–341 snapshots and sorts
  retained history, HUD uses up to 600 frames. draw.rs:47,75–97,1204–08
  adds a shader generator worker for synthetic or compile mode, stock 24.
  page.rs:61–117,795–818 holds outstanding calls, early messages, error and
  warning strings, and all names (linear lookup at 207–225). Bound pending
  calls and diagnostics. Test a stalled start and ring wrap with repeated loss.
* web/worker.js:1–9 instantiates the shared module separately. wasm heaps
  retain peak pages (alloc.rs:34). params.rs:160–165 and layout.rs:37–60
  also allow explicit zones, up to four workers each shuffling independently
  with O(K × P²) worst-case neighbor checks. Build once from local neighbors.
  Test identical tabs with more remote kinds and count all worker heaps.
* web/loading.js:211–265,408–417,690–705 makes K progress rows and HEADs,
  keeps job names and repeatedly scans K (quadratic over completion events).
  Removing the root at 598 leaves global closures. Lines 62–68,341,389,432,
  537–560 keep 60 recent and eight first log lines, a single localStorage
  report, unbounded loss strings and roughly one sample/second during the
  relevant loading phase. Keep counters, two samples and bounded history.
  Assert limited DOM, requests and retained strings after a stuck load.
* web/menu.js:54,91–132,192–202,220,579–587 reads the worlds.json list
  and another world prefix through 384 + 128K + 64C bytes, possibly
  over-reading and repeatedly copying. K map entries and cards, P coordinate
  pairs, K image requests, wide pictures as selected. M web/menu holds ten
  small WebPs totaling 467,858 B and nine wide totaling 1,213,412 B. New
  names can miss. Page both lists and lazy-load a fixed viewport. Test image
  requests, decoded pixel area and prefix bytes including missing pictures.
* Optional tour (web/benchmark.js:203–248, page.rs:581–596, flight.rs:33–62)
  scans P, picks nearest in quadratic time, repeats crossing searches, then
  makes 60 × K + 1 poses of eight doubles (64 B each before copies). Laps reuse
  them. Stream legs or sample stops. Assert constant queued poses over laps.

## Ownership and why this escaped

First share scratch, bound logs and queues, cache lookups and stop duplicate
world fetches. Then use the planned 250 MB range store and new file sections
for bounded reads. Wire the ladder and b1d3aed's light/full seats into table
uploads and eviction. world.rs:1543–66 inherits zero seats (stream/brain.rs:
157). Even enabled, stream/seats.rs:95–110,150–217,298–355 keeps 12 B/K
plus per-rung state, scans K and P, and can rescan nodes and tiles on entry.
**Nobody covered** spatial paging, loader lifetime, draw-list scheduling,
UI/tour limits, per-frame scans or browser cache control in those changes.
Fixed pools hid both declining capacity and work outside them. The details
view (web/loading.js:528–532) reports draw wasm alone. Require tools/flight/
src/kinds.ts:17–20,73–100,152–184 in CI (5% growth and quality, 120 s,
250 MB), plus the checks above varying C and revisiting under pressure.
