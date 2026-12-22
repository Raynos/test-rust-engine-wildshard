# Endless worlds, whole planets and tiny engines
Research date: 22 December 2026. Web only, nothing built or measured here.
**Sum** = my arithmetic from linked numbers. **Guess** = my judgement. **Community** = not from the makers.
Our screen in all sums: 2,234 rows, 60° tall, so 1 m at 1 km is 1.93 pixels.

## 1. Ten lines for the lead
1. **One 16 KB size per zone breaks between 0.5 and 4 km.** With half of it for colour, a texel is 4.1 m wide.
   That is 2 pixels at 4 km, 8 at 1 km, 16 at 500 m (sum). Beyond 4 km the idea holds.
2. **The fix is a ladder, and it is cheap.** 16 KB from 4 to 8 km, 64 KB from 2, 256 KB from 1, 1 MB from 0.5 km.
   Each doubling of distance costs the same 7.4 MiB, in all directions: 30 MiB for the four, in any world (sum).
3. **At 500 m/s that ladder needs 50 Mbit/s; without the 1 MB step, 23** (sum). So speed picks the step, and
   a slow line gives a softer picture, not a hole.
4. **I found no published method that makes 16 KB look right near.** About 1,600 triangles leave a worst error near
   2% of the model's size: some 17 m on a zone. Our own 4 KB records are 23 to 255 m off. See 4.2.
5. **Use a coloured mesh, with the ground and the things on it cooked apart.** Height fields lose islands, cards lose
   the view from above, splats and neural forms cost more. Trees need their *covered area* kept, or forests thin out.
6. **Page the index in blocks of four levels.** Google Earth does; 3D Tiles also uses fixed blocks. One 16 KB page covers 16 x 16
   zones; a million zones is three pages deep, and about 12 pages in memory (sum).
7. **Never walk that index one level per round trip.** Nanite's whole index stays in memory, which avoids it: each
   missing level would add one more wait, seen as a pop. Load index pages by distance, long before they are needed.
8. **Loading only what is visible is proven, but only on top of a full coarse set.** Voxy asks for at most 50 pieces
   a frame, skips hidden ones and draws the parent meanwhile. After a turn you see the parent. So part 3 needs line 2.
9. **Shapes can shrink, not vanish.** Good formats take 3 to 5 bytes a triangle for shape alone, 6 to 14 with looks.
   WebGPU has no mesh shaders, so unpack each page once, in a compute shader, when it arrives.
10. **Generating saves disk, not graphics memory.** .kkrieger is 96 KB and would be 200 to 300 MB stored. For
    hand-made zones expect a third to a half of shape bytes (guess), nearly all of it copies and plants.

## 2. Take / avoid
| Idea | Who | Gives us | Costs | When |
|---|---|---|---|---|
| Ladder of sizes | clipmaps, Voxy | right look, fixed MB | 3 more cooks | now |
| Index in 4-level pages | Google Earth | no world table | 16 KB pages | now |
| Parent stays till child is in | Voxy, DH | no holes | parent's memory | now |
| Card finds what is missing | Voxy, Nanite | few bytes | frames late | now |
| Throw out by "last seen" | Voxy | fixed pool | one u32 a node | now |
| One shared far shader | see part 4 | no hitches | baked colour | now |
| Cap colour error by area | Unreal, meshopt | 32% less loaded | re-cook | now |
| Keep leaf area in merges | Nanite | forests stay full | odd up close | now |
| Unpack once in compute | Nanite | smaller pages | new shader | next |
| Trees built from parts | Nanite 5.7 | 100x less disk | cook work | later |
| Splats for zones | PlayCanvas | soft detail | sort, fixed light | avoid |
| Whole index in memory | Nanite | instant asks | grows with world | avoid |
| Start needs the server | MSFS 2024 | small install | bad first days | avoid |

## 3. What this says about the leading idea
**Part 1, tiny version always loaded: right, but one size is not enough.** The best-documented engines here keep a
coarse version under everything. But 16 KB to full pages is one huge jump, and Voxy, Distant Horizons and
Google Earth step by 2 in width. Our first proposal shows its 16 KB tile from 1.4 km inwards: 6 pixels a texel or more (sum). The ladder, all directions, seen from above:

| Step | Seen from | Zones | Pool | New at 500 m/s |
|---|---|---|---|---|
| 16 KB | 4 to 8 km | 477 | 7.4 MiB | 3.3 Mbit/s |
| 64 KB | 2 to 4 km | 119 | 7.4 MiB | 6.6 Mbit/s |
| 256 KB | 1 to 2 km | 30 | 7.4 MiB | 13.3 Mbit/s |
| 1 MB | 0.5 to 1 km | 7 | 7.4 MiB | 26.5 Mbit/s |

- The rule: bytes per zone grow as 1 / distance², zones in a ring grow as distance². They cancel.
- New zones per second = 2 x radius x speed / 562.5², counted at the outer radius of each step.
- Not in the sums: walls seen from the side, caves, spare slots. Plan for double, 60 MiB (guess).
  Beyond 8 km, 16 KB for 2 x 2 zones keeps the same look by the same rule.

**Part 2, internet to disk ahead of time: confirmed.** Flight Simulator 2024 streams nearly everything into a disk
cache. The weak spot is the first visit at 500 m/s. The ladder softens that: order the queue by step, coarse first,
for *all* directions, then the flight path. Never let one full zone go before a neighbour's 64 KB.

**Part 3, only visible groups from disk to the card: confirmed, with conditions.** Voxy ships this. Conditions:
- The coarser parent must already be on the card. A turn or a corner then shows a softer picture for some frames.
- Ask one step ahead for a margin round the view, and for what sits just behind near edges. Otherwise every doorway
  shows the parent. In Voxy, hidden and off-screen pieces are never asked for.
- Requests must slow down when the unpack queue is full. Voxy scales them by the free share of its queue, squared.

**Part 4, tables, shaders, skies and solids stream too: partly confirmed.**
- Index: yes, see 4.1. Only the root is known at the start in Google Earth and 3D Tiles as well.
- Shaders: **I found nobody in this family with a set per place.** Teardown draws every object the same way, from a
  volume and a palette. So we have no example to follow. All far steps should use one shared shader; a zone's own
  shaders may only add to a picture that is already complete without them.

**What is missing from the idea:** the middle steps, a rule for forests from afar, a plan for the index, and a limit
on wasted detail. On the last: NVIDIA's Zorah scene loaded 996 MB of shapes for one view. Capping the *colour*
part of the error cut that to 678 MB [17]. If our cook mixes colour with shape in its error, check this first.

## 4. The four special questions
### 4.1 Memory that does not grow, and the index
**Voxy** (Minecraft; source is public but *all rights reserved*: ideas only, take no code) [1]
- Unit: 32 x 32 x 32 cells at five levels, so the top piece is 512 blocks wide.
- Only the *top* pieces are loaded by distance, as a ring round the player, a limited number at a time.
- Everything finer is asked for by the card itself: it walks the tree, skips what is hidden or off screen, and
  writes at most 50 requests a frame. If the finer part is missing, it draws the parent.
- Pools: one shape buffer, normally 512 MB to 4 GB, chosen once, leaving 1.5 GB of the card free where it can.
  At most 1,048,576 pieces with 32 bytes of facts each. Shapes come in units of 8 bytes. Uploads aim at 2 MB a frame.
- Below 256 MB free it drops the 256 pieces seen longest ago, found by a compute shader.
- All else is on disk, keyed by level and position. So no table of the world is needed.

**Google Earth** (community, 2020) [2]: a root record points to a "bulk" record; that one points to data *and* to
further bulk records. The published viewer opens a new bulk every **four** levels.

**3D Tiles** [3]: the tree is cut into "subtrees of fixed size". One bit says whether a tile exists; its address
follows from its coordinates. With 7 levels, a subtree has 5,461 tiles: 683 bytes for that bit list (sum).

**For us** (sum): 4 levels = 4 + 16 + 64 + 256 = 340 entries. At 48 bytes (16-byte hash, sizes, error, flags) that is
16,320 bytes: one page. Pages needed near the camera: up to 4 per depth, 3 depths, 12 pages = 192 KB.
At 81 x 81, 36 pages hold the finest four levels. This beats keeping child hashes inside the coarse tiles,
because that chain costs one wait per level when you jump. Nanite keeps its full index in memory to avoid that [4].
With small index pages loaded by distance, requests can still skip levels.

### 4.2 A whole zone in 16 KB
What 16 KB can hold (sums for a 562.5 m zone; the last three columns are my judgement):

| Form | In 16 KB | Detail | Ground | Above | Cliffs, isles |
|---|---|---|---|---|---|
| Height + colour | 65 x 65 | 8.8 m | fair | good | **lost** |
| Mesh, 5 B/triangle | 3,300 | 14 m edges | good | good | yes |
| Voxel surface, 3 B | 5,400 | about 9 m | blocky | good | yes |
| Splats, 10.5 B | 1,560 | 14 m apart | blurry | blurry | yes |
| Flat cards | 37k texels | few planes | good | poor | partly |
| Round impostor | 1 small thing | n/a | good | weak | per object |

Published sizes and errors. They measure different things, so do not compare between groups:

| Method | Real size | Real error | Source |
|---|---|---|---|
| Best automatic low mesh, 2023 | 1,631 triangles | worst 0.022 | [5] |
| Plain edge collapse, same test | 1,629 triangles | worst 0.031 | [5] |
| Cards, Eiffel Tower, 2003 | 40 cards, 658k texels | 6% allowed | [6] |
| Impostor of a person, 2025 | 328 to 12 KB | 24.0 to 19.4 dB | [7] |
| Splats, same person | 19 to 0.77 MB | 36.7 to 24.0 dB | [7] |
| Impostor you can relight, 2025 | 23 to 45 MB | 1/2 to 1/9 of old | [8] |
| Voxels with looks, 64³ helmet | 9.7 MB | RMSE 0.158 | [9] |
| Neural (N-BVH), city block | 180 MB | FLIP 0.039 | [10] |

The 0.022 averages the worst distance of 100 models. Read as a share of the diagonal (my reading), it is 17.5 m on
our zone. Those were single objects of about 120,000 triangles; a zone is harder. What follows:
- **Mesh wins at this size.** It is the one form that works from the ground, from above and from below, uses the
  pipeline we have, and can change over by sliding points. Repairing and joining surfaces *before* simplifying took
  the worst error from 0.031 to 0.022 in that test.
- **Spend the bytes by eye, not by metres.** Suggested split (guess): 7 KB skyline and big shapes, 7 KB colour,
  2 KB for borders, light and water. Colour: a small picture for ground, points for walls.
- **Floating islands and towers:** cook them as separate closed shapes with a guaranteed few triangles each. One
  simplification of the whole zone can spend everything on the ground.
- **Trees are the known failure.** When every leaf is one triangle, the only next step is to delete leaves, in every
  group at once: hedges thin out and vanish [17]. Nanite and meshoptimizer widen what is left to keep the area.
  Epic now also swaps to voxel bricks (4 x 4 x 4, up to 128 a cluster) where that has less error [11].
  For us at 16 KB: turn forests into closed green hulls with the right covered area and colour (guess).
- **Splats** need sorting each frame and usually carry baked light. PlayCanvas streams them in browsers under one
  budget for the whole scene, 1 million by default [12]. That is good for us too: detail settles under one number.

I found no paper from 2023 to 2026 that tests kilobyte-sized stand-ins for whole landscapes. We must test this
ourselves: three zones (cliffs, islands, forest), two or three forms, seen at 1, 2, 4 and 8 km, low and high.

### 4.3 Shapes on disk
| Format | Bytes per triangle | Counts what | On the card? |
|---|---|---|---|
| Draco | 0.5 to 0.95 | shape only | no, serial |
| NVIDIA micro-mesh | 0.8 to 2.4 | shape only | special hardware |
| AMD DGF, 11 to 16 bit | 2.7 to 5.4 | shape only | yes, any triangle |
| AMD DGFS + zip, 2026 | about 20% under DGF | shape only | possible, CPU now |
| Strips (Kuth 2024) | 4.0 | shape only | yes, mesh shader |
| Laced wires (2024) | 4.7 | shape only | yes, mesh shader |
| Nanite on disk, 2021 | 5.6 | all, all levels | yes, about 50 GB/s |
| Nanite in memory | 8.7 | all, all levels | read directly |
| NVIDIA Zorah, 2026 | 14.4 | all, all levels | unpacked by CPU |
| glTF + meshopt, lossy | 9.3 | all, finest only | unpacked by CPU |

Sources: [13] Draco, micro-mesh, DGF, strips; [14] DGFS; [15] laced wires; [4] Nanite; [17] the last two.
The 8.7, 14.4 and 9.3 are sums: 7.67 GB / 882 M, 47.0 GB / 3.26 G and 15.3 GB / 1.64 G triangles.

- **Connections are nearly free now.** Strips take 5.9 bits a triangle [15], meshoptimizer's cluster codec 5 to 7 bits
  [16]. In Zorah, 41.9 of 47 GB is *points* and only 2.6 GB triangles. So work on points: fewer bits by step,
  share them between groups in a page, store differences from the parent.
- **CPU unpacking is fast too:** 7 to 10 GB/s on one desktop core for cluster connections, 3 to 6 for points [16].
  A browser will be slower, but the ladder needs only 23 to 50 Mbit/s.
- **What we can unpack in WebGPU** (my judgement, not tested): fixed-width bit fields per cluster, differences with a
  running sum, and strips. All can run in parallel. DGF's own code for this is HLSL. The meshoptimizer codec can
  also be decoded on the card, but not straight from a mesh shader [17]. Zip-like coding is serial: use a worker.
  Do it once: Nanite's strip decoding was not fast enough for every frame, so it runs on arrival [4].
- **Target for us** (guess): 6 to 8 bytes a triangle on disk with colour and light, 9 to 11 on the card.

### 4.4 Rules instead of data
- **.kkrieger** [18]: 97,280 bytes; stored the normal way 200 to 300 MB. Long loading, as all is built first.
- **Immersion**, a 64 KB film [19]: meshes 12.5 KB, music 12.4, engine 12.9, shaders 6.2, textures 4.8. Made as rules.
- **Turning finished art into rules** works less well. People rebuilding building fronts as rules saved 57% on
  average, from 12% to 99%, in about 7 minutes each. Part of the gain came from simplifying the picture [20].
- **Copies are the big win.** The largest tree in the Witcher 4 demo fell from 3.5 GB to 29 MB when built from shared
  parts. One tree in one view fell from 36 to 2.7 MB of streaming memory [11].

My estimate for hand-made zones, share of shape bytes that could become rules (all guesses):

| Kind | Share | How |
|---|---|---|
| Grass, stones, small plants | 90%+ | seed and a density picture |
| Trees, props, fences | 80-95% | copies, parts in a tree |
| Open ground | 50-80% | grid of heights + differences |
| Repeated buildings | 40-60% | copies of wall parts |
| Landmarks, one-off art | 0-10% | store it |
| Far steps of everything | 0% | baked, must be stored |

The last row matters: rules do not help the far view, which we always load. Where zones are written in code, keep the
author's lists of copies through the cook. Finding them again later is much harder.

## 5. Each engine, short
np = not public, or not found. Speed limits, turns and teleports are np unless noted.

| Engine | Unit | Always loaded | Limit in memory |
|---|---|---|---|
| Voxy | 32³, 5 levels | top ring | 0.5-4 GB pool |
| Distant Horizons | 64 x 64 columns | coarse levels first | 2-4 GB (2025) |
| Flight Sim 2024 | tile tree | np | np |
| Google Earth | octree node | root record | np |
| 3D Tiles (Cesium) | any tile | root | 512 MiB cache |
| No Man's Sky | 36³ points | coarse first | np |
| Valheim [21] | 64 m zone, from a seed | 5 x 5 zones | np |
| Zorah sample | cluster group | coarsest groups | about 2 GB of shapes |

- **Distant Horizons** (LGPL) [22]: 8 bytes for each vertical run of blocks: 32 bits for the kind, 12 + 12 for heights,
  8 for light. Version 2.3 rebuilt its object pools; memory churn while making new land fell from 6 GB/s to 0.5 to 1.
  Better packing later made new files about 40% smaller [23]. Lesson: churn hurt as much as size.
- **Flight Simulator 2024** [24]: 2.5 PB of world photos; the target install was 50 GB, down from about 500; launch
  was about 30. Test flights peaked at 180 Mbit/s [25]. Its first day failed: tests covered 200,000 players, and the
  servers were overwhelmed [26]. Lesson: a thin client falls with its server. Plain files on a CDN, a tiny world that
  works from cache, and never block the start on optional data.
- **Google Earth in the browser** [27]: unpacks on background threads. In 2019 it could fail to start on low memory.
- **Teardown** [28]: one byte a voxel, up to 255 materials a volume. The world shadow map holds 1 bit a voxel, in
  1752 x 100 x 1500 bytes = 262 MB. Dense volumes also pay for empty space; the next engine uses 8³ chunks [29].
- **Dreams** (2015) [30]: a model is up to about 900³ cells, about 2 million surface points, sorted along a curve.
  28.2 M points drew in 4.38 ms. Lesson: one-pixel points are very fast, but only where they leave no gaps.
- **Elite Dangerous** (2021) [31]: land types of several scales, picked and blended from a planet's properties.
  Players complained of repeated land. Lesson: rules save data, but people notice repeats from the air.
- **Kerbal Space Program 2** (2023) [32]: land cost the card most in a test scene. The planned cure, not proven to have shipped, hands
  out triangles from a fixed pool on the card [33].
- **Outerra**: about 200 MB client, the rest fetched on demand [34]. **SpaceEngine, Spore, Enshrouded, Hytale, Lay of
  the Land, Conspiracy**: a short search found no public numbers.
- **Splats out of memory** (2025-26) [35]: the full scene stays off the card, and a tree picks what the card gets. Still
  roughly 1 GB of main memory per million splats. Not ready for us.
- **Fast travel:** I found no engine here that shows new *hand-made* art at 500 m/s without blur, waiting or slowing down.

## 6. Sources
"Summary only" means I read a search summary, not the page.
- [1] Voxy, <https://github.com/MCRcortex/voxy>, December 2026, all rights reserved · [2] <https://github.com/retroplasma/earth-reverse-engineering>, no licence stated · [3] <https://github.com/CesiumGS/3d-tiles/tree/main/specification/ImplicitTiling>
- [4] Karis and others, 2021, <https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf> · [5] Chen and others, 2023, table 3, <https://zhenchen-jay.github.io/uploads/RobustLowPoly.pdf> · [6] Décoret and others, 2003, <https://articles.tomasparks.name/publications/Decoret2003.pdf>
- [7] Crowd study, 2025, tables 5 and 6, <https://arxiv.org/pdf/2510.20558> · [8] RiLoD, 2025, <https://cuteloong.github.io/assets/files/rilod25.pdf> · [9] Zhou and others, 2024, table 3, <https://arxiv.org/pdf/2409.03761>
- [10] N-BVH, 2024, table 1, <https://arxiv.org/pdf/2405.16237> · [11] <https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-foliage> · [12] <https://developer.playcanvas.com/user-manual/gaussian-splatting/building/performance/>; 10.5 B a splat = 42 MB / 4 M: <https://blog.playcanvas.com/playcanvas-open-sources-sog-format-for-gaussian-splatting/>
- [13] DGF, 2024, tables 1 and 3, <https://gpuopen.com/download/DGF.pdf> · [14] May 2026, <https://gpuopen.com/learn/introducing-amd-dgf-supercompression> · [15] Kuth and others, 2024, <https://arxiv.org/pdf/2404.06359>; it also quotes the laced-wires figure, 37.5 bits
- [16] meshoptimizer (MIT), <https://github.com/zeux/meshoptimizer> · [17] September 2026, <https://zeux.io/2026/09/30/billions-of-triangles-redux/> · [18] <https://en.wikipedia.org/wiki/.kkrieger>
- [19] <https://www.ctrl-alt-test.fr/2018/a-dive-into-the-making-of-immersion/> · [20] 2015, <https://www.cs.purdue.edu/homes/bbenes/papers/Zhuo15ISVC.pdf> · [21] <https://valheim.fandom.com/wiki/Zones>, summary only
- [22] <https://gitlab.com/distant-horizons-team/distant-horizons-core>; <https://modrinth.com/mod/distanthorizons/version/2.3.0-b-1.21.1> · [23] <https://modrinth.com/mod/distanthorizons/version/2.4.0-b-1.20.4>, summary only · [24] <https://pcgamer.com/hardware/we-have-2500000-gb-of-aerial-data-so-we-stream-thatwhy-the-cloud-is-the-future-of-microsoft-flight-simulator-and-likely-many-more-games-to-come>
- [25] <https://www.tomshardware.com/video-games/pc-gaming/microsoft-flight-simulator-2024-sucks-up-to-180-mb-s-of-internet-bandwidth-while-in-flight-equivalent-to-81gb-of-data-per-hour>, summary only · [26] <https://www.pcgamer.com/games/sim/microsoft-flight-simulator-2024-offers-hotfix-advice-to-improve-game-stability> · [27] <https://web.dev/case-studies/earth-webassembly>
- [28] <https://acko.net/blog/teardown-frame-teardown/>; <https://blog.voxagon.se/2020/12/03/spraycan.html> · [29] <https://blog.voxagon.se/2024/12/29/year-summary.html>, summary only · [30] <https://advances.realtimerendering.com/s2015/AlexEvans_SIGGRAPH-2015-sml.pdf>
- [31] <https://www.pcgamer.com/heres-how-frontier-rebuilt-a-galaxys-worth-of-planets-for-elite-dangerous-odyssey>; complaints: <https://forums.frontier.co.uk/goto/post?id=9403272>, both summary only · [32] <https://kerbalspaceprogram.com/news/developer-insights-18-graphics-of-ksp2-early-access>, summary only · [33] <https://advances.realtimerendering.com/s2024/content/Intel/large_scale_cbt_slides_siggraph_advances_2024.pdf>
- [34] <https://gameranx.com/updates/id/5466/article/the-outerra-engine-turns-our-planet-into-a-virtual-playground/>, summary only · [35] <https://arxiv.org/pdf/2507.01110v4>
- From our own reports: 4 KB records and the first proposal, `../big-streaming-astra.md`; No Man's Sky, `../streaming-mmos.md`; the Cesium cache, `../streaming-worlds.md`
