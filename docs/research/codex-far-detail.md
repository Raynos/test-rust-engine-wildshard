# Far detail · stop copying trees into the distance

**Prototype a sparse 3D coverage tree for static scenery.** Keep triangles, shared models and charts near the camera. A packing trial puts the village’s 8 m tier at **8 pages, down from 1,260**. It leaves roughly 16,000 slots for everything else in a village grid. **One central Nine Dragon already breaks that budget with today’s near mesh.** Test that case before building the full renderer.

## Where the pages go

I decoded the clusters in `out/v2` and followed each `source` one step. At T8, **345,536 of 406,307 village triangles (85%)** come straight from placement batches. `cook.rs::make_batch` expands each model’s last shape per copy. The 60,000-triangle target applies per model and stops at step 6. The cook agent’s trim plus non-edge collapse leaves only **2,712** direct copies among 55,162 triangles. Yet its 79 T8 pages alone cost 55,612 slots across the ground view. Its crack check lost 14 triangles. The original top fails at 64.006 m despite using only five pages. Nine Dragon also has 2.60M direct batch triangles among 4.54M at T8.

### Measured occupancy, estimated 16 KiB pages

I clipped transformed travel-pack triangles into a 1 m grid, omitted movers and `far:none`, kept spaces separate, then counted occupied parents. I simulated packing siblings together in groups of ≤16 pages. Columns give the **error band that requests the finer data**, including all retained ancestors in the world totals.

| Unique content of each cell | ≤32 m | ≤16 m | ≤8 m | ≤4 m | ≤2 m | Grid at 25 m / 1 km / 8 km |
|---|---:|---:|---:|---:|---:|---:|
| Village | 1 | 2 | 8 | 31 | 135 | 25,239 / 25,814 / 12,387 |
| Glowfen | 1 | 2 | 6 | 23 | 95 | 21,423 / 21,923 / 12,009 |
| Nine Dragon V1 | 9 | 43 | 200 | 860 | 3,654 | 539,469 / 551,891 / 209,327 |

I summed 81² unshared cells at 562.5 m pitch around a centred camera. Each group uses its parent cells’ box, 1,000.5 m per metre of error, one second of lead (100/300/2,000 m), 2% + 4 m retention and pinned tops. Roots reuse 4 KiB `FARR` with a 1 KiB palette, 64-byte header and six bytes per occupied 32 m cell including address. Nine Dragon’s 5,769 entries add two pinned pages per copy, included above.

**Near limit.** Today’s village T0–4 group boxes with that lead cost another 4,730 slots on the ground. Loading all 715 T5 pages in each of 21 nearby zones would total **44,984** before model pages, roads or movers. Target ≤300 mesh handoff pages per village including batches, leaving 5,510 slots. Replacing the central village with Nine Dragon raises far cost to 29,830. Its central T0–4 alone add 17,978. Split those groups spatially and remove baked-light tessellation first. Reject over-budget layouts. Even allowing 3.4 px and dropping the finest grid costs 124,303 far pages at 1 km for all towers. That concession doubles edge blur and can close canopy gaps.

## How to build and disprove it

1. **Test the image first.** In `cook/src/{scene,look,dag,pages}.rs` bake from placed source triangles. Store 4,000 words per page plus header and rank offsets. Each word holds eight occupied octants, an eight-bit radiance/space palette index, three five-bit axis coverages and a solid bit. Fit extinction to projected transmittance through alpha-tested foliage. Integrate front to back in `gpu/src/wgsl`, skipping empty branches. Compare a backlit village treeline, roofs and a stacked underside against triangles from oblique angles. Reject holes, >2 percentage points sky drift, >1.7 px outline motion or >4 ms GPU. The mask bounds geometry only. Check colour and opacity separately.
2. **Slide in place.** In `format`, `cook/src/world.rs` and `stream/src/{real,brain}.rs`, replace static far triangles with these roots. Use blocks only at startup. Words of width s refine parent octants of width s. Use their diagonal √3 s as error, halving each step. The 1 m words need 0.5 m masks. Top error is 27.71 m. Each group owns whole sibling sets under one parent (measured maximum five children). At parent weight 1 and all pages ready, hide only the replaced range via `source`. Bisect each occupied parent octant in x, y, z. Where only one half survives, give it the full interval initially. Slide each box to its true bounds with the streamer weight. Start with inherited radiance and extinction per metre, then interpolate both. This tiles the parent exactly at zero and contains every final box throughout. Reverse before eviction.
3. **Bridge once.** At 867–650 m to the zone box, use one streamer weight for the entire static mesh cut. Hold zero until all mesh roots and batch model tops are ready. Use a separate readiness counter across bounded groups. Resolve both complete cuts per affected tile. Slide corresponding hits in depth and colour, blend unmatched coverage over the same background, and draw movers once. Use one coverage decision per sample. Keep ordinary mesh slides and shared-edge locks below it. Extend `cook/src/prove.rs` for endpoint equality, boundary rays, delayed pages and reversal. Price both cuts in `stream/src/bin/audit.rs`, then fly the dive and instant turn.

Scratch trial in `/private/tmp/claude-501/s/418837297372/scratchpad/astra-far-detail` (`space.cjs`, `pack.cpp`, `packed`, `hist`, `near`). Occupancy and packing took 5.7 s total on one core after extraction, Mac load around 51. No image, full cook under 120 s, crack or flight pass yet.
