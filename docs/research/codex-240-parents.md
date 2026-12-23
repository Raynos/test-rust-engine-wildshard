# Parent references on Cratefall 11

**Stop at this control.** Referencing points from already decoded direct parents would save an estimated **1.73 MB** on a 69.06 MB download. Shortening the address to just the parent clusters a child replaces raises this to **2.00 MB**. The first scheme makes a cold child request depend on 17 additional base packs at the 95th percentile. That is 330 kB of additional input at the original sizes. Losing the most widely used parent could prevent decoding 732 other groups. The extra dependencies outweigh the saving here. The other zones were not run.

## How often an old point survives

I decoded every base and near shape pack, coarse first. For each coarse record I looked only in the finer group identified by its cluster’s source. Each record counts once, by its closest match at the exact same rounded position, in the same model, space and material. Exact means all eight field families match after accounting for presence, units, group ranges and resolved morph address. One and two count changed families among normal, sun and sky, UV, morph target, baked colour with glow, finished colour with ground share, authored colour and extras. A different local slot for the same destination is equivalent. I excluded placements and coarse clusters replaced by placement batches.

Of 2,027,269 coarse records, only **129,484 (6.4%)** match exactly. Another 558,337 differ in one or two fields. The remaining 592,499 same-place records differ in more, and 746,949 have no same-place match. Coarse and child counts in a row refer to that tier’s two different roles. A coarse point is sought in its child, whereas a child can reference any point in its own direct parents. Empty tiers are omitted. MB are decimal.


| Tier | Coarse | Exact | One | Two | 3+ | Child points | Refs | Parents / group | Gross | Net | Child before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| T10 | 4,827 | 502 | 3,681 | 644 | 0 | 0 | 0 | – | 0 | 0 | 0 → 0 |
| T8 | 33,091 | 5,444 | 21,744 | 5,903 | 0 | 33,093 | 3,779 | 1.00 | 0.021 | 0.009 | 0.171 → 0.162 |
| T7 | 85,582 | 22,720 | 52,858 | 9,114 | 68 | 85,789 | 18,818 | 2.41 | 0.101 | 0.045 | 0.417 → 0.372 |
| T6 | 300,390 | 83,000 | 168,515 | 23,201 | 5,809 | 280,475 | 61,158 | 2.38 | 0.302 | 0.126 | 1.278 → 1.152 |
| T5 | 737,155 | 0 | 359 | 1,058 | 9,712 | 686,223 | 198,569 | 2.61 | 0.894 | 0.381 | 3.146 → 2.765 |
| T4 | 587,487 | 1,150 | 29,231 | 103,586 | 453,284 | 2,293,151 | 221 | 1.00 | 0.001 | -0.002 | 17.410 → 17.413 |
| T3 | 132,794 | 3,834 | 24,774 | 38,940 | 65,246 | 337,502 | 127,582 | 1.99 | 0.629 | 0.250 | 2.556 → 2.306 |
| T2 | 118,824 | 9,972 | 22,907 | 34,885 | 51,060 | 421,491 | 134,404 | 1.93 | 0.711 | 0.339 | 3.128 → 2.789 |
| T1 | 27,119 | 2,862 | 7,798 | 9,139 | 7,320 | 220,165 | 73,851 | 2.38 | 0.371 | 0.169 | 1.456 → 1.287 |
| T0 | 0 | 0 | 0 | 0 | 0 | 411,742 | 151,272 | 2.21 | 0.805 | 0.411 | 2.692 → 2.281 |

The 32.256 MB of groups with parents would cost 30.527 MB. Other geometry stays unchanged, bringing total shape packs from 34.808 to 33.079 MB. Reference addresses take 1.149 MB and field masks and selection flags take 0.959 MB out of 3.837 MB gross. The scheme restricted to exact and one- or two-field matches saves 1.252 MB. Allowing optional parent near data for the child’s near stream adds less than 0.001 MB. T4 is a slight loss because the estimate charges every eligible group one mode byte.

## Cost model and phone impact

- I traced position and attribute tokens including raw bits, normalized the selected probability costs to each pack length, and kept triangles and non-point metadata unchanged. A reference replaces the position and matching fields. Changed fields retain their measured cost. A parent near value cannot satisfy a child base value. The main estimate uses only parent bases. It assumes deterministic rescaling and replay of predictor state. This is a byte model without a new reader, recook or device timing.
- A reference uses six bits for the point and enough bits to index the direct parents’ concatenated clusters. Its mask takes 2 bits for no changes, 5 for one, 7 for two or 10 otherwise. The writer picks only positive local savings, then pays a byte-rounded selector bitset per enabled group and a mode byte per group with parents. The shorter-address variant can name only the replaced clusters, in parent order.
- The baseline enables 3,691 of 8,405 shape groups. Non-root groups list 2.21 parents on average, at most eight. Enabled groups reference 2.19 on average, five at p95 and eight at most. Their longest dependency chain has eight edges. A cold miss can require up to 62 ancestors. The p95 byte and page figures are separate percentiles. These graph measurements apply to the full-address scheme.
- The renderer already waits for coverage. This changes *decoding* too. A worker needs access to the decoded ancestor values, even when the renderer has already uploaded and dropped its CPU copy. A missing parent stalls dependent decodes until retry. Keep the last complete coarse cut on screen. The 732 count includes indirect dependencies. It does not predict visible holes.
- **Decode once on arrival.** A serial pass retaining base groups to their last referencing child peaks at 15.86 MB of card-form payload including the current base. This excludes worker buffers, near data and GPU storage. The largest one-group parent set is 0.34 MB. Reopening the needed parents for every group without caching represents 118.42 MB of base payload across a full pass. I counted bytes. Phone RAM and decode time remain unmeasured.
- Caching complete independent groups after expansion restores random access on a warm disk. Their recorded GPU allocation is **83.10 MB** with near data, or **166.75 MB** serialized in the unpacked line format, versus 34.81 MB in today’s independent compressed shape packs. A disk cache needs versioned keys, atomic publication and eviction. Re-encoding independent compressed packs could avoid expansion on disk at the cost of an extra encoding pass. First use and recovery after eviction still need ancestors.
