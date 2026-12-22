# Single-player open worlds with their own engines

22 December 2026. Builds on `../streaming-worlds.md` and `../streaming-mmos.md`.
[Brackets] name the source. "Estimate" is my own sum. "Community" means modders,
not the studio. "Not public" means I looked and found nothing I trust.

## 1. Ten lines for the lead
1. **The tiny version is too thin to stand in for a near zone.** Spider-Man
   keeps 231 MB for 700 tiles of 128 m [S1]. That is 6.4 MB per 562.5 m of
   land (estimate), 400 times our 16 KB. Its sequel still added a middle
   version of every building [S2]. We need a middle step, about 0.5 to 1 MB a
   zone (guess), kept in every direction. This is the biggest gap in the idea.
2. **I found no game here that says it relies on visibility alone.** Nearly all
   documented ones keep a ring by distance on all sides, so turning loads
   little. Let "visible" pick only the finest detail, never whether a zone has
   a usable middle version in memory.
3. **A whole world can be swapped in 0.7 s, but only from disk.** Ratchet hides
   that time in a space between portals [R1]. On a 50 Mbit/s line 0.7 s is
   4.4 MB (estimate). A jump to a zone not on disk needs a tiny first picture.
4. **Zelda needed four fixes to fall from the surface to the depths**: reorder
   loads, skip things never seen from reachable spots, shrink textures, and
   start from a ready list of files near the hole [Z1, Z2]. Give each zone a
   short "arrival list", made when the zone is cooked.
5. **Know every dependency before the first read.** In Snowdrop the tools know
   what a file needs but the running game does not. It finds new files while
   reading old ones, and that slows loading [A1]. Part 4 of our idea must keep
   the full list of tables, shaders and textures at the root of each zone.
6. **Shared kits are what makes a big world fit.** Avatar's whole PC package is
   78 GiB for about 950 square km: 25 MiB for an area the size of our zone,
   sound and video included (estimate from [A1]). Ours average 76 MB each, or
   501 GB for 81 x 81 if nothing is shared (estimate).
7. **Placing things costs almost nothing.** Avatar stores 70 million objects at
   17 bytes each, 1.03 GiB on disk [A1]: 0.4 MiB per zone-sized area before
   packing (estimate). Stream placements early and shapes late.
8. **Draw far zones with one shared shader.** Assassin's Creed Shadows keeps a
   coarse second copy of the scene for ray tracing: 320 MB, 30,000 objects, one
   material description for all, with colours averaged from the real materials
   [U1]. That is the answer to "a different set of shaders for each zone".
9. **Fixed pools still rot.** Avatar had a bug titled "Texture streamer memory
   drops below 500mb after 5 hours" [A1]. Add a test that flies for hours over
   zones it has never seen, and fail it if any pool or the process grows.
10. **Setup and removal need a time limit too.** Avatar adds objects in slices of
    at most 1.2 ms a frame and spends 1 ms destroying them [A1]. Elden Ring made
    thousands of graphics objects at certain spots, which Valve blames for PC
    stutter more than shader compiling [E2]. Create nothing during flight.

## 2. Take or avoid

| Take | Who | Gives us | Costs | When |
|---|---|---|---|---|
| Middle version, all sides | Spider-Man 2 | Safe turns | ~1 MB a zone | Now |
| Arrival list per zone | Zelda | Fast jumps | Cook step | Now |
| All needs at the root | Avatar lacks it | One round trip | New format | Now |
| One far material | AC Shadows | No far shaders | Flatter look | Now |
| Limit adding, removing | Avatar | No hitches | Scheduler | Now |
| Hours-long flight test | Avatar | Finds leaks | Test time | Now |
| Coarse-first file order | RE Engine | Usable early | Cook step | Now |
| 17-byte placements | Avatar | Tiny tables | Less freedom | Now |
| Object cap per sector | Avatar | Known worst case | Thinner zones | Now |
| Landmarks always loaded | Just Cause 2 | Skyline holds | Some memory | Now |
| Far lights as dots | Just Cause 2 | Live cities | 0.1-0.2 ms | Later |
| Skip never-seen things | Zelda | Fewer bytes | No free camera | Walking |
| Shared kits | Avatar | ~3x less disk | Author rules | Later |

| Avoid | Who paid for it | Do this instead |
|---|---|---|
| World-sized dense grid | Avatar: 128 MiB of pointers | Small moving grid |
| Finding needs while reading | Avatar | List at the root |
| Warming every shader at start | Anvil: loading screen | Shared far shader |
| Loading by flat distance only | Zelda | 3D distance |
| Tuning for fast disks first | Cyberpunk 2077 | Slow line first |
| Tiled GPU memory (WebGPU has none I know of) | RE Engine | Our page pool |

## 3. What it says about the leading idea
**Part 1, tiny version plus coarser squares: confirmed, but one level short.**
Use the tiny version from about a kilometre out and as the emergency picture.
Add a middle version for the 9 to 25 nearest zones. At 1 MB each, 25 zones cost
25 MB, and a row of 5 new zones every 1.125 s at 500 m/s needs 4.4 MB/s, or
36 Mbit/s (estimates). Slow lines get about 256 KB a zone instead.

**Part 2, internet to disk ahead of time: confirmed, with a warning.** Zelda
starts loading near a hole [Z2]. Yotei uses "carefully chosen prefetching" for
its instant swap to the past [Y1]. Both know where a jump can start; free flight
does not. So the bound must come from small sizes, not from clever guessing.

**Part 3, only visible groups from disk to the card: right for the finest
detail, unproven alone.** Assassin's Creed Shadows has "GPU-driven streaming" of
small groups [U2], but the numbers are only in a recorded talk. An interview
with its technical director still mentions a budget to preload ahead of time,
smaller on the weakest console [U3]. Rules that make our version safe:
- the middle version of nearby zones never depends on a visibility answer;
- the group on screen stays until its replacement has arrived;
- after a turn, ask first for what covers most of the screen;
- keep recently seen groups, so turning back costs nothing.

**Part 4, everything else streams too: confirmed for data, open for shaders.**
Anvil collects shader setups in test sessions, warms them all on the loading
screen, and keeps the shader count low on purpose [U4]. That can't work for
thousands of authors. A shared far and middle shader, with a zone's own shaders
fading in once compiled, is the only version I can defend.

**Missing from the idea:** what a jump loads, in which order, and what is seen
meanwhile; solid shapes on their own schedule (Zelda loads ground collision
separately, so late objects don't swallow characters [Z1]); and hard limits per
zone checked while the author works, as Snowdrop's editor does [A1].

## 4. Game by game
What is not listed for a game is not public, or I could not find it.

### 4.1 Avatar: Frontiers of Pandora (Snowdrop, 2023): best new numbers
All from the GDC 2024 slides [A1] unless marked.

| Item | Value |
|---|---|
| Land | 32 km a side; 58,000 sectors of 128 m |
| Objects | 70 million scattered, 4 million placed normally |
| Scattered data | 1.172 GiB raw, 1.033 GiB packed |
| Memory for the game | 13 GiB on Series X, 7.8 GiB on Series S |
| PC package, big parts | Textures 26.7, sound 13.5, models 11.7 (1,000 MiB) |
| PC package, world parts | Far stand-ins 3,433, terrain 1,841 MiB |
| PC package, shaders | 753 MiB; consoles ship them compiled |

- **Limits:** each sector has a target object count: 1,750, 3,000 or 5,000 by
  quality (my reading). Extra "filler" is dropped at random while loading, so
  the world thins evenly. Objects are then packed into groups. The full object
  is rebuilt only when something breaks it.
- **One object is 17 bytes:** 1 kind, 2 size, 6 place in the sector, 8 rotation.
- **Fitting Series S:** ray tracing shapes from 4 km to 1 km saved ~300 MB,
  smaller post-effects ~150 MB, no volume textures for destruction ~90 MB.
- **Failures:** a dense 8 m physics grid cost 128 MiB, and 500 m rocks filled
  4,000 cells each. Two grids, 8 m and 64 m, fixed it. Objects jittered far from
  the centre, so positions became a 1,024 m cell plus a small offset.
- **Not public:** what is always loaded, flight limits, late data.
- **Star Wars Outlaws**, same engine, "relies heavily on disk streaming". Switch
  2 game cards were too slow for it, so it ships as a download [A3].

### 4.2 Assassin's Creed Unity to Shadows (Anvil)
- **A coarse scene on all sides:** about 2,000 shapes and 30,000 objects, 320 MB
  on Series X in a typical town. It follows distance and drops what looks small.
  That check is spread over frames and takes up to a second [U1].
- **Fixed memory by design:** 5 nested boxes of light points slide with the
  camera: 10,240 points, 73 MB, whatever the world size [U1].
- **Moving too fast:** a whole box can be switched off, and new points start at
  a quarter of the resolution [U1]. Copy both.
- **Uniform data does not scale:** baked light took 15 GB for Unity's 4 square
  km. The same spacing in Shadows' 256 would be about 1.9 TB; it ships 10 GB by
  spacing points unevenly and sharing seasons [U1].
- **Custom code in shared shaders** is "a double-edged sword": a custom sky can
  break bounced light, and the cause takes long to find [U4]. We run that risk.
- **Texture pages** (RedLynx, same talk as Unity's renderer): one 8,192 square
  store in 5 layers, 128-dot pages, "constant memory footprint" [U5]. About
  320 MiB (estimate at one byte a dot).

### 4.3 Insomniac: Ratchet & Clank: Rift Apart, Spider-Man 2 (PS5)
- **A rift unloads the old world, then loads the new one.** Loading starts only
  once the player is in the space between, which lasts 0.7 s. Flipping a world
  by hitting a crystal is hidden by one white flash [R1]. At the PS5's 5.5 GB/s
  raw [R2] that is at most 3.9 GB before unpacking (estimate).
- **Pocket worlds sit far away in the same space.** Passing through broke motion
  blur, physics and the camera until each was handled [R1]. When a player jumps
  zones, reset everything that remembers the last frame.
- **On PC** it measures the disk's real speed and adapts texture loading [R3].
  Hard drives pause at portals [R4].
- **Spider-Man 2's far view:** a far stand-in, a new middle one with real shape
  and reflecting windows, then the full building. Antennas and water towers stay
  real models for the skyline. One light bake covers the whole city and loads at
  once. City streaming data is about a third of the disk [S2].
- **Not public:** web wing speed, tile size, how instant travel loads.

### 4.4 Zelda: Tears of the Kingdom (2023, Switch, 4 GB)
Nintendo's CEDEC 2024 talk, as reported by [Z1] and [Z2]. No MB figures.

- **Unit:** overlapping flat grids; things seen from afar sit in bigger squares.
  Caves, islands and depths use a new mesh ground cut into a tree of cubes.
- **Never both:** surface or depths is loaded, as they are never seen together.
- **Sky:** one large island at a time plus several small ones kept ready. The
  others are drawn from stand-ins made ahead of time.
- **The first try froze in mid-fall.** The fixes: move slow loads into idle
  moments; place test cameras where players can stand and never load what none
  of them sees; shrink textures to what those views need; near a hole, load the
  listed files as far as memory allows.
- **Blending:** cave points slide into the next level. Points on a cube's edge
  carry an extra position, so a cube never needs its neighbour to blend.
- **For us:** test cameras suit walking only; a free camera can be anywhere.

### 4.5 Just Cause 2 and 3 (Avalanche): jets over 1,000 square km
- Simple models of key landmarks are always loaded, seen from miles away [J1].
- Every fixed lamp in the world is a coloured dot in one compact buffer: 0.1 to
  0.2 ms on 2010 consoles. Rows of lamps suggest bridges not loaded [J1].
- Ground is 8 x 8 patches per level, twice as large each level. The row left
  behind moves to the front [J2]: our moving window, with memory that is fixed.
- A handful of gigabyte files, related data side by side, reads sorted [J1].
- Just Cause 3 builds overhangs from 3D fields, then a light mesh whose detail
  returns from a displacement picture on the card [J3].
- Not public: jet speeds, pools in MB, what is dropped first.

### 4.6 Ghost of Tsushima and Yotei (Sucker Punch)
- A 200 m tile, ground and plant placement, is about **2 MB packed**, with one
  copy of each asset on disc [G1]. That is 16 MB per zone area (estimate).
- Yotei reads a handful of pieces per tile, then only the texture and mesh
  levels the **first frame** needs, one read each. Its swap to the past hides
  behind particles that sample the last frame [Y1]. Best model for our jump.

### 4.7 Crimson Desert (BlackSpace, 2026)
- About 200 square km in over 20,000 units, grouped by object size and place.
  Five detail steps, then one ready-made far mesh per unit. Flat pictures for
  over 100 tree kinds, up to 500,000 trees in a view [B1].
- Loaded by position, view and direction of movement [B2]. **Failure:** popping
  "when moving fast is quite noticeable" even on the highest setting [B3].

### 4.8 Dragon's Dogma 2 and Monster Hunter Wilds (RE Engine) [D1]
- Meshes are stored **coarsest first**, so a partly loaded one is usable.
- Groups of up to 128 triangles cut graphics memory from 6.82 to 5.96 GB, and
  5.29 to 5.18 GB in Wilds (PS5 test builds). World streaming: not public.

### 4.9 Cyberpunk 2077 (REDengine 4)
- Over 26,300 sectors, 32 to 128 m indoors and 64 to perhaps 256 m outdoors.
  Each loads when the player enters its box (community [C2]).
- The studio blamed a dense city and old consoles' disk speed for the launch,
  and said testing did not show it [C1]. Its pool sizes are not public. A file
  with numbers shipped on PC, but the studio said it did nothing [C3].

### 4.10 Short entries
- **Elden Ring:** tiles of 256, 512 and 1,024 units lie on top of each other;
  what spans several goes in a bigger one (community [E1]).
- **Skyrim:** 5 x 5 full cells, then ready-made land in blocks of 4 to 32 cells.
  Cities are separate worlds that borrow the far land (community [K1, K2]).
- **Horizon Forbidden West:** a program studies which file needs which, so any
  mix loads with few reads, for some copies on disk [H1]. Burning Shores packs
  its fly-through 3D clouds small and adds fine detail while drawing [H2].
- **Hogwarts Legacy:** Switch got loading screens of up to 50 s [L1].
  **Kingdom Come 2, Red Dead 2, GTA V:** no official sizes or budgets found.

## 5. Sources
- [A1] [Upgrading the Snowdrop Engine](https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Simmons_Joshua_Upgrading_the_Snowdrop.pdf), GDC 2024. [A3] [TheGamer, quoting Ubisoft's engineer](https://www.thegamer.com/star-wars-outlaws-dev-snowdrop-engine-gkc-game-key-card-cartridge-explained/), 2025.
- [U1] [Ray Tracing the World of AC Shadows](https://advances.realtimerendering.com/s2025/content/Advances%202025%20-%20Raytracing%20the%20world%20of%20Assassin's%20Creed%20Shadows.pdf), SIGGRAPH 2025. [U2] [Micropolygon Rendering in Anvil](https://gdcvault.com/play/1035671/Micropolygon-Rendering-in-Anvil), GDC 2026. Summary only. [U3] [Game Developer interview](https://www.gamedeveloper.com/programming/7-how-assassin-s-creed-shadows-makes-environments-look-great-up-close-and-at-a-distance), 2025. [U4] [Anvil rendering architecture](https://enginearchitecture.org/downloads/REAC_2025_Anvil.pdf), REAC 2025. [U5] [GPU-Driven Rendering Pipelines](https://advances.realtimerendering.com/s2015/aaltonenhaar_siggraph2015_combined_final_footer_220dpi.pdf), SIGGRAPH 2015.
- [S1] Spider-Man slides, GDC 2019: see `../streaming-worlds.md`, 2.1. [S2] [Digital Foundry interview, repost](https://icon-era.com/threads/inside-marvels-spider-man-2-the-digital-foundry-tech-interview.6815), 2023.
- [R1] [Digital Trends interview](https://www.digitaltrends.com/gaming/ratchet-and-clank-rift-apart-interview/), 2021. [R2] [PS5 specifications](https://blog.playstation.com/2020/03/18/unveiling-new-details-of-playstation-5-hardware-technical-specs/), 2020. [R3] [Neowin on the PC version](https://www.neowin.net/news/ratchet--clank-rift-apart-gets-directstorage-gpu-decompression-windows-10-supported-too/), 2023. Search summary only. [R4] [Push Square on hard drives](https://pushsquare.com/news/2023/07/told-you-so-ratchet-and-clank-rift-apart-really-wouldnt-have-worked-on-ps4), 2023. Search summary only.
- [Z1] [Famitsu on the CEDEC 2024 talk](https://www.famitsu.com/article/202408/15204) (Japanese). [Z2] [GNN on the same talk](https://gnn.gamer.com.tw/detail.php?sn=273565) (Chinese). Short English version at [Automaton](https://automaton-media.com/en/game-development/nintendo-made-tears-of-the-kingdom-load-seamlessly-by-predicting-when-the-player-would-jump-in-a-hole/).
- [J1] [Creating Vast Game Worlds](https://www.humus.name/Articles/Persson_CreatingVastGameWorlds.pdf), SIGGRAPH 2012. The site was down; I read an archived copy. [J2] [Student thesis done at Avalanche](https://www.diva-portal.org/smash/get/diva2:642292/FULLTEXT01.pdf). Describes the first Just Cause's ground system. [J3] [A Landscape Engine](https://history.siggraph.org/wp-content/uploads/2022/10/2015-Talks-Nilsendahl_A-Landscape-Engine-for-A-New-Generation-of-Open-World-Games.pdf), SIGGRAPH 2015.
- [G1] [PSU, quoting Sucker Punch](https://www.psu.com/news/sucker-punch-talks-super-fast-load-times-for-ghost-of-tsushima/), 2020. [Y1] [Ghost of Yotei tech deep dive](https://blog.playstation.com/2025/10/23/ghost-of-yotei-tech-deep-dive/), 2025.
- [B1] [Inven Global](https://www.invenglobal.com/articles/28837/if-you-can-see-it-in-the-distance-you-should-be-able-to-go-there-the-unspoken-narrative-of-crimson-desert) and [Gamemeca](https://www.gamemeca.com/en/view.php?gid=1783846) on the G-CON 2026 talk. [B2] [Digital Today on the same talk](https://www.digitaltoday.co.kr/en/view/128096/pearl-abyss-reveals-how-it-built-200-sq-km-open-world-for-crimson-desert). [B3] [Notebookcheck](https://www.notebookcheck.net/These-Crimson-Desert-graphics-settings-fix-the-game-s-major-issues.1255095.0.html), 2026.
- [D1] [Capcom's meshlet pipeline](https://enginearchitecture.org/downloads/REAC_2025_Capcom.pdf), REAC 2025.
- [C1] [Slashdot, quoting Ars Technica](https://games.slashdot.org/story/21/01/19/1654221/cdpr-ceo-blames-in-game-streaming-for-cyberpunks-console-problems), January 2021. [C2] [Sector notes](https://wiki.redmodding.org/cyberpunk-2077-modding/for-mod-creators-theory/files-and-what-they-do/file-formats/the-whole-world-.streamingsector), community. [C3] [eTeknix](https://eteknix.com/cdpr-cyberpunk-2077-pc-config-edit-did-nothing), December 2020. Search summary only.
- [E1] [Elden Ring map overview](https://soulsmodding.com/doku.php?id=er-refmat%3Amap-overview), community. [E2] [PC Gamer, quoting Valve](https://pcgamer.com/valve-addresses-elden-rings-steam-deck-performance-issues), 2022. [K1] [xLODGen manual](https://tes5edit.github.io/docs/16-xLODGen.html) and [K2] [DynDOLOD on terrain](https://dyndolod.info/Help/Terrain-LOD-and-Water-LOD), community.
- [H1] [Space-Efficient Content Packaging](https://www.gdcvault.com/play/1028855/Space-Efficient-Content-Packaging-for), GDC 2023. Summary only. [H2] [Burning Shores clouds](https://blog.playstation.com/?p=377555), 2023. [L1] [Gamepressure](https://www.gamepressure.com/newsroom/hogwarts-legacy-on-switch-has-numerous-tiresome-loading-screens/zb63aa), 2023.

**Worth a person's time:** the recordings of [U2], "Zen of Streaming" (Sucker
Punch, 2021) and "Building Night City" (2023) may hold the missing pool sizes.
