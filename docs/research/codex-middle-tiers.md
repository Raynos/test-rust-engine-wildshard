# Village crowns and Brasscap gravel

**Take only the crown fit.** Keep the 60,000-triangle merge threshold. At 4 m the village held 117,760 leaf triangles, 50,005 wood and 33,754 carried forward. At 2 m, 115 lindens supplied 40,250 leaf triangles over 101,560 carried forward. Global merging drove Brasscap to 679k clusters, 443k even with all stones fading.

| Zone geometry pages | 0.5 m | 1 m | 2 m | 4 m | 8 m | 25 m up, pages / clusters / triangles |
|---|---:|---:|---:|---:|---:|---:|
| Village supplied | 512 | 877 | 352 | 492 | 15 | 135,144 / 412k / 18.9M |
| v3, global experiment | 691 | 234 | 128 | 66 | 10 | 46,600 / 150k / 9.1M |
| **Crown patch alone** | 508 | 863 | 209 | 155 | 22 | 82,842 / 252k / 13.9M |
| Brasscap supplied | 6,823 | 2,871 | 582 | 160 | 30 | 158,653 / 424k / 17.1M |
| Fade all stones, normal merge | 6,705 | 1,895 | 567 | 165 | 30 | 147,881 / 383k / 16.9M |

World figures use 6,561 distinct zones, worst of 45 views before culling. Sharing one village costs 4,394 pages. The crown-only result still exceeds the old 12.6M triangle target. At 1 km up it takes 67,971 pages / 183k clusters / 11.4M triangles, at 8 km 7,401 / 31k / 2.4M.

**Fit and proof** — On five standalone tree crowns, turn 48 leaf triangles into a three-ring shell with outward winding, smooth transmission lighting and height-tinted corners normalised to source albedo. Keep 16 original fringe quads. Other triangles collapse onto edges or centres through existing morph targets. The 200-cut check followed 17,428,136 triangles and 19,260 mid-morph groups without cracks, loss or duplication. The existing warning about coincident leaf corners across batches remains.

**At 1 km**, 32 headless poses 0.833 m apart sideways (100 m/s at 120 Hz) lowered the mean half second difference on 46,909 scenery pixels from 25.95 to 20.02. Jumps over 12 fell from 55.69% to 44.20%. In the skyline strip, sky went from 71.46% to 72.24%, foreground RGB from 114/133/80 to 113/134/77. This includes ordinary motion.

**Distance** — The 3456 × 2234 client uses 1,964 rows for selection, so 1.93 actual pixels at each nominal endpoint. At full quality the five table columns morph over 375–500, 750–1,001, 1,501–2,001, 3,002–4,002 and 6,003–8,004 m from group bounds. At quality 0.78–0.87 multiply the first band by quality to the quarter power, the rest by quality. Copies also scale by placement and copy detail. The 490 shells finish at 461–1,000 m from their spheres (median 748), batches by 2,001 m.

**GPU** — Raising 131k to 262k adds 6 MiB for placed and visible rows. At fixed work (57,611 offered, 55,428 seen, 2.24M triangles), interleaved Apple Metal 3 medians at 131k / 262k / 524k were 3.60 / 3.53 / 3.63 ms. This prices capacity only. Above 262,140 visible rows change the four-clusters-per-workgroup dispatch.

**Brasscap** — At 0.5 m, 1.07M original built triangles survive. At 1 m, 540,629 come from 0.5 m and 180,872 are stones. Even removing every stone from the merged shape saved just 9.8% of clusters, below 15%. Stop there. The 424k and 383k figures sum separate peaks for land and copies. Worst single directions were 415,642 and 374,509.

Scratch evidence in `the session's scratch folder, astra-mid/` includes `final/change.patch`, `final.check`, audits and `final-{20,218}-{1000,2000,4000}.png` (original above candidate).
