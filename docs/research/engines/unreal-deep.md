# Unreal Engine 5 in depth: how it streams, and what that says about our design
> Written by Claude, 2026-12-22. Web research only, no tests. `[n]` is the source list. **[n*]**
> means I saw only a search extract of that page. "Our sum" is my arithmetic. "Guess" is a guess.
> This goes deeper than `../unreal.md` and corrects it in two places (section 5).

## 1. Ten lines for the lead
Nothing here breaks the leading idea outright. Line 1 is the closest.
1. **Asking by visibility is always late, and Unreal has no cure for it.** On a first look or
   camera cut you see coarse shapes for one or more frames [2][5][6]. So part 3 needs a second,
   distance-based request for what is near but hidden.
2. **Part 1 is what Unreal does.** Every loaded mesh keeps a 32 KB root [2], and merged far meshes
   sit under that. Our ~16 KB per zone is half of what Unreal spends on *one mesh*.
3. **Roots must have a fixed count.** Unreal's grow with the number of unique meshes, share one 2 GB
   buffer with the pool, and stop the program when full [2][3]. Ours for all 6,561 zones is 103 MB,
   for a million 15 GB (our sum). Keep only a window of zones and coarser squares.
4. **The tables that say what exists must be there before the request.** Nanite keeps its whole tree
   of groups in memory; streaming it would multiply the delay by its depth [1]. In part 4, fetch a
   zone's table by distance, never by visibility.
5. **At 500 m/s Unreal's defaults give 0.5 s of warning** (256 m range [9], our sum). The fastest
   UE5 game I found, about 1,000 km/h (278 m/s), wrote its own loading distance that grows with
   speed [12][13]. We need that in part 2.
6. **Filling an empty pool takes many frames even with a perfect disk.** At most 128 pages of 128 KB
   go in per frame [8*], so 512 MB takes 32 frames: 0.27 s at 120 FPS (our sum). After a teleport,
   plan the picture for that time.
7. **The pool is not what breaks memory; the copies beside it are.** One level had 50 MB of visible
   Nanite data and 8,456 MB of mesh memory. Epic's answer: every mesh keeps an ordinary copy loaded
   [7]. That is our 5 GB page again.
8. **Shaders per zone are the least proven part.** Fortnite prepares about 30,000 pipelines for a
   match and uses 10,000 [16*]. Keeping them can cost hundreds of MB or more, and each compiling
   thread up to 2 GB [15]. Cap live shaders per zone.
9. **Anything made from a coarse shape stays wrong.** Unreal's shadow pages are not redrawn when
   finer geometry arrives [6]. Every cached shadow or far picture needs a mark saying which detail
   level made it.
10. **Epic's browser build does not solve our problem.** It drops Nanite and virtual shadows,
    crashes above 2 GB [20], and a near-empty scene fetches 50 MB [21]. I found no big streamed
    world in it, so nothing to copy.

## 2. Take or avoid

| Idea | Who | Gives us | Costs | When |
|---|---|---|---|---|
| Root always loaded | Nanite | Never a hole | Fixed slots | now |
| Whole group table first | Nanite | One trip, not many | RAM per zone | now |
| Distance layer below | WP + HLOD | Roots are there first | Extra reads | now |
| Range grows with speed | Gal. Racer | Warning at 500 m/s | Net traffic | now |
| Coarser when pool full | Nanite | Fixed memory | Softer view | now |
| Drop fast, return slowly | Nanite RT | No flicker | Slower sharpening | now |
| Hide until shader ready | PSO cache | No stall | Thing appears late | now |
| Plain material meanwhile | PSO cache | No hole, no stall | Looks wrong | now |
| Memory check on publish | UEFN | Fair zones | Author limits | now |
| Parts list for trees | Foliage | 3.5 GB to 29 MB | New format | later |
| Full copy per mesh | Nanite | (avoid) | 8 GB seen | never |
| Resizing a pool live | Nanite | (avoid) | Double memory | never |

## 3. What it says about the leading idea
**Part 1, tiny versions always loaded: confirmed, but expect to need more bytes near you.**
- Unreal needs two such layers: a root per mesh [2] and merged stand-ins for groups of meshes. Its
  authors say instance lists alone get too big (10 million take 457 MB) and that far land must
  become merged stand-ins, pushed as far away as possible [1].
- One team raised the root towards 1 MB per mesh to stop pop-in. Then only about 1,536 fit [2].
- *Suggestion:* two sizes. About 16 KB for zones in the window, and 128 to 512 KB for the zone you
  are in and its eight neighbours. At 256 KB the nine cost 2.3 MB (our sum). It helps turning and walls.

**Part 2, internet to disk ahead of you: confirmed in shape, unproven in speed.**
- World Partition does the same with distance, a little view angle and priority. It allows four
  cells loading at once [9]. At 500 m/s a 256 m circle meets about 16 new 128 m cells a second, so
  each must finish in 0.26 s (our sums).
- Unreal normally reads from a local disk. I found no UE5 game that streams its world geometry from
  the internet at speed. This part is ours to prove.

**Part 3, disk to card by visibility: confirmed near you, broken as the only rule.**
- Nanite works this way, but only for meshes that the distance layer has already loaded. It never
  finds new objects by visibility.
- Epic publishes no figure for the delay. A separate rebuild of the idea measured 3 frames for
  reading back alone [18]. Our guess for the whole trip in a browser, with a disk read and an
  upload: 5 to 8 frames, 40 to 70 ms at 120.
- *Suggestion:* let the hidden-surface pass set the **order**, not the **permission**. First what is
  visible, then what is near in any direction, then what is far and hidden. Never evict the near
  ring for being unseen.

**Part 4, tables, shaders, skies and solids stream too: right, and it is the hard part.** Several of
the biggest published wins came from here, not from geometry:
- Instance rows cut from 385 to 48 bytes saved about 500 MB in City Sample [11].
- Compressed instance positions went from 184 to 70 MB [10].
- Solid shapes were a main hitch. One bad case removed 47,574 bodies at once, and that team saw
  stalls of several seconds [14]. Load and unload in pieces.

**Missing from the idea**
- A rule for *draws with nothing in them* (section 4.5).
- A signal that says "the view has settled". Unreal has none for Nanite [5] or virtual textures
  [17], and teams ask for it for loading screens and tests.
- A rule for work derived from coarse data (line 9).
- A startup spike limit. One game saw 272 MB of short-lived upload buffers in the first second, 128
  MB of them for Nanite pages (possibly counted twice) [4]. Use fixed upload rings.

## 4. The answers
### 4.1 Nanite
| Question | Answer |
|---|---|
| Always in memory | 32 KB root per unique mesh; the tree of groups; a |
| | 40.5 KB far picture per mesh (2021) [1][2] |
| Unit | 128 KB page, about 14,000 triangles (our sum) |
| What decides | Error in pixels; main view first, shadows after [1] |
| Pool | 512 MB default; top limit 2,048, AMD 4,095 MB [2][4b] |
| Thrown out first | Lowest priority; held pages are re-asked [1] |
| Pool too small | Coarser everywhere; if still too small it loads and |
| | drops pages for ever, even standing still [4b][19] |
| Data late | The coarser parent is drawn, so no hole [1] |

- **Order of work** [1]: the card walks the tree and writes page ranges with a priority. The
  processor reads that later, adds missing parents, reads the disk and evicts. Pages go in and
  pointers are fixed. Parents always go first.
- **No blend, on purpose.** Swaps are instant. Errors stay under a pixel and the frame-to-frame
  smoothing hides them [1]. That fails exactly when data is late, and it needs such smoothing, so we
  should fade.
- **Real pool sizes.** Projects on Epic's forum mention 256, 512 and 1,024 MB [3][4c]. One game
  shipped a small fixed pool, then saw pops as assets grew [4b]. Named games' values: not public.
- **Resizing** throws every page away, falls back to roots, and for a moment holds both pools. A
  console game ran out of memory this way [4b].

**Compression** (one demo, 882 million Nanite triangles [1]): raw 25.9 GB, in memory 7.67 GB or about
9.3 bytes each (our sum), on disk 4.61 GB or 5.6 bytes each. A disk form made *for the zipper* beats
zipping the memory form (6.77 GB) by a third: corners padded to whole bytes, sorted by kind, and
about 30% point at a copy in the same or a parent page. The card unpacks it, at about 50 GB/s on a
PS5 [1]. In a later sample a million source triangles take about 13.8 MB [19]. That is 2.2 s at 50
Mbit/s (our sum), so for us the network limits detail before the disk does.

**Trees.** Epic's biggest demo tree has 41 million triangles. Built from 12 parts used 2,160 times,
it fell from 3.5 GB to 29 MB on disk, and from 36 to 2.7 MB of streamed memory in one view [22].

**Fast turn.** No special handling is published. What is behind you is not asked for, but should
stay until the pool needs the room. A large pool is the help. **Camera cut.** Epic offers recorded
page lists that play back just before a scripted cut [5]. For other jumps the advice is warm-up
frames [2].
### 4.2 World Partition and HLOD
| Question | Answer |
|---|---|
| Always in memory | Objects marked so; the top far layer if chosen |
| Unit | Cell, 128 m by default; double per level [9] |
| What decides | Distance; then priority and view angle [9] |
| Memory limit | None found. Range and content decide it |
| Data late | Far mesh stays; or the game blocks [9] |

- **No fixed pool is the big difference from us.** A dense cell just costs more. Epic's answer for
  players' own Fortnite islands is a check: cooked data is measured at sample points and publishing
  is refused above 300 MiB [23].
- **A streaming source** can carry its own shapes and priority [9]. Epic's guide names high speed as
  a use, and lets an unimportant grid be skipped when speed matters [24*]. A longer range at speed
  is not a built-in switch I could find.
- **Far layers save looks, not memory.** Epic ranks streaming with far meshes as *more* memory than
  streaming without, in which case far things vanish [25].
- **Fast Geometry Streaming** is still experimental in 5.8. It makes static things into plain data
  and builds them on worker threads. Its limits default to 0, meaning no limit, so each project must
  set them. City Sample uses 1 ms and four workers [10].
### 4.3 Games and demos
| World | What is public |
|---|---|
| City Sample | 16 km2, 128 m cells. Far layer 1 from 128 to 768 m. Beyond |
| | that, one merged Nanite mesh, always loaded [26] |
| | 2,333 meshes, 5,707 materials, 8.55 M instances [26] |
| | 1.5 M instances loaded at once; over 25 GB in use [11] |
| Fortnite Ch. 6 | 2 x 2 km, about 100,000 objects, one 128 m grid, |
| | 256 m range, changed for weak devices. Two far layers |
| | for buildings; the first can be destroyed [24*] |
| Witcher 4 demo | Fast Geometry and Nanite Foliage, 60 FPS on PS5. |
| | Cell size, range, memory: not found in text |
| Galactic Racer | About 1,000 km/h. Range grows with speed. |
| | Distances: not public [12][13] |
| ARC Raiders | No Nanite, no virtual shadows. Few shader stalls; |
| | small loading hitches remain [27*] |

City Sample's far view is the best model for ours: **the horizon is itself a streamed mesh**, so it
can keep a small root and sharpen where you look. Its disk size is not public. How the swap is
hidden: ready first, then switch (`../unreal.md`). No source I read describes a fade.
### 4.4 Virtual textures and shadow pages
- **Virtual textures** cut pictures into tiles of 128 texels [30] with a border of 4, which weakens
  slanted views [29]. The processor learns of a tile only after a frame needed it, so pops are
  expected [29]. A user saw sharpening in steps, from level 6 to 3 to 0 [17b]. Uploads are capped at
  8 tiles a frame in games; City Sample raised that to 500 [11]. If a pool is over-full, one setting
  blurs *all* pools together [30]. Pool sizes in games: not public.
- **Lesson:** the upload cap also decides how long blur lasts. Let ours rise after a teleport.
- **Shadow pages** are 128 x 128, or 64 KB at four bytes a texel. The earlier report's 512 to 4,096
  pages are 32 to 256 MB. Over the limit, "corruption can occur" [31]. Turning the sun drops all its
  pages [31]. With a sky per zone, a sun that changes at each border would do that at every
  crossing. Move it slowly.
### 4.5 Shaders with hundreds of materials
- **Late shader:** by default the object is not drawn. The other choice is a plain material [15]. In
  Fast Geometry the first can hold a whole cell back, so Epic points to the second. Many finishing
  together cost 20 to 30 ms [10].
- **Misses** cost 5 to 10 ms in Epic's example, one 117 ms [15]. An empty driver cache makes a
  Fortnite match load 20 to 30 s longer [16*]. The press reports that 5.8 cut Fortnite's shader
  count by 68%, partly by sharing [32].
- **Empty draws are a second cost.** The card decides what is visible, but the processor must still
  issue one draw group per material. One City Sample view had 4,015 groups, 3,675 of them empty.
  Each empty one costs about 90 ns on Xbox and 200 ns on a PC [33], so about 0.33 and 0.74 ms (our
  sums).
- **Epic's fix cannot be copied.** It edits the card's command list, which WebGPU does not allow.
  Use last frame's result to skip empty groups, and draw a newly seen one a frame late with the
  zone's plain material.
- **Suggestion:** every zone ships one *plain* look that uses a shared engine shader with its own
  numbers and small texture. The tiny version uses it, late shaders fall back to it, and it needs no
  compiling on arrival.
### 4.6 Epic's browser build (5.9, experimental)
| Item | Value |
|---|---|
| Renderer | Mobile; simple on phones, fuller on desktops [34] |
| Near-empty scene | 50.1 MB before ready; 2.1 s from localhost [21] |
| A small game | 84 MB, about 90 s at 8 Mbit/s; 2 s next time [35] |
| Memory limit | Crash above 2 GB [20] |
| Phone | iPhone runs on one thread [34] |

- Files must be served with byte ranges, and are cached by hash in the page [34]. Whether the
  official build plays before all is downloaded: I could not confirm.
### 4.7 Famous failures and fixes
- 132 ms to add a cell became 23 ms with plain data (`../unreal.md`). Time limits were still broken,
  because time is checked only between items; make items small [14].
- "Cannot allocate more root pages" stopped a city project. Fix: fewer unique meshes [3].
- Near things turn coarse and back. Epic's advice is better meshes; the thread is not closed [4c].
- Wrong shadows after a cut have only an experimental setting [6]. Shader stalls: see 4.5.

## 5. Corrections to `../unreal.md`
- Root pages are **32 KB**, not 128 KB like the streaming pages [2].
- It says to skip Nanite and card feedback. Our drawer now works in groups and pages, so the
  *streaming* half of Nanite is the closest match, with the limits in section 3.

## 6. What I could not find or open
- The Witcher 4 streaming talk is a video, and Epic's page for "The Great Hitch Hunt" gave me only
  its title. I used neither.
- Epic's main website refuses automated reading. Its Fortnite posts on Nanite and shadows are not
  used; the shader post is known only through extracts.
- Not found: request delay in frames, the size of Nanite's group tree, pool sizes in shipped games,
  far-mesh sizes in MB, bytes per square km.
- [26] is a third-party summary of an Epic talk. [21] and [35] are one developer's test each. Most
  pages were read through a tool that summarises.

## 7. Sources
- [1] [Nanite: A Deep Dive](https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf), SIGGRAPH 2021 · [2] [Nanite pop-in, page and root sizes](https://forums.unrealengine.com/t/preventing-nanite-pop-in-issues-in-2d-rendering-use-cases/2512906), Epic forum, 2025 · [3] [Cannot allocate more root pages](https://forums.unrealengine.com/t/cannot-allocate-more-root-pages/2651336), 2025
- [4] [Memory spike after loading](https://forums.unrealengine.com/t/memory-spike-after-loading-nanite-primitive-distancefields/2685661), 2025 · [4b] [Changing the pool at runtime](https://forums.unrealengine.com/t/is-changing-r-nanite-streaming-streamingpoolsize-at-runtime-production-safe/2836829), 2026 · [4c] [Clusters paging in and out](https://forums.unrealengine.com/t/nanite-clusters-constantly-paging-in-and-out-for-nearby-objects/2717382), 2026
- [5] [Has Nanite streaming settled?](https://forums.unrealengine.com/t/best-way-to-test-whether-nanite-streaming-has-settled/2834622), 2026 · [6] [Shadows during Nanite streaming](https://forums.unrealengine.com/t/vsm-invalidation-during-nanite-streaming/2511072), 2025 · [7] [Nanite and total mesh memory](https://forums.unrealengine.com/t/nanite-streaming-and-static-mesh-total-memory/2502573), 2025
- [8] [Console variables](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-console-variables-reference), docs (extract, may be an older version) · [9] [World Partition](https://dev.epicgames.com/documentation/unreal-engine/world-partition-in-unreal-engine?lang=en-US), docs · [10] [Fast Geometry Streaming 5.8](https://epicgames.box.com/s/fqcg892eel4oauqwfxh140ak8o4zb48i), Epic, May 2026
- [11] [City Sample rendering](https://www.docswell.com/s/EpicGamesJapan/51NY7K-UE_CEDEC2022_CitySampleRenderingOptimize), Epic Japan, CEDEC 2022 (Japanese) · [12] [Galactic Racer loads more track](https://swtorstrategies.com/2026/10/star-wars-galactic-racer-speed-track-streaming.html), reporting an [Epic interview](https://www.unrealengine.com/developer-interviews/fuse-games-uses-ue5-to-make-a-fast-and-authentic-star-wars-racing-game), 2026 · [13] [Galactic Racer at 1,000 km/h](https://swtorstrategies.com/2026/09/star-wars-galactic-racer-1000-kmh-speed.html), 2026
- [14] [World Partition streaming performance](https://forums.unrealengine.com/t/world-partition-streaming-performance/2577446), 2025 · [15] [PSO precaching](https://dev.epicgames.com/documentation/en-us/unreal-engine/pso-precaching-for-unreal-engine), docs 5.9 · [16] [Game engines and shader stuttering](https://www.unrealengine.com/en-US/tech-blog/game-engines-and-shader-stuttering-unreal-engines-solution-to-the-problem), Epic, February 2025
- [17] [Virtual textures in screenshot tests](https://forums.unrealengine.com/t/virtual-texture-streaming-causing-low-res-failures-in-first-frames-of-screenshot-tests/2746796), 2026 · [17b] [Sorting requests by distance](https://forums.unrealengine.com/t/sorting-rvt-requests-according-to-distance/2600435) · [18] [Recreating Nanite: raytracing](https://jglrxavpok.github.io/2024/08/21/recreating-nanite-raytracing.html), 2024, not Epic
- [19] [Nanite technical details](https://dev.epicgames.com/documentation/unreal-engine/nanite-technical-details), docs · [20] [5.9 preview known issues](https://forums.unrealengine.com/t/preview-2-unreal-engine-5-9-preview/2852840/3), November 2026 · [21] [Unreal 5.9 Wasm in Chrome](https://digitalgarden.si/blog/unreal-engine-wasm-webgpu/), 2026, preview build, RTX 5070 Ti
- [22] [Nanite Foliage](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-foliage), docs · [23] [Memory in UEFN](https://dev.epicgames.com/documentation/en-us/fortnite/memory-management-in-unreal-editor-for-fortnite), docs · [24] [World Building Guide](https://dev.epicgames.com/community/learning/knowledge-base/r6wl/unreal-engine-world-building-guide), Epic, about 2025
- [25] [Streaming and HLODs in UEFN](https://dev.epicgames.com/documentation/en-us/fortnite/streaming-and-hlods-in-unreal-editor-for-fortnite), docs · [26] [Matrix Awakens tech talk summary](https://tech-branch.9999ch.com/article/legacy-1130-ue5-matrix-awakens-e9968be799b) · [27] [ARC Raiders, Digital Foundry review reported](https://ixbt.games/en/news/2025/11/09/arc-raiders-pokazala-rekordnuiu-proizvoditelnost-na-pk-obzor-digital-foundry.html), 2025
- [29] [Streaming virtual texturing](https://dev.epicgames.com/documentation/unreal-engine/streaming-virtual-texturing-in-unreal-engine), docs · [30] [Virtual texture pools](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-texture-memory-pools-in-unreal-engine), docs · [31] [Virtual shadow maps](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine), docs
- [32] [5.8 shader stutter fixes](https://windowsforum.com/news/unreal-engine-5-8-shader-stutter-fixes-what-pc-gamers-need-to-know.446696/), 2026 · [33] [Nanite GPU-driven materials](https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Nanite+GPU+Driven+Materials.pdf), GDC 2024 · [34] [Packaging for WebAssembly](https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project-for-webassembly), docs 5.9
- [35] [Unreal 5.9 web builds: Scrapshot](https://vbgnt.com/blog/unreal-engine-5-9-web-builds/), 2026
