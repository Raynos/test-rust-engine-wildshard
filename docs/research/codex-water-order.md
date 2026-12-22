# Keeping Nalati’s river open

**Keep the bank and a strip of bed with the river.** Today the cook can move two nearby sheets through each other. The simplifier checks a face against its own neighbours. The cut proof follows shared points, triangle counts and the two zone boundaries. Neither checks the order of independently simplified layers. The ground picture cannot enforce it. In Nalati’s river ribbon, 496 of 529 wet centre samples have less than a metre of water over the authored bed. The median is 0.60 m.

## What the camera sees

Each cell gives **hidden wet centres / exposed dry bank samples**. Lower is better. There are 529 wet centres, with 319 dry samples at 21° above horizontal and 328 at 64°. E is the distance along the ray divided by 1,000.5, in metres at full detail.

| View | Range | As cooked | Water towards eye 1.5 E | 2 E | Bed down 1 E | 2 E |
|---|---:|---:|---:|---:|---:|---:|
| 21° | 1 km | 67 / 6 | 65 / 176 | 63 / 199 | 66 / 35 | 66 / 52 |
| 21° | 2 km | 136 / 27 | 51 / 231 | 48 / 253 | 107 / 54 | 105 / 64 |
| 21° | 4 km | 325 / 14 | 199 / 189 | 194 / 196 | 268 / 32 | 265 / 36 |
| 64° | 1 km | 25 / 25 | 15 / 319 | 14 / 322 | 19 / 74 | 19 / 89 |
| 64° | 2 km | 110 / 32 | 7 / 318 | 5 / 318 | 62 / 68 | 53 / 77 |
| 64° | 4 km | 309 / 22 | 82 / 231 | 54 / 232 | 205 / 50 | 197 / 58 |

The global depth offset exposes almost the entire sampled dry margin from above at 2 km. At 1 km the 95th percentile distance of newly exposed samples from the authored shoreline is 3.2 px at 64° and 3.5 px at 21° with 2 E. At 4 km even unlimited depth bias cannot restore a missing fragment.

I traced the zone triangles from the size trial’s settled camera cuts, aimed at (−52, 28, −155) from the south. I tested the nearest solid against the blended sheet within 8 m of the source station, excluding masks, loose leaves, additive effects and standing models. Samples come from the centre and six interior columns of mesh 75, using the depth in `zones/nalati/src/convert.ts` plus 5 cm. Dry samples also had to be hidden in the finest cut. These are geometry tests, before alpha shading. Hidden counts include genuine occluders (at full mesh resolution, 3 / 5 / 7 wet centres at 21°, one at 64°) and missing local sheet hits (33 and 20 respectively at 4 km). They do not identify every hidden point as a bed crossing.

## What lowering the bed would take

I lowered **existing cooked vertices** under the authored wet ribbon and traced again. This tests what the surviving points can do. It does not simulate a fresh simplification. I left dry points fixed, tapered the drop over depths of 5–30 cm and rejected points more than E + 8 cm from the source bed or over 80 cm above water. This nearest-bed estimate cannot distinguish every rock or deck. Coarse triangles can span the river with no wet vertex, and a moved wet vertex can tilt a triangle across a dry bank.

For a cook trial, mark only water that hides its bed at the target distance. Identify the actual bed and exclude decks, falls, transparent shallows and stacked floors. Split the bed at the wet boundary and retain paired bank points plus at least one submerged row per channel **before** decimation. Lower that row inside the opaque footprint, keeping dry and shared bank points fixed. Use common bank targets and morph weights, or hold both outlines until both groups settle. Check the water stays between bed and deck across projected triangle overlaps, including intermediate morphs and neighbouring cuts. Retain a finer local strip where that fails. Compare the crossing and dry banks again before relaxing any error bound.
