# Unity, open engines, browsers and phones: streaming in fixed memory

Read 22 December 2026. "Guess" and "our sum" mark my own reasoning. "Extract" marks a page I saw only through a search result. Everything else I
opened. FrankenThreeD was left out on purpose. No leaked source was used.

## 1. Ten lines for the lead

1. **Breaks part 4 at full speed: shaders per zone.** In Safari's engine, 24 heavy pipelines take 1.17 to 1.48 s and all finish together [W1]. We
   cross a zone in 1.125 s. So a zone must look right with shared, ready shaders; its own shaders may only arrive later, for players who slow down.
2. **Part 3 works in a browser.** An Apache-2.0 project streams worlds of up to 107 million triangles through a 32 to 56 MB pool. It settles in 29 to
   66 ms warm, 225 ms cold, and 450 to 570 ms after a jump on 25 Mbit/s [V1]. Its top flying speed is 165 m/s. I found nothing public near our 500.
3. **"Only what is visible" gives holes on a turn.** Cesium measured it: safe turning loaded 184 tiles where visible-only loaded 102 (1.8 times), and
   took 273 ms where visible-only took 187 [C1]. Budget for coarse data all round.
4. **16 KB per zone is far below what others keep.** The same project pins 1.4 to 2.5 MB (packed) of tables and coarse shapes per world [V2]. Our tiny
   version needs a picture test before anything is built on it.
5. **A browser trap for "internet to disk".** When Chrome gets several range requests for one address at once, later ones can wait 25 ms and then skip
   its cache [H1]. Give each block its own address and keep our own disk store.
6. **Disk is fast enough, but not free.** Measured disk reads run at 400 to 1,200 MB/s in Chrome [D1, D2]. A 512 MB store holds under 7 of our zone
   files, 7.5 s of top speed (our sum). In private Safari the store failed [D3].
7. **Phones: plan for 300 MB in the graphics process.** Device logs show 300 MB on an iPhone 14 and 600 MB on an 18 Pro Max, with 1,536 and 2,048 MB
   for the page [P1]. The proposed 160 MiB of phone pools fits. Today's 1,381 MB cannot.
8. **Safari on a Mac also kills pages.** WebKit's rule is 7 GB plus 1 GB per page on Macs up to 16 GB, 15 GB plus 1 GB above [P2]. At 5 to 6 GB we are
   already near the line on a small Mac.
9. **Roblox has our problem and a rule to copy.** Fixed triangle and byte budgets per device, then load whatever removes most visible error per byte
   [R1]. Its warning is also ours: geometry used only once gains little from sharing, and quality then drops hard at the memory cap.
10. **Start small.** Two scans of 2 to 3 GB showed a first picture after 0.7 to 2.2 MB, in 0.5 to 2.2 s [K1]. At 10 MB, web games lost about 20% of US
    players before play (desktop, 2018 or before) [L1]. Aim for a first picture under 3 MB.

## 2. Take and avoid

| Idea                   | Who          | Gives us        | Cost        | When |
|------------------------|--------------|-----------------|-------------|------|
| Error removed per byte | Roblox       | One load order  | Error data  | Now  |
| Budget sets the detail | Roblox       | Fixed load      | Softer view | Now  |
| Parent before child    | WebGPU mesh  | No holes        | Extra bytes | Now  |
| Coarse all round       | Cesium       | Safe fast turns | 1.4 to 1.8x | Now  |
| Behind counts farther  | PlayCanvas   | Cheaper turns   | One number  | Now  |
| Own address per block  | WebGPU mesh  | Cache works     | Naming      | Now  |
| Far look: one material | Roblox       | No new shaders  | Bake step   | Now  |
| Bits say what exists   | 3D Tiles     | Only root known | Small files | Now  |
| Drop requests if fast  | Cesium       | Less waste      | Little      | Now  |
| Wait before unloading  | PlayCanvas   | No reload loop  | Some slots  | Now  |
| Shared shader first    | Godot native | No shader wait  | Slower draw | Now  |
| Convert on demand      | Roblox       | Old zones gain  | Servers     | Later|

("WebGPU mesh" is `webgpu-virtual-mesh`.)

| Avoid                       | Seen in        | Why                        |
|-----------------------------|----------------|----------------------------|
| Start file kept in memory   | Unity web      | Our present 636 MB problem |
| One cache per texture type  | Unity          | Each new type adds a cache |
| Cache cap plus overflow     | Cesium         | 512 + 512 MB is too much   |
| Unload when memory is low   | Ember, Roblox  | A tab gets no safe warning |
| First use compiles a shader | Babylon, three | Freezes of 0.8 to 4 s      |
| Trusting the space estimate | Lumafield      | They found it unreliable   |

## 3. What this says about the leading idea

**1. Tiny version of every near zone, always loaded: confirmed, size unproven.**
- Every working streamer here keeps a coarse version. None shows that 16 KB is enough for a 562 m zone of trees, roads and houses.
- All 6,561 tiny versions together are only 107.5 MB (our sum), or 17 s at 50 Mbit/s. On this map, fill the disk with all of them while idle. Then the
  next zone's coarse form never waits for the internet. For a million zones, keep a wide ring instead.

**2. Internet to disk, seconds ahead: right, with four corrections.**
- "Costs disk, not memory" is only true with our own store and a cap. Browser network buffers and unsaved bytes still need fixed limits.
- The store churns. At 50 Mbit/s 512 MB turns over in 82 s, at 500 Mbit/s in 8 s (our sums). Fetch coarse data for many zones before fine data for
  one.
- It can be missing or wiped. Google's guide says Safari clears script storage after seven days of browser use without a visit, and that Chrome's
  private windows get about 5% of the disk [S1]. Reading straight from the network must work.
- Storage speed depends on the browser. One test had IndexedDB beating the private file system in Chromium (1,495 against 651 MB/s for the largest
  block) and losing badly in Firefox [D1]. Measure both with our block size.

**3. Disk to card, only what the card finds visible: confirmed for detail.**
- Guess for the delay at 120 frames a second: one frame to draw and find out, one to three to read back, one to three to read and unpack, one to
  upload. That is 4 to 8 frames, or 33 to 67 ms. The published 29 to 66 ms agrees [V1].
- A 180-degree turn in 0.25 s shows a completely new view in about 80 ms (guess, 60-degree view). So a very fast turn can beat this loop for a few
  frames. The coarse shell must hold the picture. That is not a rare case.
- Add three things to visibility: a coarse shell in all directions, the flight path, and a slow top-up around the camera when nothing else is wanted.
- WebKit has an open 2024 bug: reading back waits for unrelated work [W2]. Expect longer delays there. Measure before promising milliseconds in
  Safari.

**4. Tables, shaders, skies and solids stream too: tables yes, shaders no.**
- Tables: 3D Tiles shows how. Fixed-size blocks of the tree carry one bit per tile for "exists" and one per child block. All-or-nothing is one value
  [C2].
- Shaders: see line 1. Even in Chrome on a Mac, a heavy page froze 0.8 s with Metal's cache cleared and 3.7 to 4.2 s on a first-ever load. Asking for
  pipelines in the background cut the longest frame to about 0.15 s [W3].
- I found no public browser renderer that streams many authors' shaders in flight. `webgpu-virtual-mesh` fixes its shader hooks at build time [V1].

**Missing from the idea**
- A cap per zone. Roblox shares one byte pool over the whole scene. With many authors, one greedy zone could then starve its neighbours.
- A picture budget. Fixed bytes do not fix frame time. Roblox caps triangles too: 4.7, 2.4 and 1.1 million on desktop, tablet and phone [R1].
- Growth outside our pools. One iPhone page grew about 14 MB/s in WebKit's own memory while its WebAssembly memory stayed at 16 MB, until killed near
  2 GB [P3]. Test the whole process on long flights, not our counters.

## 4. Browser limits and costs

| Limit                       | Value              | Evidence            |
|-----------------------------|--------------------|---------------------|
| iPhone 14, page             | 1,536 MB (soft)    | Device log [P1]     |
| iPhone 14, graphics         | 300 MB (soft)      | Device log [P1]     |
| iPhone 18 Pro Max, page     | 2,048 MB (hard)    | Device log [P1]     |
| iPhone 18 Pro Max, graphics | 600 MB (soft)      | Device log [P1]     |
| Safari, Mac up to 16 GB     | 7 GB + 1 per page  | WebKit source [P2]  |
| Safari, Mac above 16 GB     | 15 GB + 1 per page | WebKit source [P2]  |
| Chrome page on a Mac        | No cap known       | One developer [P4]  |
| Chrome page on Linux        | 8, 16 or 32 GB     | Source reading [P4] |
| Unity's WebAssembly maximum | 16 GB              | Unity manual [U1]   |

- A soft limit may be passed when the phone has memory to spare, so tests on an idle phone look better than real life. The limit for the 17 Pro's
  graphics process stays unknown; between 300 and 600 MB is a guess.
- "No cap known" is not "safe": an 8 GB Mac shares memory with the card. I found no trustworthy total for Chrome's graphics process there. It needs a
  test.
- WebAssembly memory cannot shrink; `platform.md` covers that. Unity advises a small heap, because growing needs one unbroken block and can crash
  [U1].

| Disk store test                 | Read MB/s   | Write MB/s | Source |
|---------------------------------|-------------|------------|--------|
| Chromium, private files         | 400-662     | 221-372    | [D1]   |
| Chromium, IndexedDB             | 964-1,495   | 656-1,117  | [D1]   |
| Firefox, private files          | 1,000-2,222 | 333-1,379  | [D1]   |
| Firefox, IndexedDB              | 91-230      | 89-209     | [D1]   |
| Kernel in Chrome, 16 MiB reads  | 1,192       | -          | [D2]   |
| Chromium 158, M2 Pro            | -           | 1,422      | [D3]   |
| WebKit 27.2, M2 Pro             | -           | 134        | [D3]   |

- These are single developers' tests with different methods. Machine details are missing for [D1] and [D2]. In Chromium even the slowest read (400
  MB/s) is 3.3 MB per frame at 120, or about 200 pages of 16 KB (our sum).
- WebKit's 134 MB/s write still beats a 500 Mbit/s line (62.5 MB/s).
- Space: Chrome allows a site up to 60% of the disk [S1]; Safari 17 and later also up to 60%, dropping the least recently used sites first [S2].
- Who ships it: Lumafield keeps scans, typically over 1 GB, in the private file system. Median load fell from 21 to 7 s with only about 30% of reads
  from cache. They evict whole projects, keep their own cap, and never let writes delay the picture [D4]. Unity uses IndexedDB and the Cache API [U1].
- The Cache API is a poor fit for parts of files: asking for a file's size there means reading all of it [D4].

**Starting fast**
- Kiln (WebGPU scans): 0.73 MB and 544 ms for a 2,160 MB set on an M2; 2.19 MB and 2,162 ms for a 3,092 MB set on a phone; about 80 Mbit/s Wi-Fi [K1].
- `webgpu-virtual-mesh` starts a world with two files fetched together: tables with coarse shapes, and textures [V2]. Its textures took 2.75 s live
  [V1].
- Meta's advice for web games: under 5 MB, ideally 3, and play in 5 s [L2].

## 5. Engine by engine

Bold numbers 1 to 8 are the brief's questions. A missing number means "not public" or nothing found.

### webgpu-virtual-mesh (Apache-2.0, 2026) [V1, V2]
All figures are the author's own, on one AMD Radeon 8060S. No Safari results.
- **1.** Tables and pinned coarse pages, 1.38 to 2.45 MB packed per world. Clusters of about 128 triangles in 16 KB pages; about four pages per download.
- **2.** The card's error and hidden-surface test, read back through a ring of three buffers. No flight prediction or own disk store described.
- **3.** One pool in 4 KB steps, tested at 16, 32, 36 and 56 MB. Least recently used goes first; pages in view are protected.
- **4.** Coarser parent. A 36 MB pool on 25 Mbit/s: 449 ms on average, 630 evictions, 4.4 fallback pieces left at the end.
- **6.** 579.5 MB became 235 MB. Links between triangles cost about 2 bits each.
- **7.** Shader hooks fixed at build time.
- **8.** Range requests to one address blocked each other; an address per range fixed it. "787 FPS" is graphics time only: in flight 5% of browser frames
  took 34 ms or longer.

### Roblox (SIGGRAPH, August 2026) [R1]
- **1.** Size not public. Unit: a model with several detail levels.
- **2.** View, screen size, error and reuse. Not distance rings.
- **3.** One fixed byte pool. Levels above target go first. Pool size not public.
- **4.** Lower levels or older formats; "not ready" is a normal answer.
- **5.** Whole groups merged, hidden inside faces removed. One van: 60 meshes to 1, 13 materials to 1. Farther still: plain colours, no textures.
- **6.** Identical content is stored once by its hash, across games.
- **7.** Far materials collapse into one with a texture array.
- **8.** Ten mesh formats piled up because files were baked at upload. Fix: keep the source, make the shipped form later. Demo: 59.4 million triangles to
  4.7 (desktop) and 1.1 (phone); card memory down 33%.

### Unity
- **1.** Section 0 of a subscene must load first and leave last; the rest may come and go [U2]. In web builds the start file stays unpacked in memory [U1].
- **2.** The game decides. I found no built-in distance or priority rule.
- **3.** Streaming textures use a fixed cache per format. Unity's example is about 700 MB in total at 1080p on highest quality [U3].
- **4.** When a texture cache is full, Unity asks for blurrier tiles [U3]. Loaded scenes can appear a frame late [U4].
- **5.** Megacity: about 4.5 million objects, with merged stand-ins (extract) [U7]. No memory figure found.
- **6.** Phones on the web: ASTC 8x8 advised as the balance of size and look [U5].
- **7.** No count published. GPU Resident Drawer saves processor time and adds a little card work (extract) [U8]. I found no streaming in it.
- **8.** Unity 6.6 loads web builds scene by scene, and waits at the door if the next scene is late [U6]. That is too coarse for us.
- Addressables: bundles load into the Unity heap on demand and can be unloaded [U1]. I found no fixed cap.

### PlayCanvas streamed splats [Y1, Y2, Y3]
- **1.** The coarsest level loads first. Pieces of a chosen number of splats.
- **2.** Distance, with things behind the camera counted 1.5 times as far. Re-chosen after 1 unit of movement or a 90-degree turn.
- **3.** A budget of splats, 1 million by default. Unused files wait 100 ticks.
- **4.** A complete coarse picture first, which sharpens as data arrives.
- **8.** WebGPU doubled phone speed: 20 to 42 FPS with 4 million on an iPhone 13 Pro Max. Splats need few shaders, so this says little about our shader
  problem.

### Cesium, 3D Tiles and Google Earth on the web
- **1.** Unit: a tile with bounds and an error in metres.
- **2.** Error on screen. While moving, requests likely to arrive too late are dropped; a known flight's destination loads early [C3].
- **3.** 512 MB cache plus 512 MB overflow [C3]. Tiles out of view go first.
- **4.** Parent tiles, or holes if allowed. See line 3 above for the price.
- **8.** An iPhone 11 crashed with Google's city tiles in 2024, in a game-engine version. What helped: cache at 0 and allowed error at 50 or more [C4].
- Google Earth on the web compiles its C++ to WebAssembly. Google warned it may not start on machines with little memory (extract, 2019) [G1]. Tile
  cache, start size and pools: not public.

### Other browser renderers
- **three-virtual-geometry** (MIT, 2026): 128-triangle clusters, 147 to 150 FPS at 1080p on an M4 Pro for a 6 km world of 3 million copies. No page
  streaming is described; its demo scans first need a download of about 2 GB [T1].
- **Trillion3D** (non-commercial licence, so do not copy): fixed pools for shape pages and texture tiles, coarsest version always kept. Sizes not
  public [T2].
- **Shade** (three.js forum): 1 ms of processor time in usual scenes, about 4 ms with many materials. Sponza in 29.5 MB, 16 MB zipped [T3].
- **Babylon.js**: a team member called WebGPU compiling synchronous (extract, older thread) [B1]. No streamed clusters found.

### Godot, Bevy, O3DE
- **Godot** hides shader waits with one general shader ready at load, and builds fast versions behind it. That is not available on the web, where the
  advice is to show every material for one frame during loading [E1].
- **Bevy**: cluster renderer without streaming in its 0.17 notes, so card memory is the limit [E2]. Its source still demands 64-bit image atomics
  [E3], which `unreal.md` lists as missing in WebGPU. Not usable for us.
- **O3DE**: file requests carry a priority and a deadline that can be changed (extract) [E4]. Worth copying. No world numbers found.

### Phone games
- **Genshin Impact**: no public facts on land unit, pools, late data or far view. Useful: baked shadow maps of 2048 squared shrink from 8 MB to 274
  KB, and a 1024-squared one unpacks in about 0.05 ms on a base PS4. Eight shadow rings, five redrawn a frame [N1]. Other HoYoverse worlds: nothing
  technical found.
- **Fortnite on phones**: 4 GB Android phones are the floor. Epic asks creators for 512-pixel textures. Textures without smaller versions never
  stream, and piled-up textures can crash the phone [N2]. Cells: see `streaming-mmos.md`.
- **Neverness to Everness** (Unreal, 2026): loads the destination with a second camera before arrival, and budgets for both places being in memory
  [N3].
- **Ember** (2016, own engine): 20 m tiles, at most 4 draw calls each. Hitches came from solid shapes and card uploads finishing on the main thread
  [N4].

## 6. Tests I would run first

1. Look at a real zone at 16, 64 and 256 KB, full screen, for 100 ms after a turn. This decides part 1.
2. Time from "seen on the card" to "drawn", with the page on disk, in Chrome and Safari. Target: under 67 ms at the 99th percentile.
3. Fly 500 m/s with an empty disk and only shared shaders. Count late pieces.
4. Read 16, 128 and 1,024 KB blocks from both stores while writing at 60 MB/s.
5. Whole-process memory over 30 minutes, including the graphics process.

## 7. Sources

- [W1] [WebKit bug 334345](https://bugs.webkit.org/show_bug.cgi?id=334345), December 2026, M3 Max; [W2] [WebKit bug 272804](https://bugs.webkit.org/show_bug.cgi?id=272804), April 2024, still marked new
- [W3] [three-gpu-pathtracer issue 889](https://github.com/gkjohnson/three-gpu-pathtracer/issues/889), 2026
- [V1] [webgpu-virtual-mesh](https://github.com/ericflo/webgpu-virtual-mesh); [V2] [its architecture page](https://github.com/ericflo/webgpu-virtual-mesh/blob/main/ARCHITECTURE.md)
- [H1] [Chromium's HTTP cache source](https://github.com/chromium/chromium/blob/main/net/http/http_cache_transaction.cc) (BSD), `AddCacheLockTimeoutHandler`
- [D1] [opfs-vs-indexeddb](https://github.com/honeymaro/opfs-vs-indexeddb); [D2] [slicc-kernel issue 1431](https://github.com/ai-ecoverse/slicc-kernel/issues/1431)
- [D3] [sharecut-studio issue 6056](https://github.com/calebn/sharecut-studio/issues/6056); [D4] [Lumafield](https://barndoors.lumafield.com/3x-faster-project-loads-with-the-origin-private-file-system/)
- [S1] [Storage for the web](https://web.dev/articles/storage-for-the-web), Google; [S2] [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)
- [P1] [f1-game issue 3675](https://github.com/brycejmurrin/f1-game/issues/3675), October 2026, system logs of two test phones
- [P2] [WebKit MemoryPressureHandler](https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/MemoryPressureHandler.cpp) (main branch, not a given Safari release)
- [P3] [EmulatorJS issue 1220](https://github.com/EmulatorJS/EmulatorJS/issues/1220), May 2026; [P4] [Emscripten issue 28529](https://github.com/emscripten-core/emscripten/issues/28529), December 2026
- [C1] [cesium-native pull request 599](https://github.com/CesiumGS/cesium-native/pull/599); [C2] [3D Tiles implicit tiling](https://github.com/CesiumGS/3d-tiles/tree/main/specification/ImplicitTiling)
- [C3] [Cesium3DTileset source](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/Cesium3DTileset.js) (Apache-2.0); [C4] [Cesium forum](https://community.cesium.com/t/ios-memory-crash-with-google-3d-tiles/33037); [G1] [Google Earth on the web](https://web.dev/case-studies/earth-webassembly) (extract)
- [R1] [SLIM: scaling worlds on Roblox](https://www.advances.realtimerendering.com/s2026/content/SMAK_SIG26_SLIM-Scaling_User-Generated_3D_Worlds_on_Roblox_8_Aug_2026.pdf)
- [K1] [Kiln](https://dev.to/mpanknin/kiln-webgpu-native-out-of-core-volume-rendering-for-multi-gb-datasets-2alb); [L1] [Size Matters, Poki at W3C](https://www.w3.org/2018/12/games-workshop/papers/size-matters.html); [L2] [Meta web game advice](https://developers.facebook.com/documentation/games/build/game-performance.md)
- [U1] [Unity web memory](https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/develop/memory); [U2] [scene sections](https://docs.unity3d.com/Packages/com.unity.entities@1.4/manual/streaming-scene-sections.html); [U3] [texture caches](https://docs.unity3d.com/6000.1/Documentation/Manual/svt-cache-management.html); [U4] [scene streaming](https://docs.unity3d.com/Packages/com.unity.entities@1.4/manual/streaming-overview.html)
- [U5] [Unity on mobile web](https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/building-distribution/web-optimization-mobile); [U6] [progressive loading](https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/building-distribution/web-optimization/progressive-asset-loading); [U7] [Megacity teardown](https://www.cnblogs.com/hont/p/18337785) and [news](https://www.mcvuk.com/development-news/unity-unleashes-megacity-demo-millions-of-objects-in-a-huge-cyberpunk-world/); [U8] [Resident Drawer](https://docs.unity3d.com/Manual/urp/gpu-resident-drawer-performance.html)
- [Y1] [PlayCanvas settings](https://api.playcanvas.com/engine/classes/GSplatParams.html); [Y2] [WebGPU and streaming](https://blog.playcanvas.com/new-in-supersplat-webgpu-and-streaming-bring-huge-performance-wins); [Y3] [file layout](https://developer.playcanvas.com/user-manual/splat-transform/streamed-sog/)
- [T1] [three-virtual-geometry](https://cdn.jsdelivr.net/npm/three-virtual-geometry@0.1.3/README.md); [T2] [Trillion3D article](https://dev.to/alban_pasquelin_bcc1e7ada/how-i-made-a-2-km-city-street-run-in-a-browser-tab-with-webgpu-6nl); [T3] [Shade thread](https://discourse.threejs.org/t/shade-webgpu-graphics/66969?page=9); [B1] [Babylon forum](https://forum.babylonjs.com/t/webgpu-loads-significantly-slower/48980) (extract)
- [E1] [Godot pipelines](https://docs.godotengine.org/en/latest/tutorials/performance/pipeline_compilations.html); [E2] [Bevy 0.17 note](https://github.com/bevyengine/bevy/blob/v0.17.0/release-content/release-notes/meshlet-bvh-culling.md); [E3] [Bevy source](https://github.com/bevyengine/bevy/blob/main/crates/bevy_pbr/src/meshlet/mod.rs); [E4] [O3DE request](https://docs.o3de.org/docs/api/frameworks/azcore/struct_a_z_1_1_i_o_1_1_requests_1_1_reschedule_data) (extract)
- [N1] [Genshin on consoles, 2021](https://www.docswell.com/s/UnityJapan/KWRPQ5-210617-unity-dojo20211mihoyozhenzhongyi); [N2] [Fortnite on mobile](https://dev.epicgames.com/documentation/fortnite/mobile-optimization-in-fortnite)
- [N3] [Neverness to Everness](https://www.invenglobal.com/articles/25007/how-neverness-to-everness-mastered-high-density-open-world-and-pcmobile-optimization); [N4] [Ember](https://gamedeveloper.com/programming/the-technology-of-ember---streaming-open-world-on-mobile)
