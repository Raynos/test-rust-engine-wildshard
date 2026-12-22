# What would it take to fly on 100 MB?

M measured, R reckoned from measurements, G guessed budget. Decimal MB.
Scope is the 81 × 81 world, village, turns, 5 km at 100 m/s and back.
R No demonstrated 100 MB path. Budget ≈383 for all ten losslessly,
≈352 with AVIF, ≈250 round trip if every return read hits cache.
R Assumes average mix and no new views in 500 s idle after 100 s flying.
M The village alone asks for 97 MB at 1–2 m against 16 at full detail.
Paying for loose pieces at several distances is the first problem.

## B. Spend on what changes at the eye

M Sky Reach has 2.56 million triangles in its travel input including
collision, yet 5.49 million in the cooked drawing levels. Even the half
metre level has 3.06 million. Even the shared coder still
costs 32.24 MB for its shapes alone, before fine shader data and pictures.

R [Disk ledger](small-disk-astra.md) + coder + finest AVIF ≈364 MB
(687.5 − 463 + 170 − 31). Keep the other streams, including extras.
At the same mix the 489 MB outward costs 259 MB. With no repeat reads
the retrace is free. At the old miss fraction the two legs cost 462 MB.
Even shrinking every outward byte like geometry gives 180 MB. Add code,
world, tables and collision if absent from the trace. Count tables once.

### Try replacing the metre step

M CPU test on actual T5 cluster triangles in model and space zero, own
positions, both sides, no movers applied, no material or light evaluation.
This isolates a layer outside a legal frame cut. Raster at 1 px/m, three
parallel views (azimuth/elevation radians .43/.17, 2.19/.65, 4.6/−.24).
Each cell is encoded MB / % of covered pixels lost / % with depth off >2 m
among all reference pixels hit, pooled. Samples M 488677, 380249, 357343.

| M trial | Sky Reach | Nalati | Cratefall |
|---|---:|---:|---:|
| Input k triangles | 641 | 650 | 451 |
| Snap 25 cm | 5.19/.24/1.16 | 3.80/.01/.63 | 3.48/.02/.72 |
| Snap 1 m | 3.63/.76/4.89 | 2.01/.18/3.62 | 2.41/.14/3.46 |
| Height 1 m | .58/59.34/12.13 | .68/12.60/7.41 | .64/13.76/19.46 |
| Six sides 1 m | 2.45/7.29/15.99 | 1.72/.71/3.23 | 1.39/1.39/13.07 |
| Six sides 2 m | .82/8.40/19.27 | .61/.54/3.94 | .52/1.00/14.29 |

M Snap rounds to one shared lattice and discards zero area faces. Store
delta xyz and indices plus point colour by byte plane, zstd 5. Height
stores first hits from above. Six sides adds the other five axis views.
Store mask, depth to 1/16 m and first corner colour, zstd 5 per stream.
Join valid triples on a fixed diagonal unless depth spans >4 grid steps.
These are optimistic payloads without links, morphs or shader extras.
R At the measured coder's 5.01 B/triangle the originals are 3.21,
3.26 and 2.26 MB. Only Nalati wins on 1 m snaps. Six fine maps even
raise Sky Reach to 1.38 million triangles M. The cheap maps lose the
undersides and sheltered walls. Reject all three as blanket replacements.

M Middle 20 rows of the worst 32 m square for six 2 m maps, Sky view 1.
Each character shows 0–4 covered pixels in a 2 × 2 patch, blank to #.

```text
Original          Snap 1 m          Six sides 2 m     Height 1 m
###########::++#  ##########+::+.#  ######+::::::.    ######+::::::
###########  +:#  ##########+  ++#  +
###########:  ##  ###########.  ##  ##+
###########.. ##  ###########.  ##  ##.
###########+::##  ###########:::##   :
############+###  ###########:####  +..##              :::.
################  ##############:#  #####             +## #
#############:##  ################  #####:.     .      +#.#   ..  : ..
################  ################  ##########++.  .     :#::#####.
################  ################  ###########+   .     .:++####.
```

### Change the unit fetched

M Swept from centre east 5 km through world.json, union by shard, counting
each cluster once. Test distance in plan to group ball, then to the
nearest cluster ball including descendants. Keep empty groups' bounds.
Take all parents, all directions, 30 m minimum, 2 km cap. R Cost by tier
at the shared coder's B/triangle. Only model zero, space zero shapes.
Excludes instances, motion sweep, pictures and padding. This models
policy only. K is focal length divided by allowed pixel error.

| R MB, old/tight | K 1000.5 (1.7 px) | 250 (6.8 px) | 125 (13.6 px) |
|---|---:|---:|---:|
| Sky Reach | 16.14/16.08 | 12.97/12.73 | 10.34/9.85 |
| Nalati | 9.83/9.71 | 7.18/6.85 | 5.65/5.16 |
| Cratefall | 13.54/13.49 | 10.62/10.39 | 9.22/8.75 |
| All | 82.18/81.43 | 59.50/56.95 | 50.38/46.60 |

R Give clusters independent cuts at
radius min(1024, 256 × nominal step in metres), ignoring dependencies.
Group balls ask for 58.9 MB, cluster balls 49.9. At half radius clusters
ask for 32.9. This last cut is illegal. G Rebuild in fixed 32 m patches,
lock shared boundary samples across steps, split long crossing faces once,
keep movers whole. Fetch only intersecting patches with their parent chain.
Show a complete parent until the replacement plus edges is ready. Reuse
the original path for any incompatible shader, animation or seam.

### Recover the kit before the author merges it

M Fit each run of 12 triangles to the first with matching distances
to four corners rounded to mm. Accept a rigid float transform only if
all corners move <1 mm (R <0.086 px at 20 m, focal 1700, near axis).
Matched triangles beyond first use in small metal, small wood (Sky),
camp (Nalati), small metal (Cratefall), small props (Brasscap) were
121428, 79164, 120468, 28884, 165792. R At 5.55 B/triangle less 52 B
per matrix and ID, just .245, .147, .035, .203 MB by zone before looks.
Tiny copies alone won't do it. Don't weld different shading or split seams.

M Nalati camp pack meshes 142–148 (zero based) are 50 runs of 8004
triangles. One index pattern, UV set and aKit. One affine fit per copy
to every 300th corner, checked on all corners, max .042 mm. Refit on
all vertices, predict normals separately, store float bit differences
by byte plane. Positions and normals alone 2.599 → .767 MB (zstd 5,
including matrices). R Zero pixel error with identical arithmetic and
residuals. Don't subtract source savings from cooked bytes.
Preserve kit IDs in camp-kit before batching, share all levels once,
keep local paint, light and exact exceptions. Cap kit cache and expand
to normal pages on workers. G Try this before remeshing an entire zone.

## C. What to ship and what to test

G Engineer days. R MB saved/day for V (outward mix) and Ten (shards).
Pair the first two this week. Rank the rest by column. Ranges overlap.

| Step | Days | V/day | Ten/day | Memory and graphics work |
|---|---:|---:|---:|---|
| Range loader this week | 2 | 99 | 0 | fixed slots, same draws |
| Keep route on disk | 1 | 0–384 | 0 | 250 MB, same draws |
| Shared shape coder | 10 | 21 | 29 | worker tables, same pages |
| Finest AVIF if approved | 4 | 5.5 | 7.8 | staging, transcode or more VRAM |
| Solid coder | 3 | 2.8 | 4 | scratch, no draw change |
| Recover camp kit | 3 | 0–.7 | 0–.7 | fixed kit slots, same draws |
| Patch experiment | 10 | 0–.9 | ≤0 | more edges, finer culling |

G Camp ceiling uses 49 × 8004 × 5.55 bytes once. R With 250 MB disk,
489+384 exceeds 688. Pair ranges and caching. Savings up to
384 require enough space for the return set. G Pin the core, deduplicate
in flight and retain by next crossing. With today's files start on the
far world (1 MB R including code, [start](big-streaming-opus.md#211-the-start)),
add 3–4 in view, reserve 5 for tables, collision and pictures. Count
all responses. Gate flight on safe ground and complete far cover, aim 10,
fail above 25. Defer optional detail. No evidence yet of a 10 MB safe start.

R Ten ≈383 MB after exact solids (34.26 → 22.24 MB),
≈352 with AVIF, ≈250 out at that mix. Even deleting all 170 of base
shapes then leaves 182. G A 100 MB visitor envelope is 33 land, 14 models
and placements, 10 fine attributes, 20 textures, 8 solids, 10 startup
and index, 5 retries. The 33 requires new cuts. Require
a cold replay including turns, stalls and return before promising it.
G For ten at 100, 68 MB of recipes leaves 32 for fallback and startup.
Split by family. M Sky Reach alone takes 107 s and 3 GB to build.

R Four workers at 7.6 M triangles/s each allow 1.82 M triangles in
60 ms before overhead. G Require p95 and worst 24 MB refills under
60 ms including validation and all streams in browser workers. Cap queues
and scratch, hold the last cut on misses. Reject visible changes on turns,
seams and close passes. The raster tests above already fail coverage.

## A. What the authors actually made

M Travel packs paired with the ten shards. Rank exact mesh names by
source array bytes, counting each mesh once including collision. Read
left then right. Columns are name, triangles, decimal kB rounded, distinct
array sets, G target in thousands of triangles stored at 1 m (= keep
collision). Every entry within each name differed bytewise, even when
one shape explains it. Excludes transforms, pictures and derived levels.
Preserve full detail up close. Treat targets as experiments.
Paths under `zones/<slug>/src` omit .ts. Z means zone.ts at zone root,
as are parts/ paths. sm means small. SDK is packages/sdk/src/repeats.
Common prefixes dropped. Numbers in path notes are ranks.

```text
sky-reach  leave 1–3,7 / room/world/island 5–6 / convert 4,9 / SDK 10
           room/world/leviathan/meadow 8 (mover 156)
sm metal         315067 32598  112  16 | sm wood          267222 28003  102  14
sm foliage       167855 22422   57  12 | wood             135487 13890   81  10
Group0/island    256530 11779   89  40 | Group0/ledges    193963  9911   77  24
sm stone          66539  8463   16   5 | Mossback grass    45525  7102    6   5
stone             59786  6629   29   5 | world copies      58174  5469  540   6
cratefall  convert (outside) / solids 8
flat              94120 12482    1   6 | freestone        102252  9720    1  10
sm metal          78283  8602  143   4 | metal             65812  7103    1   4
sm flat           49222  6410   95   3 | rock              45396  6081    1   6
sm freestone      58874  5397   85   4 | solid stone+wood 147962  5264    1   =
sm planks         35168  4826   60   2 | straw             20683  4213    1   2
driftwood  convert 165–237 (buildings includes props, deep includes lifts)
deep ground/edge 413976 47190   36  48 | sm buildings     181767 19353   99  10
deep buildings   138958 12546   83   8 | built buildings  128850 12446   19   8
sm ground         85420 10590  146   8 | sea ground        74897  8634   17  10
ground            62602  4253   48   8 | edge under road   23040  4147    4   4
deep roots       117942  4056   36   8 | cliff rocks       33179  4009    4   4
brasscap  convert / Z 8 / steed 9
sm props         452547 64729 2814  23 | props            396756 57328  177  20
mine props       266699 35724  449  14 | land             582854 24457  255  48
edge              53580  2354   16   8 | canyon mouth      44075  1966    6   6
deep mine         37182  1654  112   5 | solid things      72568  1409    1   =
horse             10436  1378    5   3 | deep tunnel        9254   401   31   2
signal-dunes  room/world/dressing/dateGrove (L lastwater, W wilds)
              land + Z 2 / Z 5 / travel 7 / convert 8–9 (glassflats, L)
L date grove 6   201580  9676    1  10 | sand             315651  7587    1  48
W date grove 6   154460  7414    1   8 | L date grove 1    96737  7361    1   5
solid stone+wood 295863  5515    1   = | W date grove 1    70042  5367    1   4
camel            108720  5094    4  12 | glass fulgurite   36730  4848    1   3
L masonry stone   25755  4782    1   2 | L date grove 7    71472  4610    1   4
pine-hollow  forest / Z 1 / heart 4
forest floor     120846  4491    1  32 | giant wood        27752  1321   11   6
solid trunks      45324  1088    1   = | giant tree wood   22084  1055    1   4
spruce 0 boughs    5396   583    1   1 | giant 11 boughs    6096   512    1   1
spruce 1 boughs    4616   499    1   1 | giant 10 boughs    5920   497    1   1
giant 9 boughs     5808   488    1   1 | giant 5 boughs     5616   472    1   1
nalati  convert / room/world/camp-kit 1 / Z 5,8 / horse 6
camp             592156 31265   13  16 | props             98878 12233   39   6
cliffs           209337  9542   70  35 | barrow            51692  6118    2   4
valley           125000  3516    1  32 | horse             69575  2865    5  12
leaves            16092  1480    6   3 | solid wood        54024  1020    1   =
crag              17200   808    1   3 | water             17782   767    5   4
mossgate  convert (world/built) + small / Z 5,10
road stones sm    85742 12347  235   5 | dressing sm      119091 12156  385   6
hollow sm        102092  9868   86   6 | dressing          94685  9733    6   5
land             204800  5755    1  32 | giant             36023  5222    3   3
hollow            58254  4884    7   4 | landmarks         26731  4316    4   2
landmarks sm      19531  2527   85   1 | solid things      33628  1114    1   =
village  parts/trees / parts/ground 1 / parts/village 9
ground           524288 14713    1  48 | oak0 leaves       26988  2699    1   3
oak1 leaves       26958  2696    1   3 | oak2 leaves       26600  2660    1   3
linden1 leaves    22720  2272    1   3 | linden0 leaves    22278  2228    1   3
poplar1 leaves    15524  1552    1   2 | poplar0 leaves    14944  1494    1   2
fences wood       23804  1278    1   2 | apple1 leaves     12498  1250    1   2
glowfen  parts/fen / Z 1 / parts/travel 2–3 (ties by descending name)
ground           121474  4426    1  32 | ground road        8857   364    1   2
ground verge       4791   246    1   1 | mangrove 9 crown    400    43    1 0.2
mangrove 7 crown    400    43    1 0.2 | mangrove 69 crown   400    43    1 0.2
mangrove 68 crown   400    43    1 0.2 | mangrove 67 crown   400    43    1 0.2
mangrove 66 crown   400    43    1 0.2 | mangrove 64 crown   400    43    1 0.2
```

[Horizon Zero Dawn](https://media.gdcvault.com/gdc2018/presentations/gilbert_sanders_between_tech_and.pdf#page=77)
reports about 10000, 2600, 1200, 212 and 12 triangles per tree.
[Fortnite](https://www.unrealengine.com/tech-blog/an-in-depth-look-at-unreal-engine-4-20-s-proxy-lod-tool)
shows 50820 → 2880 → 412 per building. The last proxy visibly suffers.
M Village oak0 leaves alone exceed twice Horizon's closest tree budget
but serve 103 placements. Pine spruce 0 serves 1073. Share the
crowns, preserve coverage. Nalati already places 70 cliff meshes 968 times.
Mossgate road stones had zero matches in the 12-triangle screen.
Don't budget all those batches as reusable. Give Dunes fronds a shared
curve and seed only where close vertices, wind and contacts match.
M Colour floats alone take 252 MB raw. About 52 MB are constant channels
per mesh. Store defaults once. Keep camp wear and material codes exact.
M Half-size tests give Mossgate heavens 43.3 dB, Village land 37.9,
Sky leaf families 18.1. Log maximum requested mip detail on the route.
Defer unused finest tiles. These scores alone cannot prove oversizing.
