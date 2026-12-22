# MMORPGs and shared worlds: how the client loads the world

22 December 2026. Goes deeper than `streaming-mmos.md` on the client only.

Marks: **[dev]** the makers said it. **[src]** published source, read by me.
**[com]** community work on file formats, not confirmed by the makers.
**[ext]** only seen as a search extract. **[ours]** our sums or our opinion. Numbers in brackets like [W1] are sources, listed at the end.

## 1. Ten lines for the lead

1. **Nothing here breaks the idea outright, but one step is missing.** WoW has three steps, not two: about 1 KB per tile for the whole continent, then a middle file with ready-made land, objects and one flat picture per tile, then full detail [W1-W3]. We jump from 16 KB to full triangles. Add a middle version of about 256 KB. A row of 5 zones at 500 m/s needs 9.3 Mbit/s [ours].
2. **No client here is documented as loading by visibility alone.** They use distance first. The Second Life client uses view only to choose what to *blur* first [S1]. So: distance loads the middle version in all directions, visibility only orders the finest triangles. That fixes the fast turn and the wall corner.
3. **We ask for 5.5 times the speed of the fastest game in this family.** WoW reaches about 91 m/s on 488 m tiles: 5.3 s a tile. We have 1.1 s. Blizzard says its loading limits its speed [W5]. Full detail at 500 m/s has no precedent in this family.
4. **Order files by need, not by place.** Blizzard's 2010 split: 5% needed to start, 70% base game, 25% nicer versions [W6]. Near the player beats every fixed priority [W4]. Give each zone file the same three parts, in order.
5. **Tiny worlds are real.** Asheron's Call stored 243 bytes of land per 192-unit block and grew trees from a formula: about 16 MB of land for a 32 MB PC [A1-A3]. Ground plus placement rules may beat a 16 KB mesh for some zones.
6. **Keep two fixed queues.** RuneScape allows 20 urgent and 20 early requests at once [R1]. Early loading can then never block what is needed now.
7. **Freeing must be faster than loading.** Roblox had a report of phones dying because parts arrived faster than old ones left [B4]. Take the slot first, then ask for the data. Never the other way round.
8. **A memory rule needs a dead band.** Second Life blurred and sharpened the same textures every 4-5 s, for ever [S2]. Drop at the limit, and only add again when 10% is free, as its code does now [S1].
9. **Strangers' shaders need a stand-in named by the author.** VRChat has shader tags for this and copies the colours over [V2]. Demand one plain shared material per zone. Draw with it until the zone's own shader is ready.
10. **Limit authors by cost, measured in the build.** Second Life charges bytes per detail level times the area where that level shows [S3]. VRChat caps download *and* unpacked size and refuses the upload [V1]. Do both.

## 2. Take or avoid

| Idea | Who | Gives | Costs | When |
|---|---|---|---|---|
| Middle version per zone | WoW | Good turns | ~256 KB each | Now |
| Three parts per file, by need | WoW | Fast start | Cook work | Now |
| Urgent and early queues | RuneScape | No blocking | Small | Now |
| Reserve slot, then fetch | (Roblox bug) | No overrun | Small | Now |
| Dead band of 10% | Second Life | No flicker | Slack | Now |
| Author names a fallback | VRChat | No shader wait | Author work | Now |
| Price = bytes x area | Second Life | Fair zones | Cook check | Now |
| Work with a deadline, cancel | Dungeon Siege | Smooth | Care | Now |
| Far size classes per object | WoW | Fewer things | Fades | Now |
| Coarse hill as blocker | WoW | Cheap culling | 1 KB a zone | Later |
| Trees from a formula | Asheron | Near-zero size | Less control | Later |
| 1 MB disk files | GW2 China | Easy delete | More files | Test |
| Merged object, one draw | Roblox | Cheap far view | Server work | Later |
| Avoid: S-bend corridors | HeroEngine | Hides swap | No flying | Never |
| Avoid: free on low memory | Roblox | Less loading | Crashes | Never |
| Avoid: kick when data late | WoW | - | Angry users | Never |
| Avoid: game logic on loader | Dungeon Siege | - | Lock bugs | Never |

## 3. What it says about the leading idea

**Part 1, tiny version always loaded: confirmed, but too big a step to full.** WoW keeps 1,090 bytes of heights per tile [W2], plus placements of large buildings and models for the skyline. At that rate our 6,561 zones are 7.2 MB [ours]. Our 16 KB is generous for the horizon and poor as a near view. WoW's own middle step shows the size of the gap: a 129 x 129 plus 128 x 128 height grid is 132 KB before packing, with a tree of detail steps, low versions of objects and water, and a colour and a normal picture per tile [W1] [W3].

**Part 2, internet to disk: confirmed.** Guild Wars started from a program of about 90 KB and guessed what came next [G1]. Three warnings:
- The *index* grows with every place visited. WoW's local index costs 18 bytes an entry [W7]. Our disk index must have a fixed size too.
- Late data must never be an error. WoW players were kicked with a "streaming error" while flying, and saw bright green objects [W8].
- Blizzard did not allow early play below 1 MB/s in 2010 [W6]. We need a stated lowest line speed, and a slower top speed below it.

**Part 3, only visible triangles: the weak part.** No client in this family shows it working for *loading*. HeroEngine (used by Star Wars: The Old Republic) hides by hand-made lists of rooms, but still *loads* neighbours by range: 15% beyond the far clip distance [H1]. Use visibility for the last step only.

**Part 4, everything streams: confirmed, and hard.** Dungeon Siege had 0.4% of its content in memory at any moment [D1]. The price was that any object could vanish while another used it. Handles that may be empty, checked on every use, are a must.

**What is missing**
- The middle version (line 1) and the two queues (line 6).
- A rule for skies: HeroEngine gives each room its own light and fog, but only the *active* area's light, land textures and small plants apply [H1] [H2]. One sky at a time, blended over the border, is the shipped answer.
- A budget for the moment when old and new are both in memory. Neverness to Everness plans that moment as its own strict budget [N1].
- A price per zone, so that one author can't spend the neighbours' memory.

**Sums [ours]**, five new zones per row, 562.5 m, 500 m/s, no waste counted:

| Per zone | Per second | Line needed |
|---|---:|---:|
| 1 KB (WoW horizon) | 5 KB | 0.04 Mbit/s |
| 16 KB (our tiny version) | 73 KB | 0.6 Mbit/s |
| 256 KB (middle, proposed) | 1.2 MB | 9.3 Mbit/s |

A diagonal path needs up to twice as much.

## 4. Game by game

Numbers 1-8 are the questions in the brief. Where one is missing: not public.

### World of Warcraft
1. **Always:** one file per continent, a 17 x 17 plus 16 x 16 height grid per tile (1,090 bytes) and a 32-byte map of holes [W2] [com]. **Unit:** a tile of 533.33 yards (488 m), 16 x 16 chunks of 30 m [W1] [com]. A chunk has 145 heights, up to 4 textures, and 64 x 64 blend maps. Unpacked, one tile's blend maps can reach 3.1 MB and its heights 148 KB [ours]. So the *paint* is the heavy part, not the shape.
2. **What decides:** distance. Objects have size classes: a thing of size 1 shows to about 30 yards, 4 to 150, 25 to 300. They fade near the limit [W1] [com]. Players' own notes are the only source for these values.
3. **Pools:** not public.
4. **Late data:** missing files near the player jump the queue [W4] [com]. Players describe green models, and being disconnected [W8].
5. **Far view:** the middle file (2016) with detail steps 32, 16, 8, 4, 2. One picture per tile replaces the painted layers. For the main continents, without that picture and file, textures past about 533 yards are not drawn [W3] [com].
6. **Files:** split since 2010 into ground, texture and object files so that each can load alone [W1]. Downloads are archives of 7 to 268 MB, read in parts by range requests, with an index in 4 KB pages [W7] [com]. Files are named by their content, so versions share them. Packed blend maps halved the unpacked size of one continent (2.04 to 1.07 GB) but made the archive *bigger* (551 to 569 MB) [W1] [com]. Don't pack twice.
7. **Shaders:** not public. There is one land method for all zones, with at most four textures a chunk. That is why it has no per-zone shader problem [ours].
8. **Speed over time:** early mounts took 24 s a tile [W1]; dragonriding was "the first time" for very fast travel over open land, and the 2025 car system again met "a limit on how fast we could go since we have the dynamic loading" [W5] [dev]. A height grid per tile that hides what is behind it came in 2014 [W3].

### Guild Wars 1 and 2
- **Before the first step:** about 90 KB, sent by e-mail if you like; the rest is chosen by "predictive analysis" while you play [G1] (2004, press).
- **Cut by map.** GW2's 2015 test drew a mark on the bar: past it you may play. A new map can be put first in the queue, or you wait at its door [G2] [dev]. Zones with doors make this easy. We have no doors.
- **On disk:** one archive of 512-byte blocks, reused in place, with a 24-byte entry per file [G3] [com]. The Chinese GW2 uses thousands of 1 MB files instead [G4] [com]: closer to what suits browser storage.
- GW2 lets the player choose: no background loading, only when idle, or full speed [G2]. Memory, shaders and far view: not public.

### RuneScape and Old School RuneScape
1. **Unit:** map squares of 64 x 64 game tiles on disk; 104 x 104 tiles in memory, rebuilt when the player is 16 tiles from the edge [R2] [com]. Fixed memory by a fixed window: the oldest version of our plan.
2. **Order:** 3-byte requests, 20 urgent and 20 early in flight, replies cut into 512-byte blocks [R1] [ext]. Small blocks let an urgent file pass a long one.
3. **Size:** the archived Old School data was 29 MiB in 2013 and 131 MiB in 2024. The new game's was 24 GiB in December 2026 [R3] [com].
4. **Late or far:** the edge was visible and the rebuild was a hitch. A fan client moved the trigger from 16 to 56 tiles and the view to 184 x 184 [R4].
5. **Far view raised new problems.** Jagex found islands that looked too near and dungeons in plain sight, since nobody had expected that view. It tagged areas and put stand-in land where they were hidden [R5] [dev].
6. **Memory of the 2016 client:** about 1 GB on low, 2 GB on high [R6].
7. **Shaders:** a later patch cut their number to reduce stutter at load [R6].

### Asheron's Call (1999)
- 32 MB of RAM, 170 MB of disk, a graphics card optional [A1].
- 254 x 254 blocks [A2], 192 units a side, 9 x 9 points, each 2 bytes of type and 1 byte of height [A3] [src, reverse-engineered server, AGPL-3.0]. That is 243 bytes a block, 15.7 MB for all [ours].
- A height byte is an index into a table, not metres. The type bits also choose a *scene*: a short list of plants, placed by hashing the block's coordinates. The same tree is always in the same place, though no file lists it [A2] [A3].
- Textures came in full and half size: half for the distance [A2] [com].
- Memory pools, late data, hitches: not public.

### Dungeon Siege (2002) [D1] [dev]
The best paper in this family. Required: no loading screen, no hitch.
1. **Unit:** pieces of about 4 x 4 or 4 x 8 m, each with its own origin, joined by doors. No world coordinates are ever stored. **In memory:** a box around each hero: about 40 MB of textures, 1,000 objects, a few hundred pieces.
2. **Decides:** distance in a box, not the view. Every job has a time by which it must be done, and jobs are spread out to smooth the load.
3. **Fixed memory:** four rules. Decoration goes at once when it leaves the box (about 80% of the problem). Dropped items go after 10-15 minutes. Killed monsters are marked never to return. All else shrinks to 32 bits an object.
4. **Late:** a fast jump froze the game, so jumps were hidden behind lifts. A turn back cancels jobs under way and rolls them back.
5. **Far view:** none. The camera looks down, so the edge never shows.
6. **Failures:** unpacking zlib ate the processor time meant for waiting on disk. They held the loader near 20% of the processor. Locks shared with the main thread caused hitches at low load. One castle with 2,000 pieces, eight times the normal count, was never fixed: *count* hurts, not only bytes.

### HeroEngine: Star Wars: The Old Republic [H1] [H2] [dev, engine manual]
The game used this engine; how far it changed it is not public.
- **Two ages.** First: only one area drawn, others loaded behind an S-shaped corridor. Later: neighbours drawn together, loaded at 1.15 x the far clip distance. An area two steps away is put "on a diet": a small stub stays.
- Room visibility is ticked by hand in the editor.
- The manual advises against plain grids of areas over 256 x 256 m, because four-way corners are the worst case. At a corner we also hold four authors' shaders and skies at once.

### Second Life [src: LGPL-2.1 viewer, read December 2026] [S1]
1. **Unit:** 256 m regions; textures and meshes by ID. Meshes have four levels, each a separate range in one file [S4], so a client reads only what it needs.
2. **Decides:** pixels on screen. Out of view, a texture counts as smaller.
3. **Memory:** budget = half the card, at least 1 GB. Target = the smaller of 80% of it and 512 MB below it, never under 768 MB. Over target, a "bias" from 1 to 4 grows: unseen things blur at once, seen things only near the end. It can't measure real card use, so it doubles its own count. Disk cache: 6 GB.
4. **Late:** a blurred version first, then sharper steps [S1].
5. **Window hidden:** after 60 s (1 s if minimised) it drops nearly everything. Good for a browser tab too.
6. **Per creator:** 22,500 basic objects a region (see `streaming-mmos.md`). A mesh costs its bytes at each level x the share of the region where that level shows, against a target of 250,000 visible triangles at 16 bytes [S1] [S3]. A missing low level is charged as the higher one, which teaches authors. The price leaves textures out, so nothing stops authors from overspending on them [ours].
7. **Shaders:** none by strangers. Only fixed material types.
8. **Failure:** see line 8 above.

### Roblox [dev]
- **Three rings:** near, full objects; middle, full objects held but either form drawn; far, only merged stand-ins. The middle ring hides a slow network [B1]. That is line 1 again. Example: a car of 112 meshes and 24 textures becomes one mesh and 4 textures [B1].
- One controller sets the budget each frame from memory, load and line [B1].
- **Textures:** first a base quality for all, then sharper by importance. One scene fell from 225 to about 50 MB [B2]. The load at the start was a leading cause of crashes on weak phones; spreading it out was the fix [B2].
- Requests are re-sorted after a jump, so old ones don't block [B2].
- **Early loading** at likely respawn places and the place just left. It expires soon if unused, and is skipped on weak devices [B3].
- **Failures:** loading outran freeing on a phone with 800 MB usable [B4, user report]. In October 2026 a user reported land vanishing and returning while standing still [B5].
- **Shaders:** authors get materials, not shader code.

### VRChat [dev]
- **Avatar limits:** PC 200 MB download, 500 MB unpacked; Android 10 and 40 [V1]. Android worlds 100 MB [V3]. Ranks also count texture memory: the last rank before "very poor" ends at 150 MB on PC and 40 MB on phones [V4].
- **Defence:** the viewer replaces a heavy avatar with a stand-in, or strips the parts over the limit. Phones do this by default [V4].
- **Shaders:** on Android, avatars may use only the supplied ones; worlds may use their own [V3]. On PC they are free, and can be blocked per person [V2].
- **Failure:** worlds shipped with shaders *compiled for one platform*. Years later a converter was needed; 95.5% of 1,000 worlds worked [V5]. Store WGSL source and a version number, never only a compiled form.

### Final Fantasy XIV
Zones with loading screens. Land is a list of square plates, each its own model file, with a clip distance and an edge blend value [F1] [com, GPL-3.0 reader]. The producer says zone size was a design choice, not a PS3 memory limit [F2]. The 2010 PS3 version was late because of memory [F3]. The rest: not public.

### Lineage W, Aion 2, Throne and Liberty, Lineage 2, Lost Ark
- **Lineage W:** about 3,000 levels, against 200-300 in a usual PC game. NC found Unreal 4 too slow with so many and wrote its own "Level Segment Graph". Goal: jump anywhere in under a second [L1] [dev, ext]. No sizes given.
- **Aion 2:** free flight. NC did not use Nanite, Lumen and virtual shadow maps as they come, since memory rose; it changed them for wide views and flight [L2] [dev]. It credits seamless flight to larger memory in today's machines, not to a trick [L3].
- **Throne and Liberty, Lineage 2, Lost Ark:** client streaming not public. I found only second-hand articles, and did not use them.

### Elder Scrolls Online, Dune: Awakening, Pax Dei, Star Citizen, others
- **ESO:** land is cells named by world, x, z and kind, up to 10 layers in a file [E1] [com]. The name is *computed* from the place, so no list is needed: good for our addressing. A 2020 rebuild took the install from over 90 to about 66 GB [E2, press]. Streaming and memory: not public.
- **Dune: Awakening:** still fixing stutter from new shader sets well after launch [U1]. Building shaders on first sight is a known and lasting trap.
- **Star Citizen:** since 2018 the client holds only nearby containers, not the whole universe [C1, ext]. Before that, everything was loaded: our state today.
- **Pax Dei, New World, Black Desert, Ashes of Creation, Albion, EVE, Genshin, Where Winds Meet:** nothing reliable on the client beyond `streaming-mmos.md`.

## 5. Sources

- W1 [Tile format](https://wowdev.wiki/ADT/v18), W2 [continent file](https://wowdev.wiki/WDL/v18), W3 [world table](https://wowdev.wiki/WDT), W4 [download system](https://wowdev.wiki/TACT), all read as 2022 archive copies
- W5 [Speed interview, 2025](https://www.videogamer.com/?p=1142729); 91 m/s and its add-on source are in `streaming-mmos.md`
- W6 [Launcher questions, 2010](https://www.gosugamers.net/news/12696-faq-1mb-s-bandwidth-or-better-allows-you-to-play-before-it-s-complete)
- W7 [Archives](https://cascette-rs.readthedocs.io/en/latest/formats/archives.html), [local files](https://cascette-rs.readthedocs.io/en/latest/client/local-storage.html)
- W8 Players' reports: [1](https://us.forums.blizzard.com/en/wow/t/disconnect-streaming-errors-since-1007/1550121), [2](https://us.forums.blizzard.com/en/wow/t/cannot-run-repair-tool-to-fix-streaming-error-or-fix-green-texture-errors/1468627)
- G1 [Hands-on, about 2004](https://www.gamespot.com/articles/guild-wars-hands-on-impressions/1100-6095131/) (archive copy), G2 [GW2 streaming](https://guildwars2.com/en/news/coming-soon-beta-version-of-streaming-client), G3 [Gw.dat](https://wiki.guildwars.com/wiki/Gw.dat_file_format), G4 [Gw2.dat](https://wiki.guildwars2.com/wiki/Gw2.dat)
- R1 [Protocol](https://git.openrs2.org/openrs2/openrs2/src/branch/master/share/doc/protocol/js5.md) (page down, extract only), R2 [Map](https://runedocs.github.io/docs/functionality/map), R3 [Archived versions](https://archive.openrs2.org/caches), R4 [RuneLite 1.10.12](https://www.runelite.net/blog/show/2023-09-09-1.10.12-Release), R5 [Draw distance](https://secure.runescape.com/m=news/dev-blog--dealing-with-draw-distance), R6 [NXT client](https://runescape.wiki/w/NXT)
- A1 [Requirements](https://jeffpar.github.io/kbarchive/kb/240/Q240084), A2 [Viewer manual](https://acemulator.github.io/ACViewer), A3 ACE server source: [land](https://github.com/ACEmulator/ACE/blob/master/Source/ACE.DatLoader/FileTypes/CellLandblock.cs), [scenes](https://github.com/ACEmulator/ACE/blob/master/Source/ACE.Server/Physics/Common/Landblock.cs)
- D1 [The Continuous World of Dungeon Siege](https://web.archive.org/web/2008/http://www.drizzle.com/~scottb/gdc/continuous-world.htm), Scott Bilas, 2003
- H1 [Seamless World 2.0](https://web.archive.org/web/2013/http://hewiki.heroengine.com/wiki/Seamless_World_2.0) and [1.0](https://web.archive.org/web/2013/http://hewiki.heroengine.com/wiki/Seamless_world), H2 [Rooms](https://web.archive.org/web/2013/http://hewiki.heroengine.com/wiki/Room)
- S1 [Texture code](https://github.com/secondlife/viewer/blob/develop/indra/newview/llviewertexture.cpp), [list](https://github.com/secondlife/viewer/blob/develop/indra/newview/llviewertexturelist.cpp), [settings](https://github.com/secondlife/viewer/blob/develop/indra/newview/app_settings/settings.xml), S2 [Bias bug](https://feedback.secondlife.com/bug-reports/p/texture-pipeline-in-extrafps-still-uses-too-much-vram-and-the-bias-is-wrong), S3 [Mesh cost](https://wiki.secondlife.com/wiki/Mesh/Mesh_Streaming_Cost), S4 [Mesh file](https://wiki.secondlife.com/wiki/Mesh/Mesh_Asset_Format)
- B1 [SLIM](https://about.roblox.com/newsroom/2025/12/introducing-roblox-slim-scalable-lightweight-interactive-models), B2 [Textures](https://devforum.roblox.com/t/introducing-texture-streaming/4144855), B3 [Streaming](https://create.roblox.com/docs/workspace/streaming), B4 [Overrun](https://devforum.roblox.com/t/streaming-enabled-can-run-over-memory-management-to-crash-client/3305729), B5 [Flicker](https://devforum.roblox.com/t/macos-instance-streaming-repeatedly-unloads-and-reloads-world-geometry-causing-rhythmic-network-recv-spikes/4937872)
- V1 [Avatar size](https://creators.vrchat.com/avatars/avatar-size-limits), V2 [Shader fallback](https://creators.vrchat.com/avatars/shader-fallback-system), V3 [Android](https://creators.vrchat.com/platforms/android/quest-content-optimization), V4 [Ranks](https://creators.vrchat.com/avatars/avatar-performance-ranking-system/), V5 [Shader converter](https://unity.com/resources/vrchat-unity-6-upgrade-case-study)
- F1 [Physis](https://github.com/redstrate/Physis/blob/main/src/tera.rs), F2 [Yoshida on maps](https://mein-mmo.de/en/final-fantasy-xiv-kleinekarten315,40005), F3 [PS3 delay](https://www.engadget.com/2010/08/25/final-fantasy-xiv-delay-on-ps3-chalked-up-to-memory/) [ext]
- L1 [NC on Lineage W](https://about.ncsoft.com/en/news/article/techstandard-1-230414), L2 [Aion 2](https://automaton-media.com/articles/interviewsjp/aion2-20261014-473244/), L3 [Aion 2, July](https://www.gamespark.jp/article/2026/07/07/168939.html)
- E1 [ESO land](https://en.uesp.net/wiki/ESO_Mod:Land_Data_Format), E2 [Size](https://mein-mmo.de/en/eso-is-over-25-gb-lighter-after-the-patch-is-the-mmorpg-now-running-better,474422) [ext]
- U1 [Dune fix](https://twistedvoxel.com/dune-awakening-hotfix-1-4-10-1-improves-performance-and-fixes-building-issues/), C1 [Star Citizen 3.3](https://www.neowin.net/news/star-citizen-alpha-330-now-live-rolls-out-object-container-streaming-for-major-fps-gains) [ext], N1 [Neverness to Everness](https://www.invenglobal.com/articles/25007/how-neverness-to-everness-mastered-high-density-open-world-and-pcmobile-optimization)
