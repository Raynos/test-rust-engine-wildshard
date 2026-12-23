# What the phone-sized world costs on the card

Tests on the shared M5 Max, 22 December 2026. The memory runs used headless WebKit with a touch viewport of 402 × 874 CSS pixels at 3×, an iPhone user agent and the small pools. The engine capped the picture at 830 × 1805, one sample, 960 rows of geometry detail. The ten files were the same in all runs (`play3-20`, engine `9f51efa`). The Mac was also rendering video. Compare adjacent measurements within each test. This is a proxy for the phone. Only a flight on the device can establish its memory limit, thermal behaviour and presentation at 120 Hz.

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
