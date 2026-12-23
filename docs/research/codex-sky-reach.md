# Sky Reach travel size study

22 December 2026 · source tree `3c908993` · decimal MB

**No tested change establishes an invisible saving above 1 MB.** The 129,791,055-byte play3 shard takes **64,714,547 bytes** in the measured new encoding. That leaves a 29.71 MB gap to 35 MB. Do not delete step 4 or the undersides of the islands. Stop the small-prop change. Its optimistic saving after the light test is about **0.49 MB** before additional model, placement and level costs.

The two remaining pools worth a larger experiment are tree and root copies (5.23 MB of finest T4 land) and material coordinates across the zone (6.84 MB at T4 including models). These overlap. The separate tree and shader experiments must show their own savings against their own control. No part of those pools is a proven free cut.

## What the file pays for

I counted lengths in the new-form page directories of the play3 conversion, including the near payload with its owner. The geometry holds 58,904,637 bytes. Textures take 592,100, solids 4,602,996, and the remaining records, tables and framing 614,814. Source measurements use the travel control pack s0, a closely related build with a different fingerprint from play3. Named attributions below are estimates. The directory totals are exact for this one conversion. This is not a fresh cook of s0.

A model is a stored shape. Places are batches of transforms. The near column is included in land and models. Points are stored vertex records. A point shared by several triangles counts once within its cluster. Finest means that no finer group replaces the cluster, irrespective of the step number.

| Step | Land B | Models B | Places B | Of which near B | Triangles | Point records | Finest triangles |
|---:|---:|---:|---:|---:|---:|---:|---:|
| T11 | 9,129 | 0 | 0 | 0 | 2,420 | 1,386 | 0 |
| T10 | 56,591 | 0 | 209 | 0 | 13,681 | 9,154 | 0 |
| T9 | 0 | 33,601 | 319 | 0 | 4,970 | 4,112 | 0 |
| T8 | 347,641 | 87,751 | 488 | 0 | 74,903 | 71,572 | 0 |
| T7 | 593,088 | 230,256 | 910 | 0 | 117,970 | 137,737 | 0 |
| T6 | 1,795,212 | 381,839 | 0 | 3,737 | 263,394 | 384,563 | 438 |
| T5 | 4,462,816 | 2,564,528 | 0 | 287,784 | 910,284 | 1,226,703 | 85,339 |
| T4 | 21,917,744 | 11,842,657 | 3,157,786 | 13,775,537 | 3,055,979 | 4,219,667 | 2,462,805 |
| T3 | 921,718 | 4,622,315 | 13,121 | 0 | 443,368 | 735,255 | 382,454 |
| T2 | 429,633 | 2,327,301 | 0 | 0 | 223,529 | 347,824 | 205,935 |
| T1 | 203,135 | 493,242 | 0 | 0 | 85,282 | 100,497 | 80,322 |
| T0 | 367,349 | 2,044,258 | 0 | 0 | 295,215 | 256,707 | 295,215 |
| All | 31,104,056 | 24,627,748 | 3,172,833 | 14,067,058 | 5,490,995 | 7,495,177 | 3,512,508 |

At T4 the 2,462,805 finest triangles comprise 1,755,877 land and 706,928 model triangles. A further 213,574 triangles come straight from placement batches. Even eliminating the entire latter cost would recover only about 1.58 MB before replacement data. Comparing sorted triangle positions in the same model on a 1/1024 m grid finds 204,069 land and 100,648 model triangles in both T4 and T5. That screen ignores appearance, orientation, multiplicity and independent streaming. It cannot justify dropping one side. A later merge cannot recover the cost of the finest land already baked into the body.

T4 has 4,219,667 point records for 2,186,321 distinct positions counted within groups. Keying successively by material, normal, colour, UV, extra values and light splits off 9,763, 511,178, 803,985, 594,071, 1,382 and 3,583 records. These increments depend on key order. Position and UV keys are rounded to 1/1024 and 1/4096 respectively. The remaining 109,384 records include cluster boundaries and values omitted from the key.

| Texture in source order | Top mip B | Next B | Rest B |
|---|---:|---:|---:|
| Cedar, scree and feldspar | 114741 | 26748 | 8263 |
| Westgate wheel tracks | 10565 | 5746 | 3443 |
| Orchard 1 | 2590 | 1190 | 1270 |
| Orchard 2 | 2170 | 960 | 903 |
| Kitewick | 9299 | 4110 | 2382 |
| Goatfell | 2264 | 1074 | 1386 |
| Millstone | 8163 | 3810 | 2801 |
| No wheel marks | 20 | 0 | 0 |
| Eight leaf families | 219739 | 59236 | 22424 |
| Ground picture | 58467 | 14286 | 4050 |

Shared tiles count on first use. Solids consist of 1,293 land pages (4,304,672 B), 71 model pages (186,526 B) and 19 placement pages (111,798 B). A visual occlusion test says nothing about collision.

## Inside the 19.01 MB of finest T4 land

I decoded each group, priced its tokens using the writer's selected tables plus raw bits and assigned each cluster's cost evenly to its triangles. For each triangle I looked up the nearest source surface within 30 mm of its centroid after placement. Coincident candidates can exchange attribution. The tree category takes precedence over copy count. A single set can itself contain pieces assembled earlier. The slope split uses face normal Y above 0.72, below −0.72 or between them.

| Source | Triangles | MB | UV MB | Median longest edge m | Pixels at 5 m |
|---|---:|---:|---:|---:|---:|
| Single placements | 532567 | 6.403 | 1.407 | 1.486 | 506 |
| Trees, mushrooms and root stems | 445220 | 5.226 | 1.436 | 0.976 | 332 |
| Other groups of three or more | 401185 | 4.172 | 1.014 | 0.571 | 194 |
| Pairs | 15691 | 0.175 | 0.041 | 1.363 | 464 |
| Island tops | 104471 | 0.819 | 0.120 | 2.747 | 934 |
| Island cliffs | 192959 | 1.706 | 0.356 | 3.066 | 1043 |
| Island undersides | 47163 | 0.419 | 0.088 | 3.517 | 1196 |
| Unmatched | 16621 | 0.090 | 0.010 | 3.751 | 1276 |

Single wood accounts for 3.43 MB, tree and root cloth for 2.86 MB, folded metal for 1.40 MB and folded wood for 1.38 MB. These are costs, not savings. At 1,964 pixels high and 60° vertical field of view the focal length is 1,701 px. The median longest side across the whole table is 1.448 m, or 493 px at 5 m and 24,633 px at the 0.1 m near plane before clipping. No longest side in that table falls below a pixel at either distance. This face-on scale is an upper estimate for a projected edge. A player can fly below the islands.

### What repeats and what is hidden

Counting every instance set once gives 2,302,512 source triangles in 3,279 sets and 11,551,054 after placement. Of the 9,248,542 repeated triangles, 9,092,845 have a different orientation, 8,916,524 a different scale, and 7,710,017 a different tint relative to the first placement of their set (tolerance 0.0001). Flags overlap. Grass alone accounts for 7,638,351 repeats and is already shared. Other big repeat counts include 308,748 root cloth, 181,243 root foliage and 120,744 tree canopy triangles. They do not each cost a copy of the source in the file.

The SDK surface finder sampled every 157th triangle of the static opaque non-grass set. Among 20,505 samples it found 463 centroids within 25 mm of a similarly oriented surface of another material, 2,923 downward faces and 1,077 downward faces with a blocked centre. At 6,026 centres all tested rays hit something within 4 m. Of those, 2,790 also passed at points 90% of the way to all three corners. The 32-ray test respects front faces. Small holes, moving observers and silhouettes make this a screen for further work. **Zero triangles were certified permanently invisible by this test.**

## Ranked decisions

1. **Keep real tree and root models through the fine levels, then merge them into land.** The gross pool is 5.23 MB. Light, shade and silhouette risk are significant. This is the separate tree trial. For a safe 1 MB win it must avoid more than 19% of that pool after replacements.
2. **Derive eligible local wood, stone and metal coordinates.** There is 4.47 MB of UV in the finest land. The separate laid-place experiment already tests local projection with extra placement attributes. Island UV accounts for only 0.565 MB and encodes tint, iron and ambient occlusion. The ground texture already uses world projection. Removing those UVs would change the shading.
3. **Reject the small-prop change.** The trial budget is under 0.6 MB after shadow rejects. It adds a second path for distance and shade. See the counts below.
4. **Stop corner welding and island simplification.** Of 3,538,758 referenced source points in meshes with complete attributes, 308,813 were already exact duplicate candidates. Tight normal, UV and colour tolerances found only 6,877 more. The separate tone-mapped trial compared six gains, kept a single representative, and skipped laid geometry entirely. No change to laid coordinates was accepted.
5. **Leave procedural rebuilding for a format experiment.** Pole and cylinder rims, beam boxes, wind strips and the seven-blade grass tuft have small parameter sets. The tuft already shares geometry. Reproducing placement, distortions, baked light and seams in the browser needs independent cost and visual tests. No MB credit here.

### What was built and why it stopped

The isolated TypeScript variants covered standing copies, then fully small copies, then planar cap retriangulation and bounded round-part tessellation on top. A separate variant tried the tone-mapped weld. The combined round-part and instance pack built with 11,472,174 placed triangles. Its generator retained 168 sets, avoiding expansion of 37,510 standing and 42,506 small duplicate triangles. The SDK packed equal sets together.

Running SDK `keepShade` on the reconstructed static opaque scene from that pack tested 988 placements in 144 packed sets. It rejected **334** (192 of 540 in the 500 m band, 83 of 257 at 900 m and 59 of 191 at 1,500 m). The test compares one copy light with per-surface samples, allowing at most 12% of samples to differ by over 15% of full light. After sharing identical sets there were 82,540 duplicate triangles to start with. Summing triangles per model times max(0, surviving copies − 1) leaves **47,390**, or 43,240 if three good copies must remain. At the folded group's observed 4,172,259 B / 401,185 triangles, about **10.4 B per triangle**, those counts imply 0.493 or 0.450 MB gross. They exclude any compensating costs. They are not measured file deltas.

The original trial could fade previously permanent props. Joining rejected copies could also make them shrink toward a distant origin. A replacement patch keeps standing copies through coarse merging, tests shade before making blocks and preserves permanent blocks. The lead retired the idea before a joined build. The threshold pictures, cook checks and paired file measurements were cancelled. No version is recommended for shipping, and no visual pass is claimed. The intended gate was a drawn and solid SDK comparison within 0.1 m and 0.5 m², a clean cook check, paired 2, 20 and 100 m pictures, and at most 2/255 mean absolute RGB difference in every 16 by 16 window at the near plane and 5 m.

### Rock

On the s0 source I ran meshoptimizer with locked boundaries, an absolute threshold and normal weights of 0.1 per axis, separately by mesh and slope class. The existing indices select surviving source attributes. At 2, 5 and 10 mm the 256,532 island triangles lost 0, 0 and 6 respectively. The 193,958 ledge triangles lost 8, 12 and 22. Worst reported errors were 1.81, 4.20 and 9.29 mm. These are simplifier errors, not a measured surface-distance bound. Even the largest budget removes only 28 triangles.

## What a point costs after coding

The 2,271,705 finest T4 land points account for 66.94 bits per record including both payloads. These are token costs, excluding pack framing. An indexed triangle corner is a reference to a record.

| Field | Bits per record | MB |
|---|---:|---:|
| UV | 15.753 | 4.473 |
| Position | 12.442 | 3.533 |
| Finished light | 7.785 | 2.211 |
| Author colour and extra | 7.722 | 2.193 |
| Topology and reuse | 6.911 | 1.963 |
| Normal | 6.311 | 1.792 |
| Coarse target | 4.544 | 1.290 |
| Sun and sky | 4.514 | 1.282 |
| Headers | 0.959 | 0.272 |
| Baked colour | 0.003 | 0.001 |

The exact coder already predicts the area-weighted face normal, a neighbour or the first face, then stores a residual if needed. Those four choices occurred 484,990, 685,767, 17,974 and 1,030,683 times. Allowing one octahedral unit changed 303,263 normals (up to 3.86°) for 0.166 MB. The light pair already uses five bits each and finished colour uses six. Six or five fractional bits on ground tint and occlusion plus dense six- or five-bit author channels saved an estimated 0.760 or 0.994 MB when re-encoded. Rounding author channels back to the existing eight-bit scale saved only 0.506 or 0.733 MB. No perceptual equivalence was established.

Of 588,532 points aiming outside their own group, only 328,740 needed a new position after reuse. Substituting the rounded parent for the ordinary predictor and verifying the reconstructed point values saved 0.148 MB. Choosing whichever residual used fewer significant bits saved 0.279 MB before selector bits and decoder dependencies. The base position step is already at least 1/256 m, apart from precision extensions at seams. No individual predictor approaches the 2.85 MB needed to save 15% of this land.

## Densest source meshes at 5 m

For each stationary mesh without a leaf animation stream, I transformed every placed triangle and divided the count by total surface area scaled by (1700.87 / 5)². This ranks face-on density at constant depth, without overlap, clipping, back-face removal or a camera visibility claim. IDs are zero-based s0 mesh indices. The 20 meshes together account for only 10,640 placed triangles. Even removing all of them at 10.4 B per triangle would be about 0.11 MB before accounting for sharing.

| ID | Mesh and material | Source triangles | Placed | Triangles per 1,000 px² | Under 1 px² |
|---:|---|---:|---:|---:|---:|
| 2726 | world/small wood that stays (wood) | 64 | 64 | 74.64 | 0 |
| 2762 | world/small hide that stays (hide) | 1540 | 1540 | 21.58 | 0 |
| 905 | Millstone • departures/Millstone • departures • wood copies (lamp) | 10 | 40 | 21.41 | 0 |
| 2764 | world/small hide that stays (hide) | 180 | 180 | 12.47 | 0 |
| 904 | Millstone • departures/Millstone • departures • wood copies (lamp) | 20 | 80 | 11.54 | 0 |
| 2761 | world/small hide that stays (hide) | 704 | 704 | 11.20 | 0 |
| 2775 | world/small cloth (cloth) | 4000 | 4000 | 11.02 | 0 |
| 1959 | world/world copies (lamp) | 132 | 396 | 10.68 | 0 |
| 2258 | world/world copies (lamp) | 24 | 96 | 7.80 | 0 |
| 2730 | world/small wood that stays (wood) | 8 | 8 | 7.71 | 0 |
| 771 | Kitewick • streets/Kitewick • streets • wood copies (lamp) | 20 | 280 | 7.38 | 0 |
| 772 | Kitewick • streets/Kitewick • streets • wood copies (lamp) | 8 | 24 | 7.26 | 0 |
| 774 | Kitewick • streets/Kitewick • streets • wood copies (lamp) | 8 | 24 | 7.26 | 0 |
| 830 | Hollow mill • sixteen iron bearings/Hollow mill • sixteen iron bearings • wood copies (lamp) | 192 | 768 | 6.96 | 0 |
| 2113 | world/world copies (lamp) | 156 | 624 | 6.42 | 0 |
| 1928 | world/world copies (lamp) | 156 | 468 | 6.42 | 0 |
| 967 | rootvault_air_1/lamp (lamp) | 24 | 48 | 6.40 | 0 |
| 1926 | world/Galespine • singing gut and bronze copies (lamp) | 144 | 432 | 6.12 | 0 |
| 1924 | world/Galespine • singing gut and bronze copies (lamp) | 144 | 432 | 6.12 | 0 |
| 1925 | world/Galespine • singing gut and bronze copies (lamp) | 144 | 432 | 6.12 | 0 |
