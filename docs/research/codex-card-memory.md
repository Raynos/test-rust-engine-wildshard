# What the phone-sized world costs on the card

**Keep trimmed pages and packed NEAR.** In the pages-only WebKit pair this saved 95.42 MB of allocation and 90 MB at the graphics process peak. The fixed-buffer follow-up moves packing to a loader and holds the coarser picture if a whole group cannot fit. Omit the CPU draw filter and full point decoder. The measured peak of 1,862 MB still exceeds 900 MB.

Tests on the shared M5 Max, 22–23 December 2026. The memory runs used headless WebKit with a touch viewport of 402 × 874 CSS pixels at 3×, an iPhone user agent and the small pools. The engine capped the picture at 830 × 1805, one sample, 960 rows of geometry detail. The initial gates and ten-zone tests used `play3-20`, engine `9f51efa`. Later trials identify their worlds below. The Mac was also rendering video. Compare adjacent measurements within each test. Only a flight on the device can establish its memory limit, thermal behaviour and presentation at 120 Hz.

## Account for the rise before trying to fix it

MB means 1,000,000 bytes of process physical footprint. The macOS category tool prints “MB” for MiB (1,048,576 bytes). The figures below keep those units separate. The graphics process is separate from the page and its workers.

In the ordinary start (`tools/pages/waterfall.ts`, run `2026-12-23T01-50-51`, first Safari visit) the process was at 1,221 MB before the zone pipelines, 1,822 MB at the last category sample and 1,888 MB at the peak. The category tool missed the last 66 MB. Here is what **was** sampled in that same process.

| Dirty memory, MiB | 34.4 s | 38.8 s | Change |
|---|---:|---:|---:|
| IOAccelerator graphics, including the pools | 724 | 732 | +8 |
| Unmapped graphics | 193 | 548 | +355 |
| Other unmapped | 7 | 124 | +117 |
| MALLOC_SMALL | 18 | 81 | +63 |
| WebKit malloc | 14 | 62 | +48 |
| IOSurface | 199 | 193 | −6 |

Together these account for about 613 MB of the sampled 601 MB rise, within the remaining categories and sampling skew. The 731 MB engine allocation was already present. Unmapped graphics had touched 337 MiB at 1.9 s and fallen back to 193 MiB. Reappearance of an earlier high-water allocation is part of the rise measured from the lull. Do not add the whole 355 MiB again to a baseline which already has it.

The companion starts found a rise of 667 MB normally, 609 MB compiling one at a time, 448 MB at quarter detail, 590 MB without hiding and 662 MB at half picture scale. Single starts varied by about 75 MB. Only the detail result clearly exceeds that spread. Four-sample colour and depth cannot explain these runs. Small uses one sample. Even a 48-byte-per-pixel four-sample allocation would be about 72 MB at 1.5 million pixels. A single four-byte depth plane is about 6 MB. Spill, tile storage, command buffers and cached driver heaps cannot be separated by the category name alone.

### Compile and draw in opposite orders

For these tests the menu, loading picture and overlay were off. A worker probe held the zone pipeline requests, kept the engine's baked pipelines, loaded the world and continued to clear and submit. It let through compute dispatches, non-indexed draws and indexed draws separately. With the zone requests held, a baked pipeline with matching render state stood in for each zone draw. This preserves the draw inputs. It changes the picture, including which masked fragments survive. The diagnostic also suppressed direct indexed warm draws. A separate fresh process reversed the order.

| First pair, process MB | Compile first | Draw first |
|---|---:|---:|
| Pools, uploads, empty passes | 1,186 | 1,176 |
| First 24 zone pipelines, before drawing | 1,226 | — |
| All 74, before drawing | 1,311 | — |
| Compute | 1,338 | 1,201 |
| Also sky, hiders and post | 1,338 | 1,202 |
| Indexed draws with baked stand-ins | — | 1,275 |
| Same lists with first 24 pipelines live | — | 1,426 |
| All 74 live | 1,602 | 1,595 |

The first 24 cost 40 MB to compile and the next 50 cost 85 MB. **About 1.69 MB per compiled pipeline** is a useful estimate for this mix. Keeping 24 instead of 74 could avoid about 85 MB at startup, sharing half could avoid about 62 MB. These estimates require genuinely fewer compiled variants, including differences in blend, cull and shader code. Serial compilation alone cannot remove retained pipelines.

The 320 MB increase from 1,275 to 1,595 **includes compilation**. Subtracting the independent 125 MB compile measurement leaves about 195 MB above baked drawing, or 2.6 MB per requested pipeline if spread evenly. It was far from even. Unmapped graphics stayed at 325 MiB throughout compilation, then reached 349 after compute. With baked draws it rose to 365, with the first 24 live to 469, with all 74 to 541. Those increments were 3, 2, 13 and 9 additional regions of exactly 8 MiB each in aggregate. In the other order the whole indexed step was 192 MiB in 24 additional regions. That is growth in blocks. Multiplying a constant by the number of pipelines gives the wrong prediction for a new camera.

### The decisive control was a zero count

In the repeat, all lists still had the real pipeline bindings and indirect calls. I substituted a zero-filled indirect argument buffer, then a buffer pointing each list at one hidden triangle, then the real arguments under a one-pixel scissor. Finally I opened the picture. Both processes had the same extra eight baked lean pipelines compiled. The CPU gate suppressed direct warm draws throughout. The diagnostic counts below refer to the original arguments, before substitution.

| Second pair | Zone pipelines first, MB | Baked first, MB | Unmapped graphics, MiB, zone / baked |
|---|---:|---:|---:|
| Blank | 1,198 | 1,190 | 325 / 325 |
| Compile 74 without drawing | 1,322 | — | 325 / — |
| Compute, sky and post | 1,350 | 1,217 | 349 / 349 |
| Zero indices in every list | 1,551 | 1,234 | 541 / 365 |
| One triangle per list | 1,554 | 1,236 | 541 / 365 |
| Real arguments, 1 px scissor | 1,610 | 1,292 | 541 / 365 |
| Lean baked outputs, full screen | 1,610 | 1,292 | 541 / 365 |
| Original outputs, full screen | 1,613 | 1,300 | 541 / 365 |
| After enabling all live pipelines | 1,613 | 1,616 | 541 / 541 |

**The +201 MB step happened before any indexed vertex ran.** It followed issuing the draws with 65 distinct live pipeline identities, even though the original 578,930 triangles occupied only six nonempty lists. Of those triangles 73,700 used live shaders. The reverse run had 598,788 triangles. Repeating the same calls with baked stand-ins cost just 17 MB. The difference is 176 MiB, or 22 blocks. Its average of 2.84 decimal MB per distinct live identity is descriptive. Enabling the first 20 identities in the reverse order already consumed 13 blocks and the next 45 consumed nine. The measurement isolates a driver cost associated with the pipeline and draw commands. It rules out actual vertex output, fragments and tile coverage as causes of **that** step. It does not establish which internal structures the driver reserves.

The separate +56 MB step on real counts survived a one-pixel scissor in both orders. This is consistent with geometry-dependent work. The baked lean switch came **after** that allocation. It showed no return of memory and cannot measure a fresh peak. In the reverse run all 74 pipeline JS weak references cleared after dropping the live handles. The process fell from 1,619 to 1,612 MB and unmapped graphics stayed at 541 MiB through the last sample over three seconds later. All 74 module weak references were still live. In the other order even the pipeline references still survived. A GC request is no evidence of native destruction. Removing JS references alone is not a demonstrated way to recover the heap. Avoid first use where possible.

### How far from 900 MB

Even 190 MB for a canvas plus 731 MB of pools is already above 900 MB before any world drawing. At the repeated bare 1,613 MB, removing the **entire** page allocation, the 124 MB compile increment and all 176 MiB of excess over baked commands would still leave about 911 MB. Those impossible assumptions give the scale of the remaining work. A credible plan must also shrink the other buffers and reduce presentation and driver costs. The ordinary start held about 199 MiB of IOSurfaces versus 31 MiB in the bare gate. The page and workers' estimated 1,217 MB is a separate pressure on the phone. There is no verified sub-900 MB configuration here.

## What fits in the page buffer

The small pool has 24,000 slots of 16 KiB, or 393.216 MB. Its other allocations total about 338 MB, including 134.22 MB of ASTC tiles, 58.72 MB of indices, 50.33 MB of fields, 41.94 MB of model parts and 20.97 MB of instances. At 106% demand the same cut wants roughly 25,440 slots. Shrinking a page but retaining a flat 16 KiB allocation per slot saves zero. A smaller backing store and a change to admission are separate decisions.

### Lossless size experiment

Decoded every segment of all ten files. Kept each 64-byte header, every 64-byte cluster, all point words, targets, placements and triangle order. Removed unused tails. For each integer column chose the shorter of minimum plus fixed-width differences or a palette plus fixed-width indices. Each descriptor fits in two words. A corner's bit position is its ordinal times the width. The shader can read the one or two adjacent words and optionally a palette entry. Width zero is constant. Morph index zero means self, other values are target plus one. No walk over earlier corners is needed. The inverse reproduced every original page including padding.

| All 144,788 pages, decimal MB | Fixed slots | Without tails | With columns |
|---|---:|---:|---:|
| Geometry | 1,285.407 | 1,054.246 | 731.482 |
| NEAR point attributes | 990.970 | 553.187 | 134.616 |
| Runs and placements | 95.830 | 13.818 | 13.818 |
| Total | 2,372.207 | 1,621.251 | 879.915 |

Removing tails alone saves **751 MB**. Packing the four NEAR half-pair words saves **419 MB** more. Together they capture 78% of the total possible saving here. In geometry, UV saves 103 MB, the three 18-bit coordinates together 89 MB, six-bit triangle corners about 55 MB, normal and lighting 37 MB, colour and glow 36 MB, and the ten-bit morph reference just 2 MB. These are net of column descriptors and word padding. The 880 MB total becomes 957 MB with 1 KiB allocation units. It includes packed triangle corners. A test which leaves the triangle array literal gets less. The file mix is different from the mix held in view.

### Phone-sized held mix

I recorded the last uploaded header per slot before releasing the gate. This includes stale slots and excludes slots never written. I joined each header to the segment size proof. For NEAR, the on-card header and the table use different group fields, so the join used kind, page ID and point count and charged the largest match. In the first run 16 NEAR matches were ambiguous by less than 0.018 MB combined. I charged 835 unmatched geometry slots (including synthesized pages) and 15 unmatched NEAR slots at full size. The last three columns are estimates with 1 KiB rounding, before the 1.536 MB block table.

| Visit | Geometry / NEAR / copies | Written slots MB | Trim MB | Trim + NEAR MB | All columns incl. triangles MB |
|---|---|---:|---:|---:|---:|
| Compile first | 15,375 / 4,365 / 441 | 330.65 | 258.61 | 227.46 | 167.28 |
| Draw first | 15,446 / 4,371 / 443 | 331.94 | 259.57 | 228.37 | 167.94 |

The first mix saves about 72 MB from tails, 31 MB more from NEAR and 60 MB more from full geometry packing. Extrapolating the **same mix** to 24,000 IDs gives about 308, 271 or 199 MB plus table. This is roughly 49% saving at full packing, below the 60% suggested by the file mix. A flight can change the mix. These are neither high-water guarantees nor measured process savings.

### Which code has to agree

| Reader | What must survive |
|---|---|
| `cut_pages`, `cut_parts`, `cover` | Header offsets and stamps, bounds, cluster flags, counts, source and finer links. Keep records literal. The cut also produces offsets into runs and placements. |
| `cut_copies` | Literal run and placement fields, including the ball recorded by the loader. Preserve the logical page ID and in-page offset used to seed copies. |
| `world.ws_cluster`, `cull`, `fill` | Stable logical cluster addresses, offsets, bounds, cone and grid. Fill reads each triangle word and emits three ordinary indices. |
| `cover_draw` | Triangle corners, grid XYZ and morph reference for the depth hiders. Use the same decoder as the main pass. A mismatch here can hide visible geometry. |
| `entry` | Point data, the second point during slides, the two leaf references, optional NEAR attributes and debug shape IDs. Only this pass decodes NEAR. |
| Plant growth and solids | Growth supplies references to resident shapes. Keep logical slots valid. Collision uses its own solid tables and pages through the CPU loader. It does not read the graphics page buffer. |

The loader also synthesizes far and block pages and patches model parts, stamps and copy bounds. Preserve those changes before packing. Keep the logical slot in `ws_near_page`, the high and low halves of `slot_morph`, and the original page-relative arithmetic for deterministic seeds. A physical byte address cannot silently take their place.

### A migration that leaves today's files readable

1. **Measure and trim.** Compute the used end of a geometry page from its triangle offset and count, of a NEAR page from its point offset and count, and of a placement page from its run and copy arrays. Reject out-of-range offsets before doing arithmetic. Keep headers, cluster addresses, triangle words and seeds unchanged. An optional length table from the cook can later avoid pessimistic reservations. This step alone takes the corpus from 2,372 to 1,621 MB before rounding.
2. **Make the allocation real.** Use one preallocated storage buffer. The trial puts 16 block numbers per logical page at its start, costing 1.536 MB for 24,000 slots. For virtual word `a`, load block `a >> 8`, then word `a & 255` in that block. Reuse existing blocks on rewrite, return surplus blocks, merge neighbouring writes and publish the new translation after the payload on the same queue. Keep a raw escape for incompressible and synthetic pages. The trial charges even stale slots until overwritten. Production needs explicit release on eviction, reservation for a whole group and its transition, and deferral while retaining the parent if reservation fails. It must never partially publish a group. Charge the streamer's budgets for both bytes and IDs. Keep the number of IDs fixed until byte headroom, row tables, and the 16-bit slot limit have all been checked.
3. **Pack only NEAR first.** Four fixed-width lanes make up the eight half values. Store bit counts and word starts in a per-page directory. Decode at the existing NEAR branch in the vertex shader. Keep the exact half bits. The corpus falls to 1,203 MB before rounding. No change to the hider position calculation is needed. Move packing to the loader after validation for a trial and to the cook for shipping if the extra startup cost warrants it. The browser store can still contain the normal compressed segments. Never retain a second page-sized CPU cache just to support this scheme.
4. **Price geometry separately.** The next 268 MB across the files comes from point columns. Both drawing and depth hiders must fetch the same positions and slide references. Keeping the two raw position words and packing only UV and appearance is an intermediate option. Those three appearance words account for about 177 MB. Avoid specializing a pipeline for every column width. Keep those widths as page data.
5. **Leave triangle packing until last.** About 55 MB more across the files requires changing both `fill` and `cover_draw`. A common extraction function can read three six-bit indices at bit offset `18 * triangle`. Recheck all 64 possible corner IDs and any page with fewer bits. The final index buffer is still a separate cost. Only after a measured win should the cook emit a versioned directory and a validated raw fallback. Recheck disk compression, startup and read bandwidth separately.

### Patch and checks

The separate experimental patch adds `tools/pages/card-arena.js`. Prepend it to a copy of a built worker, select small pools and set `self.cardColumns` to `"all"` before the probe for geometry plus NEAR. The default packs NEAR only. The test intercepts page uploads and rewrites the generated WGSL. It needs no additional storage binding. It leaves the on-disk format and the shared engine untouched. It deliberately throws on exhaustion. Moving the allocator into the engine, budgeting before admission, and moving packing off the drawing worker are prerequisites for shipping. Source substitution is specific to this build.

The CPU mirror tested 1,219 actual pages through 71 repeatedly reused slots and reread every final occupant. It compared 3,182,996 point and NEAR words and 368,157 triangle words including those rereads. The simpler variant compared 1,134,436 NEAR words and retained literal geometry. There were zero mismatches. Naga validated the modified draw and hider entry points for both. An independent test of the fetch arithmetic alone checked 3,010,956 words on 1,189 geometry and NEAR pages. None of these CPU tests checks motion or WebKit's generated machine code.

## Combined engine trial, superseded by pages alone

The experimental Rust and WGSL build exposed two independent options, `compact_pages` and `filter_draws`. The earlier upload interception served only as an experiment. The pages-only patch removes the second option. Neither experiment changes cooked data, browser storage or zone files.

### When it is safe to omit a draw

The question is whether **this frame's cut can write any indices into this list**. The GPU still chooses parts, occlusion, rank, density and finer links. A conservative extra draw costs memory. A single mistaken omission can remove real geometry.

* On each page write, before packing, record a ball enclosing each live material's nonempty clusters. For a model also record the maximum distance from the origin to those balls. For a static copy page bound all placement origins and take the maximum absolute half-float scale with an allowance for the decoded quaternion. Keep movers regardless of distance.
* Mirror cut entries, cell rows, field jobs, material bits and baked list IDs. Read the same active prefixes, eye and blend distance as the cut about to run. Use the current far record even for a missing slot on a far entry. The GPU's second pass may restore it after a budget overflow. Ignore hidden bits, frustum, cone and occlusion tests on the CPU. These can remove candidates.
* Always allow the eight baked lists. For ordinary geometry, `cull.wgsl` replaces the live list with a baked one when the sphere's near edge is past `blend.y`. Expand by the shader's 2 m movement allowance plus 1 m for rounding. Include every resident model material in a cell if **any** placement bound can reach that distance with the cell's largest model. This follows from the triangle inequality. Field jobs admit the whole cell's material span. Unknown summaries, unsupported diagnostics and invalid bounds keep all lists.
* Preserve readiness checks, scheduler touches, warm draws and sky order. Skip both the pipeline bind and indirect call for excluded lists. An upload, reassignment, cut transition or camera jump affects the same frame. The diagnostic readback checks that assertion after submission and never controls a draw.

This argument assumes unturned cell instances and unconditional conversion of distant table materials to baked lists. When materials marked `LIVE` bypass that conversion, include their lists at every distance in the same change. Different movement, placement or cut rules may require wider bounds.

### Bounded page storage and its limit

The small-pool trial starts at 284 MiB (297.796 MB) including the table. It saves **95.420 MB of allocation** against 393.216 MB. It keeps 24,000 logical slots, so it does not itself solve 106% demand. A single table of KiB block addresses serves every consumer. The shader keeps the same virtual offsets and seeds. Only NEAR data takes the four-lane decoder. Each lane has a two-word descriptor after the original 64-byte header. A high bit in the translation marks a coded page. The loader returns ordinary validated pages. The draw worker copies a temporary page and builds the summaries and packed lanes at upload. It retains no extra expanded cache.

The allocator checks capacity before changing ownership. Writes to payload, then table, then the cut are ordered on one queue. An incompressible page can still occupy 16 blocks. If the mix exceeds the reservation, the trial preserves pending pages and promotes **once**, before the next cut, to 394.752 MB including the table. It copies the old buffer, rebinds both cut and draw paths including hiders and flushes pending writes. This may temporarily require **692.548 MB for pages alone** and needs a device able to bind the larger buffer. This fallback is unsuitable as a hard phone memory cap. Before enforcing that cap, reserve each incoming group's actual blocks while keeping its parent visible and account for eviction explicitly in the streamer.

The Wasm client check, release build and 37 GPU library tests passed on the trial tree based on `213338c`. Tests cover constant, palette and full-width lanes, cross-word and cross-block reads, reused slots, literal ends, an unpublishable allocation, camera and cell jumps, list remapping, scaled and moving copies, field jobs, the second cut, nonfinite bounds and diagnostic growth. Naga also accepted standalone assemblies for eight cut steps, two hider stages, baked and sky.

### Warmed pipelines change the answer

With the release's direct warm draws enabled, the first-use cost was already largely paid. In a WebKit pair on the same 830 × 1805 route, the masked/control processes started the main pass test at 1,676/1,671 MB with 614 MiB unmapped apiece. The route held over Pine Hollow at 60 m for six seconds, crossed east into Mossgate and came back. At 1, 5, 15, 22 and 30 seconds, cumulative peaks were 1,847/1,883, 1,848/1,883, 1,852/1,883, 1,852/1,883 and 1,956/1,931 MB. Both ended at 615 MiB unmapped. In the filtered run 60,475 of 139,130 commands were skipped, with zero omissions among 17,779 nonempty lists in 1,855 checks. The main pass used 50 distinct identities versus 90. Reusing a single omitted identity, rotating identities, restoring all calls, filtering again and then stopping for 5.5 seconds moved the peak reading from 1,956 to 1,955 MB and left unmapped memory flat. The observations fit retained high-water storage. They give no evidence of recovery each encoder or each frame. They do not distinguish driver retention from WebKit caches.

In the Rust trial on `play3-25`, control first, both options together reduced peak from 1,937 to 1,852 MB but increased the median of four worker medians from 2.51 to 3.38 ms. The most commands fell from 84 to 44. Unmapped graphics changed only from 543 to 542 MiB. No nonempty list was missed in 23,018 opportunities. An earlier JavaScript filter walked 179,403 entries for about 2.48 ms per frame. Release 25 has no such walk. **Reject the filter.**

### Pages alone in the reverse order

One WebKit pair on `play3-25`, small pools, with ordinary warming. Compact ran first, then control, using the same binary with filtering disabled. Each peak includes earlier phases. CPU is the drawing worker median in that phase.

| Phase | Control peak MB | Compact peak MB | Control CPU ms | Compact CPU ms |
|---|---:|---:|---:|---:|
| Spawn | 1,729 | 1,638 | 2.62 | 2.42 |
| Pine Hollow eye | 1,837 | 1,744 | 2.68 | 2.62 |
| Pine Hollow 60 m | 1,940 | 1,853 | 2.72 | 2.58 |
| Across the border | 1,952 | 1,862 | 2.78 | 2.76 |

Pool bytes fell from 736.719 to 641.299 MB. Wasm grew from 132.448 to 133.956 MB. The two Pine cuts matched at 739,366 and 1,558,141 triangles. Spawn and border cuts differed. There were zero device losses or GPU errors, and no missing nonempty lists in 35,039 observations over 3,559 readbacks. There was no promotion. The 2.70 versus 2.60 ms median result is consistent with no sustained penalty in these holds. It cannot establish a speedup or price bursts during flight.

The separate pages-only commit `fc66034` keeps tails and NEAR compression, with the feature off by default for integration. It passed 32 GPU library tests and the Wasm client check. The next change below is needed before relying on the memory ceiling.

### Reservation and loader follow-up

The follow-up on the frozen second streamer review removes promotion, the second buffer, its copy and rebinding. A single 284 MiB buffer contains 290,816 KiB. With 1,500 KiB for the table, 289,316 KiB remain. At 24,000 slots this averages only 12.05 KiB. A mix of 13.6 KiB land and 2.6 KiB NEAR needs about **14% NEAR** to fill every slot, before charging permanent pages separately. A previous camera's average is unsafe as an admission rule.

* Reserve fixed shapes and fixed far slots at 16 KiB each. Before sending a fetch, reserve 16 KiB for **every** page of the group together. A failed reservation leaves the group queued. The parent stays visible.
* The loader validates and patches first, then writes the packed prefix in place. Sixteen length/encoding words in the internal answer keep page positions fixed. The streamer's accepted ticket refunds the difference to actual rounded lengths. No new file format or persistent expanded cache is required.
* Transfer each prepaid charge to its slot as the frame budget permits. Only the last copy completes a group. Cancellation refunds outstanding charges and unpublished slots. Spares remain charged while cached. Released visible slots and their blocks wait for the same GPU completion fence. Return their mappings before the next upload. Steering discounts reclaimable spares and waiting pages, while admission spends only free blocks.
* Estimate the cost of unsent pages from the average size of active, loaded pages. Use this only for quality pressure. The hard limit always uses the actual charges for occupied slots, waiting slots and promises. The accounting test independently reconstructs the total from slots, open tickets and assets. Wrong reply kinds, short or long replies and lengths outside 1–16 KiB retry without publishing anything.
* In the fixed-buffer test full permanent pages and worst-case streamed pages exhaust one arena. The next write is refused before any callback. Reclaim and refill stay inside the original buffer. The shortage simulation checks picture coverage, slot accounting, partial tickets and completed multi-page groups over 120 frames with just 19 full pages available. All 33 GPU and 27 stream library tests passed on the second revision, as did the Wasm client check. This follow-up has no browser timing yet.

For world 27 the native packer measured **8.48 KiB per page** across 150,607 pages. That average hides a possible 384,000 KiB for the densest 24,000. The table gives physical KiB after rounding across whole files. The mix resident at any camera can differ.

| Zone | Land | NEAR | Copies |
|---|---:|---:|---:|
| Brasscap | 13.60 | 3.88 | 3.10 |
| Cratefall | 13.83 | 2.73 | 1.03 |
| Driftwood | 13.41 | 3.18 | 2.31 |
| Glowfen | 14.33 | 1.00 | 3.57 |
| Mossgate | 12.73 | 2.69 | 1.86 |
| Nalati | 12.53 | 1.87 | 2.80 |
| Pine Hollow | 13.85 | 2.04 | 4.06 |
| Signal Dunes | 13.50 | 2.83 | 1.00 |
| Sky Reach | 13.59 | 2.19 | 6.09 |
| Village | 13.02 | 2.12 | 5.57 |

## Twenty phone-sized pictures

Chrome GPU timestamps on the Mac, `play3-20`, 830 × 1805, small pools, one sample, still camera. Positions straddle five borders at local x = ±279 m and z = 30 m, yaw ±1.22, pitch 0 at 1.7 m and −0.28 at 60 m. Each row has 60 baseline frames and 54 matched worker samples after omitting periodic diagnostics. Times are milliseconds, with median pass times. The timestamp intervals overlap, so use the outer span for elapsed GPU time. The instrumented worker and these stationary views cannot certify presentation deadlines.

| Zone / height | k triangles | CPU p50 | CPU p95 | Cut | Main | Bloom | Tone | GPU span p50 | GPU span p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| brasscap / eye | 232 | 1.98 | 2.60 | 0.71 | 1.31 | 1.32 | 1.22 | 2.63 | 5.79 |
| brasscap / 60 m | 592 | 1.91 | 2.40 | 0.70 | 1.36 | 1.44 | 1.13 | 2.59 | 5.10 |
| cratefall / eye | 14 | 1.83 | 2.63 | 0.77 | 1.26 | 1.45 | 1.11 | 2.40 | 3.86 |
| cratefall / 60 m | 618 | 1.87 | 2.51 | 0.67 | 1.44 | 1.25 | 1.23 | 2.41 | 3.81 |
| driftwood / eye | 123 | 1.56 | 1.84 | 0.98 | 1.13 | 1.27 | 1.17 | 2.66 | 6.38 |
| driftwood / 60 m | 133 | 1.54 | 1.89 | 0.73 | 0.55 | 0.64 | 0.60 | 1.56 | 3.85 |
| glowfen / eye | 189 | 2.01 | 2.50 | 0.54 | 0.84 | 0.98 | 0.89 | 1.82 | 4.68 |
| glowfen / 60 m | 406 | 1.91 | 2.59 | 0.71 | 0.69 | 0.69 | 0.62 | 1.92 | 4.65 |
| mossgate / eye | 206 | 1.89 | 2.23 | 0.56 | 0.51 | 0.55 | 0.52 | 1.35 | 3.61 |
| mossgate / 60 m | 798 | 1.83 | 2.23 | 0.85 | 0.83 | 0.61 | 0.56 | 2.14 | 5.08 |
| nalati / eye | 209 | 1.81 | 2.23 | 0.90 | 0.81 | 0.83 | 0.68 | 2.29 | 5.11 |
| nalati / 60 m | 504 | 1.90 | 2.33 | 0.79 | 0.79 | 0.62 | 0.63 | 2.04 | 4.38 |
| pine-hollow / eye | 725 | 2.05 | 2.50 | 0.77 | 1.79 | 1.32 | 1.27 | 2.95 | 5.50 |
| pine-hollow / 60 m | 1262 | 2.05 | 2.65 | 0.62 | 1.53 | 1.01 | 1.01 | 2.38 | 4.96 |
| signal-dunes / eye | 357 | 1.87 | 3.25 | 0.58 | 1.05 | 1.02 | 0.73 | 1.81 | 5.51 |
| signal-dunes / 60 m | 518 | 1.87 | 2.36 | 0.80 | 0.89 | 0.75 | 0.64 | 2.00 | 4.54 |
| sky-reach / eye | 233 | 1.58 | 2.15 | 0.83 | 0.86 | 0.82 | 0.72 | 2.09 | 4.10 |
| sky-reach / 60 m | 251 | 1.57 | 2.05 | 0.86 | 0.67 | 0.63 | 0.64 | 1.88 | 5.96 |
| village / eye | 522 | 1.82 | 2.37 | 1.08 | 1.31 | 1.12 | 1.01 | 2.89 | 6.32 |
| village / 60 m | 539 | 1.81 | 2.25 | 0.87 | 0.71 | 0.55 | 0.53 | 2.02 | 4.92 |

For each variant I used six groups of four frames per pose, stock, variant, variant, stock. All 120 groups per variant matched triangle counts. Divide the difference of the two means by three times submitted triangles for time per corner. Hardware vertex reuse means this is a rate per submitted index. This experiment held a second representation for timing and excluded block translation. The engine trial above includes translation.

| Variant | Median main change | Median relative change | ns per corner | Median GPU span change |
|---|---:|---:|---:|---:|
| Packed points and NEAR | +0.303 ms | +39.12% | +0.2761 | +0.392 ms |
| Packed NEAR | +0.015 ms | +1.66% | +0.0148 | +0.024 ms |
| One-pixel scissor | −0.669 ms | −70.93% | −0.6076 | −0.789 ms |
| Skip geometry draws | −0.076 ms | −7.14% | −0.0778 | −0.653 ms |
| Skip sky draw | −0.300 ms | −31.62% | −0.2752 | −0.276 ms |

Full point packing lost in 91.7% of pairs. NEAR lost in 55%, with a 0.153 ms median absolute difference between the two control frames. NEAR saves 30.77 MB median after the table across the twenty held mixes, range 26.45–49.64 MB. At 402 × 874 the earlier penalties were 59.68% and 3.13%. Three screenshot comparisons had worst mean absolute RGB difference 0.000095 on a 0–255 scale, versus 0.000068 comparing two raw shots. These are close, not identical. In 120 audits all 1,188 nonempty lists were covered.

The last three rows are diagnostic upper bounds on different work and cannot be added. In order of elapsed span, test fewer shaded samples at the same output resolution, earlier rejection of hidden geometry, then a cheaper sky calculation. Scissoring and omitting draws change the picture. None is a release patch. The demonstrated saving here is page memory.

## Fast flight, separate from the stationary pairs

The release 25 streamer was replayed at 120 steps per second on `corner-dive`, after two seconds of lead-in. The simulator used a local network, renderer feedback every four steps and ordinary limits. The laptop replay used world 25 with 1,964 detail rows. The phone-sized replay used world 27 and 960 rows, aspect 0.459834, 23,052 available logical page slots and a 19,594-page limit. This approximation leaves about 64 more page slots than the later 1,012-fixed-slot example. Neither simulation passed the full quality target. The minimum land factors were 0.600 and 0.312 respectively. The simulator reported no broken pictures, but 6,979 and 1,298 late groups in view.

### Uploads and the price of packing

I sorted the actual changed IDs after each update, applied the renderer's gap limit of 16 and counted the 16-byte rows including bridged gaps. These are entry writes alone. Counts exclude room, cell, page and texture updates.

| 7,320 frames per flight | Morph only, share of changes | Entries changed p50 / p99 | Entry writes p50 / p99 | Actual bytes p50 / p99 | Native sort p50 / p99 ms |
|---|---:|---:|---:|---:|---:|
| Laptop | 93.7% | 3,758 / 18,620 | 1,060 / 2,497 | 123,248 / 893,792 | 0.070 / 0.432 |
| Phone-sized | 93.1% | 890 / 12,837 | 244 / 1,154 | 25,952 / 483,072 | 0.017 / 0.262 |

In the first twelve seconds on the laptop, 94.2% of changed entries differed only in morph. The 649 median writes grew to 1,389 at p99. Bridging gaps of 64 instead would give 333 and 509, raising p99 traffic from 468 to 928 kB. The scheduler prices 20 bytes per changed ID, so sending unchanged intermediate rows can exceed its charge. Call counts alone do not establish the main cost. The engine lane's browser profile subsequently attributed about 1.3 ms to 2,033 writes and 18.6 ms to replacing model rooms during the climb, with 19.8 MB rewritten per frame. Fix repeated room eviction first.

In the engine lane's quiet browser profile of release 25, model rooms took 11.0 ms of the worker's 16.9 ms mean during seconds 28–40 of corner-dive. At rest they took 10.3 of 11.4 ms. The streamer took 4.3 and 0.6 ms respectively. During the descent, choosing groups accounted for 1.80 ms, updating the cut 1.31 ms and measuring demand 0.83 ms. The profile sampled Wasm in V8 with the profiler on. Use those shares to rank work. Native replay and the unprofiled page have different absolute times.

For the phone-sized replay I joined the slot, group and part of each arrival to world 27's actual page data. There were 23,564 distinct payloads. Of the 7,320 measured frames, 2,388 received pages and 1,091 received NEAR pages. At p99 there were 30 pages, including 26 NEAR at its own p99, with a maximum of 30 NEAR. The following is optimized Rust compiled to Wasm, called by Node on the Mac. The measurements use thread CPU and opposite orders on the same trace. Empty frames contribute zero. JS callbacks count write ranges without invoking WebGPU.

| Work per frame | p99, two runs, ms | p99 on frames with pages, ms |
|---|---:|---:|
| Original copy to Wasm, pack and place | 0.797 / 0.819 | 0.898 / 0.926 |
| Proposed draw worker placement from descriptors | 0.008 / 0.008 | 0.012 / 0.012 |
| Loader preparation at the same batching | 0.803 / 0.811 | 0.890 / 0.916 |

The comparison removes packing from the frame path. It still costs CPU on loaders. The highest individual placement frame took 1.150 ms in one repeat, so the percentile is no maximum guarantee. The simulator retained stale mappings until slot reuse for this comparison. Both versions wrote 105 ranges at p99 and 160 at maximum including the table. The last byte touched reached 251.8 MB including the translation table, before fixed shapes. The test permitted a larger address range to observe any overflow. No second GPU buffer was allocated in this CPU test. These timings exclude browser message delivery, actual queue writes and drawing. They establish neither Safari cost nor latency to obtain a complete group.

## Reducing streamer work without delaying requests

I tested this independently of the page patch, directly on the frozen second streamer review. Work limits, request order, detail policy and wake distances are unchanged. Time slicing is off. The camera and the host advance by the supplied step even when the machine takes much longer to run the simulation.

* **Choosing loads.** Compute the distance to the eye and the lead path once for a group and the textures it wears. Walk the bits of the still unlinked children in increasing order. Keep the original charge for every child. A visible child needs a hash lookup only if it will be linked. Keep nearest-model queries in their original order because the cached distances depend on history.
* **Updating the cut.** Read a node by reference where possible and skip a slide only when the pinned target equals a nonzero, settled weight. Cache the exact near-distance power by its floating-point input bits. Store both links of a sleeping node together. Each wheel bucket has a sentinel, keeping insertion and wake order unchanged.
* **Estimating demand.** A bit per occupied node lets the sweep jump over empty runs. Charge each empty slot as before, even when the budget ends partway through a word. Siblings share the same parent view test only within a single visit. Compute the four plane comparisons together while preserving the order of the dot product and additions.

### Check the decisions before measuring time

World 27, 2,234 rows, aspect 1.547, 49,152 slots and 41,779 page limit. Both builds settled first and then ran a two-second lead-in. An instrumented native replay recorded the reference draw feedback every fourth frame and delivered it to the other build with the original three-frame delay. It compared the initial full cut, every changed entry and ID in order, ordered page and table requests, copies, cancellations, tile and NEAR changes, quality and work counters. Floating fields were compared as bytes. The replay checked coverage and accounting every 120 frames. No such checks failed.

| Flight | Steps after lead-in | Bytes compared including lead-in | Differences |
|---|---:|---:|---:|
| Corner dive, 120 Hz | 7,776 | 611,802,401 | 0 |
| Skim dive, 120 Hz | 5,400 | 432,695,807 | 0 |
| Reversals, 120 Hz | 18,636 | 1,492,807,391 | 0 |
| Corner dive, observed update intervals | 3,525 | 536,868,810 | 0 |

The last row uses the start intervals from the engine lane’s quiet browser profile. From 28 to 40 seconds the browser made 565 updates for 1,440 display intervals. A larger step can advance more work. Replaying these intervals isolates that effect while retaining the simulated host. It does not reproduce browser scheduling or network timing.

The candidate reduced the streamer's reported storage by 272,448 bytes. The direct build passed 24 unit tests and the Wasm client check. The owner separately matched decision checksums on seven flights with jumps, lost or damaged replies, few seats, view-first loading and steps up to 250 ms. The nine seat tests passed too. The combined build with packing and reservations also passed the 12,000-frame no-allocation test.

### A limit discovered below normal phone capacity

The reservation stress test used 9,000 slots, a 7,650-page quality target and only 900 full pages of physical storage. At the modeled 9.5 KiB mean, one 256 KiB group held in reserve leaves space for about 1,489 average pages. The existing steering correction would need a multiplier of 5.14, above its cap of four. Four stalled runs had only 7–15 KiB free, no spare blocks and no replies in flight. Even one new worst-case page needs 16 KiB. The measured pressure already exceeded one.

The streamer owner therefore tested using the smaller of the logical limit and the estimated physical page capacity for both the sweep and the budget for long-lived copies. The latter had been allowed 42% of 7,650 pages, more than twice the available physical capacity. Admission still reserves the whole group at worst-case size. One view-first case continued to oscillate because two steering rules moved detail behind the camera in opposite directions. After the owner reconciled those rules, **all 48 stress runs settled in 1.9–6.9 seconds**. These covered 3,000 and 9,000 slots, view-first loading off and on, storage for 900, 2,000 or 3,500 full pages, and four seeds. The previously oscillating case took 5.8 seconds. The owner tested this fix separately from the streamer speed comparison.

### How much work the streamer saved

Three native pairs compared the frozen streamer review with `sprint-direct2` on top. Neither build packed pages. Pair order was A/B, B/A, A/B. Slices were off. Both read the same recorded feedback. I took differences of macOS `proc_pid_rusage` counters immediately around each update, excluding world loading, host simulation and trace comparison. The instruction counts include identical probes in both arms. A pair of empty reads cost about 6,600 instructions. CPU time is user time converted from Mach ticks. These figures measure the loaded Mac, with no browser or GPU work included.

| Flight at 120 updates/s | Million instructions per update, before → after | Reduction | User ms before, mean / p99 / max | User ms after, mean / p99 / max |
|---|---:|---:|---:|---:|
| Corner dive | 13.842 → 10.749 | 22.3% | 1.55 / 3.65 / 5.50 | 1.37 / 2.98 / 4.26 |
| Corner dive 28–40 s | 15.583 → 12.235 | 21.5% | 1.78 / 3.63 / 5.34 | 1.66 / 3.13 / 4.26 |
| Skim dive | 15.322 → 11.491 | 25.0% | 2.17 / 4.60 / 7.83 | 1.76 / 3.36 / 5.03 |
| Reversals | 14.810 → 11.190 | 24.4% | 2.20 / 4.40 / 7.68 | 1.95 / 4.13 / 8.03 |

A scheduling pause interrupted the first skim pair. Its exact update was unmarked. I excluded the largest instruction outlier at 29.708333 s and the matching step in its partner as a sensitivity check. Including both gives 15.324 → 11.492 million and the same rounded percentage. No wall times from the pause enter the table.

I also timed the cut, load selection and demand sweep on the update thread. Summing those three durations **within each update** before taking p99 gives speedups of 1.25× in corner dive, 1.17× in the high section, 1.40× in skim dive and 1.07× in reversals. This falls short of 3×. The high section still exceeds the streamer's 1.5 ms mean and 3 ms p99 targets in this test. A native replay cannot establish browser frame pacing.

To rank the next changes I apportioned each update’s instructions by its thread CPU shares. These are estimates. In the high section the cut accounts for 3.79 million instructions, choosing loads 3.94 million and the sweep 2.81 million. On the 15 slowest updates by average user time across the three optimized runs these become 8.70, 8.50 and 2.53 million. I fixed those 15 update indices before trying further changes.

### Three more changes, tested separately

Starting with `sprint-direct2`, I ran one A/B pair per change. The decision rule was to stop a change below both 3% on the mean of the high section and 5% on its 15 previously selected slow updates. The high section is corner dive from 28 s inclusive to 40 s exclusive, 1,440 updates. The all-flight column weights every update equally. Each row compares with the previous retained build.

| Change in test order | High mean, million instructions | High saving | Slow saving | All-flight saving | Decision |
|---|---:|---:|---:|---:|---|
| 2. Load selection | 12.237 → 11.273 | 7.87% | 10.26% | 8.39% | Keep |
| 3. Demand sweep | 11.242 → 10.835 | 3.62% | 1.03% | 2.55% | Keep separately |
| 1. Cut and slide | 10.833 → 10.710 | 1.14% | 1.64% | 1.04% | Stop |

**Load selection** computes the two leads once during a pass with no path, unit lead multiplier, nonnegative leads, unrestricted seats and visibility priority off. The two distances are equal, so the all-round threshold wins. The ordinary land case reuses its own reach and does no key lookup for a rejected child. The far rejection, wake distance and child charge are preserved. Model and lasting children still take the general path.

**The sweep** shares end distance, near floor and the reach-only logarithm within one visit. Distinct reaches get distinct calculations. Each distance retains its own division and logarithm. An unlinked child rejected at the current margin already returns one work unit. Computing the other two levels there would produce unused answers. The sweep clears only the high-section mean threshold. It would miss a 3% threshold across all flights.

**The cut trial** deferred the movement allowance, skipped estimating pixels when the duration bounds coincide and wrote only the weight on ordinary active slides. It touched the same entries in the same order, even when the quantized weight stayed the same. It passed the replay but saved too little to keep.

### Final stack against sprint-direct2

Three new pairs, A/B, B/A, A/B, compared the baseline with changes 2 and 3 together. All six runs matched the same **2,537,305,599 reference bytes per run**, including the initial cut and lead-ins. All five work counts and ordered changes matched every frame. No holes were reported. The retained stack passed 26 unit tests, Clippy and the Wasm client check. Reapplying the patches to a fresh frozen source tree reproduced the tested sources byte for byte.

| Flight | Million instructions per update | Saving | User ms before, mean / p99 / max | User ms after, mean / p99 / max |
|---|---:|---:|---:|---:|
| Corner dive | 10.731 → 9.763 | 9.02% | 0.953 / 2.167 / 3.425 | 0.927 / 2.081 / 2.985 |
| Corner dive 28–40 s | 12.208 → 10.852 | 11.10% | 1.132 / 2.199 / 3.141 | 1.089 / 2.136 / 2.797 |
| Skim dive | 11.475 → 10.185 | 11.24% | 1.240 / 2.472 / 3.637 | 1.172 / 2.418 / 3.401 |
| Reversals | 11.159 → 9.882 | 11.44% | 1.337 / 2.771 / 4.602 | 1.191 / 2.418 / 4.157 |
| All 31,812 updates per run | 11.108 → 9.905 | 10.83% | 1.227 / 2.630 / 4.602 | 1.123 / 2.366 / 4.157 |

On the fixed slow steps the mean fell from 21.821 to 19.393 million instructions (11.13%). High-section instruction p99 fell from 22.364 to 19.855 million. The three all-flight savings were 10.86%, 10.89% and 10.75%. The machine was less busy during these final pairs than during the earlier tests. The baseline itself now meets the high-section mean and p99 goals. Compare times only within the same pairs. Skim dive and reversals still have individual updates over 3 ms, and neither the browser worker budget nor steady 120 Hz presentation has been demonstrated.
