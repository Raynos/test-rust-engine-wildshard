# Nalati crowns, first handoff

> **Read the km table with care.** It used an older measurement that allows one error for the
> whole zone, so its distances are only labels. The control and the trial can be compared with
> each other. For real distances use `cost --limits`, with the eye straight above the middle:
> Nalati with these crowns costs 111,930 groups at 0.5 km, 31,213 at 1, 16,438 at 2, 5,731 at 4,
> 789 at 8 and 103 at 16. With the later spruces for 300 to 1,000 m the first two are 53,246
> and 30,695.

Apply change.patch at the repo root. The GPU lookup correction is separate. The full-resolution comparisons in fixed use that correction in both halves. Left is the control. Right is the trial. The s views are from the ground, the a views from 20° above. Distances are metres to the focal point. Five-way check shows the original bug, copies with shells suppressed, no zone geometry, only standing shells, then the corrected cut.

Paired scratch builds use the same Nalati geometry and kerb-fix cook revision with diagnostic logging. The trial pack adds the SDK marker to the six world/leaves meshes. Only the five repeated crowns qualify. Boughs remain ordinary geometry through 0.5 m, outside the card-size rules. Each large crown becomes 36 triangles and then 4, each one cluster. At the largest copy, the nominal switch distances to the group sphere are about 1, 2 and 4 km including the final fold into the zone. Smaller copies reach the first two earlier. The shell is a coverage approximation, not a bound on each needle’s displacement.

| Step, m | Control triangles | Trial triangles | Pages, control → trial |
|---:|---:|---:|---:|
| 0.031 | 615,687 | 615,687 | 906 → 906 |
| 0.062 | 255,700 | 255,700 | 535 → 535 |
| 0.125 | 292,476 | 292,476 | 665 → 665 |
| 0.25 | 243,546 | 243,546 | 800 → 800 |
| 0.5 | 430,090 | 430,090 | 1,485 → 1,485 |
| 1 | 990,790 | 990,790 | 2,396 → 2,396 |
| 2 | 162,214 | 162,214 | 430 → 430 |
| 4 | 157,389 | 157,389 | 364 → 366 |
| 8 | 315,883 | 88,704 | 693 → 193 |
| 16 | 93,938 | 27,116 | 205 → 64 |
| 32 | 43,391 | 4,676 | 85 → 11 |
| 64 | 5,466 | 0 | 11 → 0 |

The table counts stored zone geometry. For drawn clusters the paired cost runs give land plus standing copies below. These are single-zone distance cuts, before frustum culling.

| km | Control | Trial |
|---:|---:|---:|
| 1 | 4,850 + 51,253 | 4,850 + 12,003 |
| 2 | 4,743 + 20,741 | 4,743 + 1,843 |
| 4 | 7,848 + 1,157 | 2,129 + 1 |
| 8 | 2,455 + 0 | 640 + 0 |
| 16 | 827 + 0 | 103 + 0 |

Cook check passed 200 random and 18 other cuts with both outlines intact. Both cooks warn that independently placed copies can touch and the file is over 52 MB. Eight cook library tests and six SDK leaf tests passed. The cook proof tests DAG cuts, not how the page indexes each GPU copy’s finer group.

Flight shows 1 km above 2 km, at one fifth speed. Two matched passes of 48 poses each travel sideways at 80 m/s and outward at 60 m/s, sampled at 120 Hz. These are spatial samples through the nominal bands, not a frame-rate run. All 192 captures report both detail factors at 1 with no waiting or omitted entries. In the same ridge strip, the mean half second difference of the most changed RGB channel fell from 5.53 to 4.40 and 4.97 to 3.91 out of 255. This also counts edge motion. The fraction above 12 fell from 13.14 to 10.53% and 12.91 to 11.38%. Sky coverage (bright neutral background) fell from 63.1 to 57.4% and 62.4 to 57.4%. The pines keep their pointed tips but are too dense, with too little light variation, and distant broad trees become pointed.
