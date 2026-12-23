# Which finest faces stay hidden?

This uses the same files and finest clusters as the [corner ledger](codex-240-geometry.md).

**No triangle is certified invisible by this test.** Of 80,416 sampled static triangles, the first pass flagged 5,287. More rays found a way out for 2,280 of them (43%). The remaining candidates represent about **577,344 triangles / 5.10 MB** across the ten zones. The larger initial survey alone would have suggested 9.10 MB. I would book zero until an owner proves enclosure with actual opaque geometry and checks all placements, shadows and level transitions.

Entries under buried, undersides, insides and unresolved give **thousands of finest triangles / MB**. Testable and all are populations in thousands. The arrow compares raw candidate counts on the same triangles. The combined column excludes unresolved and gives twice the estimated sampling error, from eight bins. It does not bound visibility errors.

| Zone | Testable / all (k) | First → denser | Buried | Undersides | Insides | Combined MB ±2 SE | Unresolved | Largest material (MB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cratefall | 2,363.6 / 2,438.2 | 1,116 → 701 | 70.8 / 0.705 | 27.8 / 0.234 | 35.9 / 0.296 | 1.235 ± 0.134 | 54.9 / 0.475 | rock #3 0.222 |
| Sky Reach | 3,240.2 / 3,512.5 | 1,112 → 630 | 61.1 / 0.728 | 33.6 / 0.385 | 26.3 / 0.278 | 1.390 ± 0.097 | 39.6 / 0.419 | metal #2 0.393 |
| Brasscap | 1,932.7 / 1,971.5 | 507 → 288 | 33.6 / 0.438 | 16.3 / 0.202 | 5.4 / 0.070 | 0.711 ± 0.147 | 27.5 / 0.389 | built #4 0.631 |
| Driftwood | 1,945.6 / 1,995.1 | 733 → 386 | 21.1 / 0.148 | 39.2 / 0.283 | 13.8 / 0.127 | 0.557 ± 0.054 | 148.2 / 1.341 | roots #24 0.325 |
| Signal Dunes | 1,624.2 / 1,706.9 | 636 → 369 | 57.0 / 0.316 | 8.4 / 0.044 | 5.4 / 0.035 | 0.394 ± 0.046 | 14.2 / 0.092 | rock cfb28c #3 0.111 |
| Mossgate | 1,424.8 / 1,473.2 | 413 → 211 | 23.2 / 0.152 | 9.0 / 0.067 | 8.3 / 0.054 | 0.273 ± 0.042 | 36.5 / 0.239 | stone #27 0.081 |
| Village | 798.3 / 799.0 | 134 → 67 | 9.8 / 0.048 | 1.5 / 0.007 | 1.5 / 0.008 | 0.062 ± 0.018 | 6.1 / 0.031 | stone #7 0.035 |
| Nalati | 1,029.9 / 1,060.3 | 515 → 295 | 48.6 / 0.354 | 2.7 / 0.019 | 5.4 / 0.041 | 0.414 ± 0.063 | 21.5 / 0.171 | rock #21 0.318 |
| Pine Hollow | 856.4 / 890.3 | 107 → 47 | 7.5 / 0.043 | 0.8 / 0.004 | 0.8 / 0.004 | 0.052 ± 0.009 | 1.5 / 0.009 | granite 1 #16 0.016 |
| Glowfen | 242.4 / 242.5 | 14 → 13 | 1.9 / 0.009 | 0.6 / 0.003 | 0.0 / 0 | 0.011 ± 0.007 | 0.0 / 0 | asphalt #18 0.007 |
| **Ten zones** | 15,458.2 / 16,089.5 | 5,287 → 3,007 | 334.7 / 2.941 | 140.0 / 1.248 | 102.7 / 0.912 | 5.100 ± 0.246 | 350.0 / 3.166 |  |
| Driftwood old | 2,025.4 / 2,092.3 | 744 → 398 | 20.7 / 0.188 | 41.1 / 0.292 | 14.6 / 0.153 | 0.632 ± 0.081 | 161.3 / 1.761 | roots #24 0.306 |

I built a ray index of world-space collision triangles including transformed copies, skipping water and degenerates. I sampled one in 48 stored finest triangles pseudorandomly and repeated one in four of those with both ray sets. The table uses that paired 1/192 subset. All placements must fail. Movers and models without static placements are excluded. Each test used the centre and three points 91% toward the corners, both sides where drawn, with a 9.5 cm self-hit allowance. A single open sightline removes the triangle.

The initial test tried zenith, 12 upper directions out to 2.5 km, eyes nearest two offsets along the normal and 3 m escape paths along the normal and 24 sphere directions with a route up. Eyes were 1.7 m above upward solid centroids, one per occupied metre cube. The second test added 72 rotated directions, nearest-eye queries toward 2 m and 12 m offsets, and points 97% toward each corner. An open path may be unreachable. A blocked path may be open through a rendered gap. Collision is only a proxy for visibility.

I assigned buried first when at every initial probe at least two of three upward rays first crossed a one-sided solid from behind within 40 m. This suggests enclosure, but does not identify a different owning object. Among the rest, undersides are single-sided with world normal Y below −0.35. Insides had no initial outward ray clear to 3 m. Other failures and inconsistent placements are unresolved. I allocated each group’s bytes in proportion to four times the records plus triangles, shared equally among its cluster’s triangles, then normalized to traced finest MB. Removing a face rarely removes all its points. Driftwood old and slim give 0.632 and 0.557 MB respectively. That small change in candidate bytes cannot account for the 11 MB total reduction.

## Where to inspect on a source edit

These are the ten largest model and material combinations per zone with at least one surviving sample, or all of them where fewer qualify. The first number is estimated MB, followed by the **number of sampled misses**. The ranking uses the denser test. A handful of samples is weak evidence. I cap each item at its eligible stored bytes, so the individual estimates need not add to the survey total. A model counts once even if it has hundreds of placements. Model 0 is the merged world. For it the pack retains material slots but loses individual source mesh names. Other numbers identify the model and material slots in that specific file.

### Cratefall

1. 0.2108 MB (69) — world #0 · rock #3
2. 0.1390 MB (84) — world #0 · plain #0
3. 0.0966 MB (66) — world #0 · metal #2
4. 0.0631 MB (28) — world #0 · plain #14
5. 0.0631 MB (40) — world #0 · paving #23
6. 0.0290 MB (9) — world #0 · plain #25
7. 0.0287 MB (32) — world #0 · plain #35
8. 0.0268 MB (17) — world #0 · plain #30
9. 0.0231 MB (17) — world #0 · brass #22
10. 0.0216 MB (27) — world #0 · land #37

### Sky Reach

1. 0.2131 MB (95) — world #0 · wood #6
2. 0.2067 MB (94) — world #0 · wood #3
3. 0.1607 MB (81) — world #0 · metal #2
4. 0.0939 MB (33) — world #0 · stone #17
5. 0.0761 MB (43) — world #0 · lamp #11
6. 0.0179 MB (5) — small stone #649 · stone #17
7. 0.0178 MB (9) — world #0 · cloth #8
8. 0.0164 MB (4) — small stone #660 · stone #17
9. 0.0160 MB (5) — small foliage #704 · foliage #120
10. 0.0139 MB (4) — small stone #652 · stone #17

### Brasscap

1. 0.2493 MB (101) — world #0 · built #4
2. 0.0147 MB (6) — mine props #1731 · built #4
3. 0.0130 MB (4) — mine props #822 · built #4
4. 0.0099 MB (4) — mine props #1497 · built #4
5. 0.0097 MB (4) — mine props #1722 · built #4
6. 0.0091 MB (3) — mine props #861 · built #5
7. 0.0090 MB (3) — mine props #1712 · built #4
8. 0.0071 MB (5) — small props #554 · built #4
9. 0.0069 MB (2) — mine props #2390 · built #5
10. 0.0066 MB (2) — mine props #2050 · built #4

### Driftwood

1. 0.0215 MB (13) — world #0 · built_air #1
2. 0.0198 MB (15) — world #0 · land #0
3. 0.0196 MB (20) — sea/sea: sea from below #715 · under #15
4. 0.0143 MB (11) — dry deep/deep: roots #1300 · roots #24
5. 0.0126 MB (5) — sea/sea: buildings and props, lifts and lines, cliff rocks #772 · built_sea #12
6. 0.0117 MB (9) — dry deep/deep: roots #1262 · roots #24
7. 0.0111 MB (8) — dry deep/deep: roots #1268 · roots #24
8. 0.0110 MB (8) — dry deep/deep: roots #1290 · roots #24
9. 0.0109 MB (8) — dry deep/deep: roots #1278 · roots #24
10. 0.0099 MB (7) — dry deep/deep: roots #1254 · roots #24

### Signal Dunes

1. 0.1103 MB (151) — world #0 · rock cfb28c #3
2. 0.0327 MB (26) — world #0 · wood00 cfa06a #7
3. 0.0315 MB (24) — world #0 · metal00 cfa06a #10
4. 0.0306 MB (24) — world #0 · stone00 cfa06a #13
5. 0.0204 MB (18) — world #0 · rock be906b #1
6. 0.0198 MB (21) — world #0 · sand #0
7. 0.0161 MB (13) — world #0 · fossil00 5a4d4e #38
8. 0.0132 MB (14) — world #0 · metal00 8f7458 #96
9. 0.0125 MB (6) — world #0 · flint00 cfa06a #31
10. 0.0124 MB (8) — world #0 · palm reeds #34

### Mossgate

1. 0.0196 MB (18) — world #0 · wood #18
2. 0.0132 MB (6) — world #0 · stone #6
3. 0.0106 MB (12) — world #0 · stone #17
4. 0.0066 MB (8) — world #0 · plant #15
5. 0.0056 MB (2) — underfires #1108 · stone #27
6. 0.0043 MB (2) — under glowworm #1618 · wood #28
7. 0.0041 MB (2) — under roothalls #1201 · stone #27
8. 0.0040 MB (3) — built/road stones small #208 · plant #8
9. 0.0040 MB (2) — under barrowroads stalagmite barrowroads 1 #1783 · stone #27
10. 0.0038 MB (3) — under barrowroads #1805 · stone #27

### Village

1. 0.0347 MB (39) — world #0 · stone #7
2. 0.0218 MB (25) — world #0 · wood #0
3. 0.0038 MB (1) — poplar1 leaves #9 · leaf #5
4. 0.0010 MB (1) — world #0 · straw #8
5. 0.0009 MB (1) — world #0 · glass #10

### Nalati

1. 0.3096 MB (222) — world #0 · rock #21
2. 0.0633 MB (41) — world #0 · cave #45
3. 0.0133 MB (7) — world #0 · camp #33
4. 0.0100 MB (10) — world #0 · paint #31
5. 0.0053 MB (4) — world #0 · rock #22
6. 0.0026 MB (2) — cliffs #78 · rock #21
7. 0.0020 MB (2) — world #0 · ground #0
8. 0.0019 MB (2) — world #0 · rock #23
9. 0.0015 MB (1) — cliffs #92 · rock #21
10. 0.0014 MB (1) — cliffs #91 · rock #21

### Pine Hollow

1. 0.0159 MB (16) — world #0 · granite 1 #16
2. 0.0115 MB (11) — world #0 · asphalt #50
3. 0.0076 MB (7) — world #0 · heartwood #12
4. 0.0060 MB (5) — world #0 · bark old #29
5. 0.0048 MB (3) — world #0 · wood_rough b49478 #44
6. 0.0037 MB (3) — world #0 · giant tree bark #9
7. 0.0020 MB (2) — world #0 · lamp steel #52

### Glowfen

1. 0.0074 MB (8) — world #0 · asphalt #18
2. 0.0010 MB (1) — world #0 · asphalt, round #23
3. 0.0009 MB (1) — world #0 · lamp steel #20
4. 0.0009 MB (1) — world #0 · plank #11
5. 0.0007 MB (1) — world #0 · stone #12
6. 0.0006 MB (1) — world #0 · rune #13
