# Shooters: Source, id Tech, Call of Duty, Frostbite, Halo, Titanfall
Researched 22 December 2026. Public talks, papers and published code only. **[sum]** = my arithmetic.
**[guess]** = my judgement. **[extract]** = I saw only a search engine's extract of the page. Numbers like
[3] are sources.

## 1. Ten lines for the lead
1. **"Load only what the card sees" is the RAGE design, and RAGE popped when you turned.** Refilling its
   whole pool takes 1.1 to 2.1 s [sum]. Part 3 needs a second rule: keep a middle version of *every*
   direction loaded.
2. **A table made ahead of time has shipped as a streaming driver.** Titanfall 2 renders all six directions
   from points in each map column, and loads by the answer. Turning asks for nothing new. Textures only [1].
3. **That table streams too, so it costs almost no memory.** 2 KB per column, 32 KB pages, 4 pages kept: 128
   KB. On disk: 37 and 130 MB for two levels.
4. **For us: yes as a hint, no as a gate.** 512 blocks a zone x 950 groups x 4 bits is 237 KB raw a zone
   [sum]. If the table is wrong you must get blur, never a hole. It helps streets, caves and canyons. High
   up it is useless.
5. **Full visibility data is too heavy.** The Witcher 3's took 250 to 300 MB of disk per region and 40 to 80
   MB of memory [4]. That is about 1.5 MB for each zone of our size [sum]. Do not build exact tables.
6. **Forests defeat tables.** Activision says cover from many small things prevents "an effective
   precomputed solution" [6]. The card must decide there.
7. **Judge a load by pixels gained per byte, and drop only for something better.** Respawn sorts loads and
   drops by that, best 16 of each a frame, in 0.8 ms of CPU [1]. Copy this rule for triangle groups.
8. **When the pool is too small, blur everything by one step.** One step saved Battlefield 3 about 70%; it
   shipped terrain in 32 MB, not 70+ [7]. id does the same live, between a high and a low mark [2].
9. **Arrivals need a bundle.** Without a ready-made set at spawn points, Battlefield 3 could take *minutes*
   to settle [7]. Ship one small "first view" file per zone. How Warzone's drop loads is **not public**.
10. **Keep tables small by splitting them: global, plus the zone you are in.** Halo 2 ran on 64 MB with 6 to
    8 MB global and 2 to 5 MB per zone [8]. Call of Duty cut 681 shader techniques to 174 [9]. No engine
    here shows different shaders for each zone, so that part of our plan has no example to lean on.

## 2. Take or avoid
| Idea | Who | Gives us | Costs | When |
|---|---|---|---|---|
| Middle version, all directions | Respawn | Safe turns | Pool space | Now |
| Pixels gained per byte | Respawn | One fair order | Small sort | Now |
| Drop only for a better load | Respawn | No thrashing | Nothing | Now |
| One global blur step | id, DICE | Fixed memory | Softer view | Now |
| Packed copy in memory | id | Fast turn back | Some MB | Now |
| First-view file per zone | DICE | Fast arrival | Small file | Now |
| Global + current zone tables | Bungie | Bounded tables | Discipline | Now |
| "Never seen from outside" flag | [guess] | Skips rooms | Cook step | Now |
| Block-to-group hint table | Respawn | Loads early | 237 KB a zone | Later |
| Exact visibility tables | Umbra users | Fewer draws | 1.5 MB a zone | Avoid |
| One table of all meshes | CoD | Simple look-up | Grows with world | Avoid |
| Visible set alone decides | id Tech 5 | Tiny pool | Pop on turning | Avoid |

## 3. What this says about the leading idea
**Part 1, a tiny version always loaded: confirmed, with a warning.** id locks the coarsest texture page, so
something is there when the view suddenly changes [2]. Respawn keeps every texture size under 64 KB for
good: about 400 MB on a typical level [1]. Next to that, 16 KB per zone is very small. It prevents holes but
will look poor close up. A step is missing between it and full detail.

**Part 2, by distance and path: confirmed.** Battlefield 3 orders by distance and size, adjusted for speed,
and lists jets as a goal [7]. Nobody here shows 500 m/s over data that must come from the internet.

**Part 3, only what the card sees: breaks as written.**
- The card reports a need after it exists. Good for the last step of sharpness, bad for first sight of a
  street behind you.
- id's own paper says a late page gives an unpleasant pop "despite all efforts", and sets out a blend to
  hide it [2].
- Respawn listed card feedback as a common method, chose a table, and named feedback as a possible
  *addition* later [1].

Suggested order of loading instead [guess]:
1. Every group near you at a middle level, in all directions, seen or not.
2. Groups the hint table says you could see from this block or the next one.
3. The finest level, only for groups the card sees now.
4. A packed copy in memory of what was just dropped, for turning back.

Hidden groups lose priority but never their middle version. Battlefield 3 also ranks by view and cover [7].

**Part 4, tables stream too: confirmed by Halo 2 and Titanfall 2.** Call of Duty is the counter-example: its
page table is "sized to contain all meshes in the game" [6]. That works for a fixed game, not for a million
zones.

**What is missing:**
- A rule for solid shapes. Battlefield 3's faults from a wrong streaming setup: vehicles spawning in the air
  or in the ground, and invisible walls [7]. Solids must follow distance only, never visibility.
- A shader plan. See Call of Duty in section 5.

## 4. Would a coarse "from here, you can see these" table work for us?
**Size [sum].** Nine current zones hold 8,546 geometry segments, or 950 a zone.

| Table for one zone | Rows | 1 bit each | 4 bits each |
|---|---:|---:|---:|
| Blocks 70 m wide, 8 heights | 512 | 59 KB | 237 KB |
| Blocks 140 m wide, 6 heights | 96 | 11 KB | 45 KB |
| Seen from outside, 26 directions | 26 | 3 KB | 12 KB |

Before packing: Quake's zero-skipping made most tables 2 to 6 times smaller [3]. Four bits can hold "how many
pixels", which matters more than yes or no.

**Time to make [guess].** 512 blocks x 8 points x 6 directions is 24,576 small pictures a zone. At 1 ms each
that is 25 s a zone, or 45 hours for 6,561 zones on one card. Respawn needed 10 to 109 minutes a level on
four cards [1].

**Where it works**
- Walking in towns, rooms, caves and deep valleys.
- Stepping out from a wall. A row covers the whole block, not one eye point, so the far side of the corner
  is already in it. Feedback cannot do that.
- Skipping interiors. A flag "never seen from outside this zone" costs one bit a group, and may be the best
  value of all [guess]. A doorway that opens later must clear the flag.

**Where it fails**
- In the open sky nearly everything can be seen. Drop the table above the skyline and use only distance and
  error in pixels.
- Two zones by different authors. A table from zone A to zone B goes stale when either changes. So store
  each zone's table alone: rows from inside, plus the 26 outside directions. Never store pairs of zones.
- Gaps missed by the sample points. Respawn needed about 20 hand-placed hints in total [1]. An automatic
  build needs a safe default: a group that no sample saw gets "low", not "never".

**Verdict.** Build the all-directions middle level first, because it fixes turning with no table. Add the
outside flag when interiors arrive. Test the 70 m table on one dense town, and keep it only if it removes
late groups that the simple distance rule leaves.

## 5. Answers per engine
### Quake (1996): the first tables
- **Method.** Each small space ("leaf") has a row of bits: which other leaves can be seen from anywhere
  inside it [5].
- **Size.** Raw it was several megabytes. After zero-skipping, fewer leaves and sealed levels: about 20 KB
  for a good-sized level [5b]. id's later test shows 281 to 1,436 leaves and 6 to 50 KB per level [3].
- **Outdoors.** Levels are sealed so the outside can be removed [5b]. The published code allows 8,192 leaves
  and 1 MB of visibility data (GPL) [10].
- **Streaming.** None found. The same table chose which things the server sent to each player [5].

### Source and Source 2
- **Source 1.** The published SDK allows 65,536 visibility clusters but only 16 MB of data (Source 1 SDK
  licence, for free mods of Valve games) [11]. Raw bits for all clusters would be 512 MB [sum].
- **Hint brushes and areaportals** (from general knowledge; Valve's wiki refused my reader). Hints cut spaces in
  better places, areaportals are doors that close off a part. Both are hand work we cannot ask of authors.
- **Source 2** (Half-Life: Alyx, CS2). A grid of small boxes. A hint object picks a grid from 64 to 256
  units, and boxes merge towards a target cluster count. The outside of the map is removed. [extract] [12]

### Titanfall 2 and Apex Legends
All from Respawn's 2017 slides [1]. Textures only.

| Item | Value |
|---|---|
| Column of the map | "16ft2" (unclear: 1.2 or 4.9 m wide) |
| Sample points | At most 8 per column, eye height |
| Row | Up to 512 records of 4 bytes |
| Page of the table | 4 x 4 columns, about 32 KB, 4 kept |
| Table on disk | 37 MB solo level, 130 MB multiplayer map |
| Streaming pool | About 600 MB works well, 1,000 MB hard to fault |
| Console pool | 928 MB, plus about 400 MB pinned |
| Loads | 8 textures queued, 2 reads at once, 64 KB pieces |
| Drops | At most 16 MB a frame, held 3 frames |

- **Out-of-date tables** "worked a lot of the time", though they also caused many bug reports.
- **What broke.** Painted signs: big files, few pixels, so they stayed blurred. Let authors mark text and faces.
- **Not done.** Geometry. A missing texture blurs; missing triangles are a hole.
- **Apex Legends.** Same engine family. How its bigger maps load, or the drop: not found.

### id Tech 5 and 6: MegaTexture
From id's 2012 paper [2] and 2009 slides [13].

| Item | Value |
|---|---|
| Page on disk | Mostly 1 to 6 KB |
| Page on the card | 40 KB |
| Pool | 1,024 pages, 40 MB |
| Feedback picture | 80 x 60 pixels, about 0.5 ms of CPU |
| Pages unpacked | 8 to 16 a frame |
| One level's texture | 170 to 777 MB packed (3 levels, 2 formats) |

- **Why turning failed.** A turn needs new pages: 1,024 at 8 to 16 a frame is 64 to 128 frames, even from memory
  [sum]. A disc seek adds over 100 ms. John Carmack himself named walking backwards and spinning, on an Xbox
  360 with no hard drive, as the way to break it (2011) [extract] [14].
- **id's remedies in the paper.** Keep packed pages in memory for turning back. Stretch a copy of the coarse page
  the moment a fine one is wanted, then blend in the real one.
- **Tables here too.** The paper tests levels from every reachable place ahead of time, to delete unseen pages.
  Our free camera reaches almost everywhere, so we gain less.

### id Tech 7 and 8
- **DOOM Eternal** (2020) dropped MegaTexture for ordinary streamed textures [extract] [15]. Meshes come
  from one shared pool, "consistent with geometry streaming" [16]. Sizes of the pool and pages: not found.
- **Triangles.** The budget is 3 million after the CPU's own check. The card removes about 70%, leaving
  about 1 million. Up to 256 meshes are joined in one draw. The saving was up to 5 ms in dense scenes [16].
- **Hidden-surface test.** It uses a small depth picture that Umbra makes on the CPU, not last frame's [16]. So a
  fast turn has no stale picture to trust. Check our own pass for exactly that.
- **Shaders.** Few large ones for everything. Joining meshes depends on it [16].
- **DOOM: The Dark Ages** (2025): writes triangle numbers first, shades later [extract] [17]. Texture pool
  about 1.5 to 4 GB, 2 GB by default [extract] [18].

### Call of Duty and Warzone
- **Unit.** Clusters of 64 triangles, in a virtual buffer: a page table on the card points into a fixed
  physical buffer [6]. Page and pool size: not found.
- **Pressure.** Closed levels had a limit near 750,000 triangles; open ones pass 8 million. Merged and baked
  stand-ins were not enough without finer culling [6].
- **What decides loading.** The 2019 engine has a "hybrid tile based streaming system" [19]. That it is a
  grid around the player, led by the direction of movement, comes from an [extract]. No sizes.
- **The Warzone drop.** I found no public account of how 150 players landing fast is handled.
- **Shaders.** One older title peaked near 400,000 unique pixel shaders for a map. They moved choices into
  switches inside fewer shaders [9].
- **From the internet.** Some textures download during play from a nearby server [extract] [20].

### Battlefield and Frostbite
From DICE's 2012 slides [7]; memory figures are for PlayStation 3.

- **Unit.** Terrain tiles: heights 133 x 133 x 2 bytes (35 KB), colour 35 KB.
- **Pools.** Fixed grids, for example 2,048 x 2,048 for heights. 32 MB in all. The pool stays full: release
  the lowest, fetch the highest.
- **Order.** 1.0 means one dot per pixel; above it, load. Distance, size, cover, view and speed change it.
- **Fast games.** Ready bundles pushed along the route; most levels mix these with free loading.
- **Triangles.** A 2016 talk found 256 a cluster best on that console generation [21].

### Halo
Halo 2 (Xbox, 64 MB, 2004) [8]. Not found: Halo Infinite, Destiny's tables, Source 2 and Dota 2 memory.

| Always or cached | Size |
|---|---|
| Global data | 6 to 8 MB |
| Data for the zone you are in | 2 to 5 MB, read in well under 1 s |
| Geometry cache | 6.5 MB for 20 to 45 MB of data, 4 KB pages |
| Texture cache | 17 to 21 MB for 80 to 140 MB, 4 KB pages |

- Loaded data needs almost no fixing up. Lists have a fixed length. References carry a stamp, so an old one
  is caught. The game may never depend on what is cached. Apply all four to our zone tables.
- **Tables and streaming.** Bungie and Umbra wrote in 2011 that console games commonly page data in, often
  guided by the visible set [22]. No numbers.

### Umbra, the shared middleware
- It cuts the scene into tiles, fills them with small boxes, and joins the empty ones into spaces [22]. The
  data for one tile is called a "tome".
- **The Witcher 3**, as the press reported its Umbra talk [4]: 43 tomes and 61 MB loaded in one Novigrad
  scene, plus 15 MB joined at run time. 1.8 ms per question. Under 500 of 62,000 mesh parts drawn.

## 6. Sources
1. [Barb, Respawn, GDC 2017](https://media.gdcvault.com/gdc2017/Presentations/Barb_Chad_EfficientTextureStreaming.pdf)
2. [van Waveren, Software Virtual Textures, 2012](https://www.quaddicted.com/webarchive/mrelusive.com_20170131/publications/papers/Software-Virtual-Textures.pdf)
3. [van Waveren, visible set packing, 2007](https://www.quaddicted.com/webarchive/mrelusive.com_20170131/publications/papers/Run-Length-Compression-of-Large-Sparse-Potential-Visible-Sets.pdf). Its 99% tables are for obstacle avoidance, not sight.
4. [DualShockers on the Umbra talk](https://www.dualshockers.com/the-witcher-3-impressive-new-wip-videos-and-screenshots-show-the-world-and-advanced-occlusion-tech/). Skellige given as 8 x 8 km, 300 MB.
5. Abrash, Black Book: [chapter 70](https://github.com/jagregory/abrash-black-book/blob/master/src/chapter-70.md); 5b: [chapter 64](https://github.com/jagregory/abrash-black-book/blob/master/src/chapter-64.md)
6. [Drobot, Activision, REAC 2021](https://enginearchitecture.org/downloads/reac2021_geometry_pipeline_rendering_architecture.pptx)
7. [Widmark, DICE, GDC 2012](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/gdc12-terrain-in-battlefield3.pdf)
8. [Butcher, Bungie, The Tech of Halo 2](https://www.jmeiners.com/shamans/papers/engine/the_tech_of_halo_2.pdf)
9. [Activision, engine architecture, REAC 2021](https://enginearchitecture.org/downloads/reac2021_rendering_engine_architecture_at_activision.pdf)
10. [id Software, Quake, bspfile.h, GPL](https://github.com/id-Software/Quake/blob/master/WinQuake/bspfile.h)
11. [Valve, Source SDK 2013, bspfile.h](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/public/bspfile.h)
12. [Valve wiki, Source 2 visibility](https://developer.valvesoftware.com/wiki/Source_2_Docs/Level_Design/Visibility) [extract]
13. [van Waveren, id Tech 5 Challenges, 2009](https://www.quaddicted.com/webarchive/mrelusive.com_20170131/publications/presentations/2009_siggraph/05-JP_id_Tech_5_Challenges.pdf)
14. [Kotaku on Carmack's 2011 keynote](https://kotaku.com/john-carmack-explains-how-to-make-rage-look-terrible-5827918) [extract]
15. [DSOGaming on DOOM Eternal](https://www.dsogaming.com/?p=136950) [extract]
16. [Rendering the Hellscape of DOOM Eternal, 2020](https://advances.realtimerendering.com/s2020/RenderingDoomEternal.pdf)
17. [GDC session on The Dark Ages](https://schedule.gdconf.com/session/rip-tear-breaking-down-the-renderingofdoom-the-dark-ages/915274) [extract]
18. [GameStar on its texture pool](https://www.gamestar.de/artikel/doom-dark-ages-texture-pool,3432798.html) [extract]
19. [CharlieIntel on the 2019 engine](https://www.charlieintel.com/modern-warfare/call-of-duty-modern-warfare-uses-a-new-engine-54447/)
20. [GDC 2023 session on textures from servers](https://gdconf.com/news/learn-ins-and-outs-call-duty-modern-warfare-2-streaming-tech-gdc-2023-session) [extract]
21. [Wihlidal, Frostbite, GDC 2016](https://media.gdcvault.com/gdc2016/Presentations/Wihlidal_Graham_OptimizingTheGraphics.pdf)
22. [Polygon Soup Worlds, 2011](https://www.slideshare.net/slideshow/chen-silvennoinen-tatarchuk-polygon-soup-worlds-siggraph-2011-advances-in-realtime-rendering-course/9603607)
