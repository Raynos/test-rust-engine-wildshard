# Driftwood download audit

**Keep the geometry and collision as cooked.** No single change to this zone cleared 1 MB with the view, walking and climbing intact. The existing format conversion takes the lighter travel source from **71.407 MB to 44.129 MB**. That saving belongs to the format. The earlier source used in the ten-zone budget converts to 55.152 MB.

## What is in the file

Decimal MB. The travel shard has SHA-256 prefix `d6140a3e90d9f1dd`, its pack `0fad71be5c859e6e`. The `68ef469` cook's `renew` produced `922876b321efe379` and checked both ends of the change for 7,052 groups, 3,277,875 triangles and 3,461,540 points, plus 1,625 texture tiles and 1,369 solid pages. This measurement retains the old texture blocks.

| File | Drawn shapes and places | Textures | Solids | Other | Total |
|---|---:|---:|---:|---:|---:|
| Input | 53.481 | 9.180 | 6.730 | 2.016 | 71.407 |
| Converted | 28.381 | 10.495 | 4.840 | 0.413 | 44.129 |

Finest means a cluster has no finer replacement. A high step can still hold original geometry. Land is model zero, including props already folded into it. Near data is charged to its owner. I split mixed groups in proportion to the coder's token costs, separately for base and near, scaled to actual stored lengths. Counts and directory totals are measured. Shares within a group are estimates.

| Converted shapes | Land MB | Models MB | Places MB | Land triangles | Model triangles |
|---|---:|---:|---:|---:|---:|
| All | 6.849 | 20.434 | 1.098 | 972,270 | 2,305,605 |
| Finest across all steps | 3.575 | 13.918 | — | 452,954 | 1,542,191 |
| T4 | 3.033 | 6.984 | 1.075 | 349,132 | 680,050 |
| Finest within T4 | 2.167 | 4.723 | — | 232,216 | 448,815 |

By material, above-water buildings and props take 8.03 MB including 5.11 at T4. Dry Deep buildings take 3.50 including 2.12 at T4. By model name across materials, the Dry Deep floor and rim take 5.05 MB, roots 1.09, and the actual seabed 1.21 (0.74 finest). These two ways of counting overlap.

The cook counts 1,650,148 source triangles and 6,258,962 placed. Counting each placement set once gives 1,687,198 and leaves 4,571,764 repeated triangles. Relative to each set's first copy, 4.48 million turn, 4.28 million change scale and 4.04 million change tint, with overlap. Dry Deep buildings, its plants and above-water leaves account for 1.65, 1.07 and 0.73 million repeats. The file already shares 1,473 models. The two water surfaces match over 89,796 source triangles after reversal and a 40 m offset, with opposite normals, different spaces and shaders. The entire lower model costs 0.41 MB.

## Why the large candidates fail

- **Dry Deep floor and rim.** Of 5.05 MB, 3.82 is finest. T5–8 account for 3.12 MB, of which 2.00 is finest. The remaining 1.12 MB supplies coarser views. In the input these same steps held 4.78 MB, including 1.78 of coarser data. Only 122 of 1,044 input geometry pages touching the floor held no finest content anywhere, about 0.92 MB including nearby data. Deleting those pages would still remove fallbacks.
- **Overlap and burial.** The 99 floor tiles repeat 35,570 of 363,666 triangles including attributes. The 97 root tiles repeat 10,433 of 115,370. The 1.5 m margin in `zones/driftwood/src/convert.ts` protects tile seams. A second screen tested 328,095 distinct nondegenerate floor faces against static opaque geometry, from the centroid and three points 90% toward the corners. Of 32 directions, all outward rays hit within 4 m at all four samples on only 5,295 faces. Only 606 had non-floor cover within 0.5 m overhead at all samples, none within 3 cm. Sampling cannot prove invisibility.
- **Collision.** Converted land, models and placements take 4.300, 0.127 and 0.413 MB. In the 6.73 MB input, 3.43 MB of solid triangles have centroids below −80 m. Matching centroids to static surfaces within 10 cm assigns 1.81 MB to the floor and rim, including 1.10 of steep walls. Only 0.032 MB passed the four-point obstruction screen. Protecting the 136,295 upward faces (normal Y above 0.65, absolute for double-sided faces) and 127,667 neighbours sharing a vertex leaves 90,784 faces worth at most 0.471 MB. A border-locked simplifier at an *additional* 8 cm removed 2,375, about 0.012 MB at the input rate. The cook already allows 8 cm. Stacking errors would exceed that budget and slope alone cannot rule out climbing.
- **Textures.** The kit takes 3.091 MB, including 2.253 at the top mip. Padded UV bounds for 173,944 textured triangles touch 11 of 12 cells and 174 of 192 top-level tile footprints. The shade map takes 1.581 MB including 1.149 at the top mip. Its equal RGB channels carry occlusion for two spaces. Their repetition is already compressed. The panorama takes 0.756 MB and every other individual texture is smaller. The shared picture coder is a separate quality decision.

The burial and simplification screens are offline estimates. No geometry was removed, no collision tolerance changed, and no visual pass is claimed.
