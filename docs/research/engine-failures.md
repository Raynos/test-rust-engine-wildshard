# Why the current engine cannot go zone to zone and back to the road

Written 2026-12-22 from the code and documents only. Nothing was run, and the
live service was not touched.

**Short paths.** `ENG/` is `/Users/raynos/projects/games/wildshard/engine/`,
read at commit `a6e3aa59c` (2026-12-21, v0.1.159). `META/` is
`/Users/raynos/projects/games/project-wildshard-meta/`, read at `417db3ea5`.
`ARCH/` is `META/project/archive/`. `EVID/` is `META/project/evidence/`.
`JRNL/` is `ENG/project/journal/`. `GRID/` is `ENG/src/client/game/grid/`.
`SEAM/` is `META/docs/plans-adam/support/seamless-traversal/`.

**Kinds of claim.** *Measured* means a recorded number from a run. *Code* means
I read it in the source. *Modelled* means the project's own formula produced it
(their phone estimate, EM11, is about ±15%). *Inference* is mine.

**Units.** Kernel lines are quoted in KB as logged. 1,572,864 KB is 1,536 MiB.

## The answer in one page

1. **One zone nearly fills a phone.** Pine Hollow is modelled at 1.33 GB in play
   and 1.45 GB while loading. An iPhone 13 page has a 1.5 GB limit, and an
   iPhone 17 Pro page dies near 2.1 GB. Two big zones do not fit.
2. **Most of that is overhead.** In one heavy zone of about 1,200 MB, only about
   215 MB was data the engine asked for. The rest is JavaScript heap, browser
   and driver overhead, code and garbage.
3. **Entering a zone restarts the whole game inside the same browser process.**
   The old world is torn down and a full boot runs again. On an iPhone 13, a
   second Driftwood boot in the same process was killed 8 times out of 11. That
   test reloaded the page. Zone entry keeps the page, and I found no phone test
   of it, so this is the leading suspect and not a proven cause.
4. **The road is the heaviest place.** The home zone never leaves memory, and the
   next zone is built in full beside it: 718 MB inside Driftwood, 1.26 GB on the
   road.
5. **Every entry is a cold start.** Pine took 21 to 28 s on an iPhone 13 and
   56 s in CI. Many separate failures sit on that path.
6. **The tests never repeated what a player does on a phone.** The memory gate
   boots single zones. I found no real-phone run of zone, road, second zone and
   back.

## 1. The life of a zone crossing today

The world is a grid of 500 m zones, 562.5 m apart, with a 62.5 m road between.
One zone is "home": you can leave it and return freely. Every other zone is
walled, with a gate at each of its four road entrances.

### 1.1 Leaving home for the road

| Step | What happens | Where (code) |
|---|---|---|
| 1 | Page marks the zone as left | `GRID/session.ts:1312-1318` |
| 2 | Home stays whole, any distance | `GRID/liveSession.ts:241` |
| 3 | A just-left zone may be kept | `GRID/live.ts:443-447` |
| 4 | The next zone starts building | `GRID/live.ts:506-528` |
| 5 | Unneeded zones retire in steps | `GRID/live.ts:584-641` |

- **Nothing large is freed on leaving home.** `HOME_KEEP_METRES` is infinite.
- **Step 4 builds the neighbour's whole world**, through the same path as an
  entry, once your speed and its estimated load time say it should start.
- *Measured* on Driftwood (`JRNL/2026-11-23-j500-road-worlds.md:46-52`): 718 MB
  inside, 1.26 GB on the road, 1.26 GB with Nalati built ahead, 813 MB back
  inside. This is the page's own accounting, not a phone kernel reading.
- The same journal records frame gaps of 507 ms (walking back into Driftwood)
  and 423 ms (warming up the road display).

### 1.2 Entering another zone through its gate

| Step | What happens | Where (code) |
|---|---|---|
| 1 | Stand in the 10 m gate pocket | `zoneWalls.ts:14,68` |
| 2 | A 5 s count runs | `GRID/session.ts:1340-1350` |
| 3 | Full loading screen goes up | `GRID/pageEntry.ts:217` |
| 4 | Server freezes your body | `roadRoom.ts:37,209` |
| 5 | Old level is unloaded | `entry.ts:623` |
| 6 | Idle caches are dropped | `entry.ts:629-631` |
| 7 | Renderer disposed, context kept | `entry.ts:633` |
| 8 | The whole boot runs again | `entry.ts:653` |
| 9 | You land 14 m inside | `zoneWalls.ts:55` |

Files: `ENG/src/shared/game/grid/zoneWalls.ts` and `gateCount.ts:8`;
`ENG/src/server/host/dedicated/roadRoom.ts`; `ENG/src/client/app/entry.ts`;
renderer disposal is `ENG/src/client/engine/core/Game.ts:2015-2031`.

- **Fetched.** Nothing of the target is read in advance on this path
  (`GRID/pageEntry.ts:212-216`). Files already cached on the device are reused.
- **Parsed and built.** Everything again: scene, physics world, materials, HUD,
  weapons.
- **Uploaded.** All geometry and textures again. Every shader program is deleted
  (`program.destroy()` in `Game.ts`) and linked again.
- **Freed.** What each owner releases, plus whatever the garbage collector gets
  to. The final sweep in `Game.dispose` disposes geometry only. Textures and
  materials depend on each owner's scope or cache doing its job.
- **If teardown throws**, the page falls back to a fresh page
  (`entry.ts:646-651`).
- **The neighbour built on the road looks wasted.** `bufferAt` exempts only the
  home zone (`zoneWalls.ts:68-77`), so a neighbour that is already built still
  goes through the gate and the full restart. *Code reading; I did not watch it
  happen.*

### 1.3 Sizes

Whole zone on the wire, and modelled phone memory (upper bound):

| Zone | Phone | Desktop | Play | Loading |
|---|---:|---:|---:|---:|
| Pine Hollow | 79.9 MB | 94.5 MB | 1,332 MB | 1,454 MB |
| Nine Dragon | 34.4 MB | 47.0 MB | 909 MB | 1,066 MB |
| Nalati | 62.9 MB | 95.3 MB | 885 MB | 936 MB |
| Driftwood | 25.4 MB | 37.6 MB | 850 MB | 904 MB |
| Sky Reach | 49.8 MB | 45.5 MB | 726 MB | 808 MB |
| Signal Dunes | - | - | 653 MB | 722 MB |
| Brasscap Mesa | - | - | 571 MB | 626 MB |
| Open plots | 2-9 MB | 2-9 MB | 431-594 | 492-690 |

A dash means I did not collect it. Wire sizes are from
`SEAM/appendix-a-data-and-budgets.md` (12-01). Memory is from
`ENG/budgets/baselines.json`, keys `memory/playing/*` and `memory/loading/*`,
taken 2026-11-26 at `f324b78c`. Zones have shipped newer content since.

### 1.4 Times (all measured)

| What | Time |
|---|---:|
| Driftwood to Nalati, staging, desktop, cold | 5 + ~30 s |
| Title to Driftwood, same rig | ~39 s |
| Pine first boot, CI | 56.0 s |
| Pine return boot, CI | 32.9 s |
| Pine boot, iPhone 13 | 21-28 s |
| Nalati to play, staging v0.1.139 | 28 s |
| Worst count to control, 25-zone preview tour | 33.3 s |

- The staging rig was headless with software graphics, so its times lean slow
  (`SEAM/survey.md`).
- CI: `baselines.json`, `boot/hosted/pine-hollow`. Of the 56.0 s, download was
  8.7 s and **load was 46.0 s**. On return, download was 0.5 s and load 31.5 s.
  On a good link the network is not the main cost.
- iPhone 13: `EVID/iphone13-real-test/2026-11-22-iphone13-report.md` and
  `device-2026-11-19.md`. v0.1.139: `JRNL/2026-12-10-release-v0.1.139.md`.
  Tour: `ARCH/ZONE-ENTRY-PLAN.md` rows ZE12, ZE13.
- The Driftwood boot split as: app modules 5.3 s, weapons and HUD 7.1, assembly
  2.3, home region 7.8, shaders 5.3 (227 materials, 118 programs), first frame
  4.8. Much of that is engine start-up, not zone data.
- A current alarm says Pine's first boot has a 93.1 s median, over its 90 s hard
  cap (`META/docs/LIVE.md`, Alarms).

## 2. Every cause found

### 2.1 Memory and crashes

**M1. One zone nearly fills the phone. Not fixed.**
- *Measured, iPhone 13:* the page limit is 1,536 MiB. Plain memory was killed at
  1,573,361 and 1,582,209 KB. Texture-heavy test pages lasted to about 2.1 GB
  (`EVID/iphone13-real-test/device-2026-11-19.md`, "IP7 kill line, measured").
- *Recorded, iPhone 17 Pro:* killed near 2,147 MB (decision J445,
  `ARCH/MULTI-REPO-SAGA/decisions/J401-J450.md:57`).
- *Page accounting:* with Driftwood and Nalati both held, their simulations were
  284 MB and 197 MB on a base of about 540 MB. The tour peaked at 969 to
  1,284 MB. The row calls this "structural"
  (`ARCH/GRID-CROSSING-2-PLAN.md` GC13).
- *Modelled:* the empty Template zone alone predicted 848 MB
  (`ARCH/ENGINE-MEMORY-PLAN.md:25`).
- *Extrapolated with the project's formula:* Driftwood plus Nalati about
  1.40 GB, Pine plus Nalati about 1.89 GB.

**M2. Overhead is about five times the data. Partly fixed.**
Source: `EVID/engine-memory/first-principles-2026-11-18.md`.
- *Measured:* of about 1,200 MB in a heavy zone, about 215 MB is bytes the
  engine asked for.
- About 430 MB is WebKit heap space holding no live object. Only 150 to 160 MB
  of live objects sit in it. It follows the boot's peak and does not shrink.
- Code costs about 110 to 160 MB, because page and worker each load it (partly
  inferred by that study).
- Scene data arrives as text: 27,475 object positions at 230 bytes each.
  Re-checking data the build had already checked made about 350 MB of temporary
  memory. Building shader text made about 140 MB.
- Many cuts landed. Twelve hours of cutting bought about 100 MB, and cuts that
  fought three.js were reverted.

**M3. A second boot in one browser process gets killed. Fixed for page changes,
not for zone entry.**

*Measured* on an iPhone 13, Driftwood then Driftwood, same process both times:

| Test | Killed | Held |
|---|---:|---:|
| Return through a blank page, 11-21 | 4 | 0 |
| Straight from game page to game page | 3 | 0 |
| Return where iOS reused the process | 1 | 3 |
| Return forced into a new process | 0 | 7 |

- Kills came at 1,572,865 to 2,059,458 KB, usually 7 to 15 s after control. The
  cold boots that reached control held.
- Sources, all in `EVID/iphone13-driftwood/`:
  `dw12d-warm-return-2026-11-21.md`, `dw12e-coop-warm-return-2026-11-22.md`,
  `dw12e-leave-page-2026-11-22.md`. A second Nine boot died the same way
  (`device-2026-11-19.md`).
- The fix forces a new process through a `/leave` page. The same document lists
  what is **still in one process**: `location.reload()` sites, a player's own
  reload, "and ZE10d2's same-page zone entry".
- *Code:* same-page entry is what staging and play use (`entry.ts:655-657`).
- Desktop WebKit does not reproduce the kill, so desktop tests cannot see it.
- *Inference:* this is the best single explanation for the reported crashes. It
  is not proven. The killed tests replaced the page's document, while zone entry
  keeps the document and tears the game down in code.

**M4. The road holds home, the neighbour, the road and the far views. Accepted.**
- Numbers are in 1.1. Beside Sky Reach the road read 1.45 GB
  (`ARCH/QA-FEEDBACK-2026-11-23-b.md` row 17).
- The road itself is cheap. *Measured, desktop, 11-15:* 609 MB in Driftwood and
  633 MB on the road with home still held (`ARCH/ZONE-ENTRY-PLAN.md` ZE21). The
  jump came with J500, which draws whole zones from the road.
- The keep limit was raised from 1.0 to 1.5 GB because "on a phone one zone alone
  plays 1.18 GB" (`GRID/liveSession.ts:246-251`). That is also about where an
  iPhone 13 kills the page. A build that does not fit waits for the gate.

**M5. Garbage from each zone built. Improved; not checked on a phone.**
- *Measured, desktop WebKit on a Mac:* the footprint climbed from 0.98 to
  2.53 GB by the third zone passed on the road. No old zone was still held; it
  was uncollected upload arrays (same file, row 17). Releasing arrays at upload
  and nudging the collector brought the peak to 1.11-1.27 GB
  (`JRNL/2026-11-23-free-at-upload.md`).
- *Measured, iOS Simulator:* the same walk peaked at 0.86 and 0.93 GB, because
  iOS collected each zone's garbage (row 17b). So the desktop figure overstated
  the phone. That walk passed zones; it did not enter them.
- WebKit offers pages no "collect now". The code reserves memory as a hint
  (`ENG/src/client/engine/render/memorySaver.ts`).

**M6. Garbage while walking. Partly fixed.**
- *Measured:* Nine fell from 15.1 to 7.3 MB/s, Pine only from 18.3 to 16.6 MB/s
  (`EVID/engine-memory/walk-2026-11-18.md`). The goal was under 2 on Nine.
- When no collection ran in a 60 s walk, memory rose 240 to 350 MB on Nine, and
  one collection returned it (`walk-peak-2026-11-18.md`, same folder). A music
  fix cut that to 102-144 MB. Much of the rest is three.js's draw path.

**M7. Nine crashed Jake's iPhone 17 Pro at boot. Fixed.**
- *Recorded:* about 2.06 GB on staging v0.1.36. Causes: 106.5 MB of download
  parts held until control, processor copies of geometry, and about 990 MB of
  graphics overhead from a vertex-order rule
  (`ARCH/2026-11-17-codex-qa-mini-PLAN.md` row 19;
  `EVID/engine-memory/nine-native-2026-11-17.md`).
- Nine is now modelled at 1,066 MB loading. No repeat found.

**M8. Roads generated on the player's device. Fixed.**
- *Measured, staging v0.1.36:* 1.15 GB when ready, 1.81 GB 6.6 s later
  (`JRNL/2026-11-17-sb38-iphone-memory.md`). Roads are now prepared in advance
  (`JRNL/2026-11-30-page-road-cooked-only.md`).

**M9. Leaks through kept references. Fixed; checked on desktop only.**
- *Measured:* counted memory grew 18.6% over ten crossings, and 4.1% after the
  fixes. Five things held old worlds: a cancel handle, a closed zone's tile
  driver, a card, a product's book and a retired score
  (`JRNL/2026-11-17-grid-cache-caps.md`).
- Later, ten same-page entries on desktop showed no growth (J421). An earlier
  32-crossing desktop soak was also flat, at 1,313 to 1,317 MB (GC14).
- So a slow leak is **not** well supported as the main cause today.
- *Inference on the risk:* a plain search finds about 249 module-level maps and
  sets in client and shared code. Any of them can outlive a zone.

**M10. Caches that outlived the renderer. Fixed after three attempts.**
- Nalati failed to load after travel: "Compressed texture Image_0 has no mipmaps
  and is not resident on this renderer"
  (`JRNL/2026-11-30-retired-chain-renderer-swap.md`;
  `ARCH/2026-11-30-opus-qa-PLAN.md` row 7). A five-crossing tour then passed.

**M11. iOS drops the graphics context on an app switch. Handled by a reload.**
- Processor copies were deleted to save memory, so nothing is left to upload
  again. The page reloads, retries once, then shows an error
  (`ENG/src/client/engine/core/GpuRecovery.ts:5-35`; `memorySaver.ts:1-19`).

**M12. The project cannot read real page memory on a phone.**
- The in-game reading said 1.57-1.69 GB where the Simulator measured 0.86-0.93
  (row 17b). The inspector used for measuring kept every fetched byte itself
  (`EVID/engine-memory/inspector-retention-2026-11-17.md`). The tool tried on
  iOS 18.6.2 could not read page memory (`device-2026-11-19.md`).

**Not a cause:** physics worlds, at 1.7 to 7.2 MB each (first-principles).

### 2.2 Failed and wrong loads after a crossing

All were ordinary bugs, and all are recorded as fixed. Files are in `JRNL/`.

| Bug | Record |
|---|---|
| World drew transparent | `2026-11-19-j451-transparent-zone-entry.md` |
| Entry hung under a card | `2026-11-19-zone-entry-dead-card.md` |
| Nalati error, 0 draws | `2026-11-17-zone-entry-zone2.md` |
| Sky Reach exit undone | `2026-11-19-far-reach-grid-return.md` |
| "Discovery answered 404" | `2026-12-11-page-entry.md` |

- The transparent world is typical. A shared full-screen triangle was released
  with the old renderer, and the new one drew nothing. It cannot happen if the
  renderer is never replaced.
- The 404 cost 2 of 5 staging entries, because of a 3 s deadline.
- **Not explained:** a black world on Jake's iPhone 17 Pro on 11-18, never
  reproduced. A watcher now shows an error card
  (`ENG/src/client/engine/core/worldWatch.ts:1-16`).
- **Not explained:** Brasscap hung for 8 minutes on one try under machine load
  (`JRNL/2026-12-15-ha24-zone-walks-staging.md`). That walk passed 25 of 25
  zones, but entered each with storage wiped, not zone to zone.

### 2.3 Long loads

**L1. The whole zone downloads before play.** This is a decision (J546: "nothing
streams in after PLAY"). On a slow link the wait is the download. Pine's 73 MB
held up staging v0.1.142 three times (`JRNL/2026-12-12-engine-v0-1-143.md`;
`2026-12-11-pine-discovery.md`).

**L2. The same bytes fetched again and again. Fixed.**
- One 9.17 MB part was fetched about 40 times: 409 MB for a 94.7 MB zone
  (`JRNL/2026-12-11-page-entry.md:34-39`).
- Four neighbours were each refetched about 52 times per route
  (`JRNL/2026-11-20-near-reload-churn.md`).
- In an offline test, the road minimap asked every zone for its data: about 1,800
  reads (`ARCH/ZONE-ENTRY-PLAN.md` ZE14).

**L3. "Terrain seams, 0 batches" for 20 to 60 s. Fixed 12-11, not re-proven.**
Two workers' 30 s deadlines ran while their scripts queued behind the download
(engine commit `58b526d93`).

**L4. One texture upload per frame. Fixed.** Pine's 180 uploads each waited a
frame: 16.4 s became 7.8 s (`JRNL/2026-11-16-pine-load-uploads.md`).

**L5. Preparation work. Reduced, not removed.** In the old seamless code,
creating Nalati took 7.1 to 12.1 s, mostly waiting on bytes and decoding. Long
main-thread tasks came to only 0 to 0.9 s (`ARCH/grid-crossing/STAGES.md`).
Pine's boot, with the processor slowed 4x, keeps the main thread busy 13.8 of
16.2 s, and no single function takes over 0.4 s
(`ARCH/2026-11-28-opus-play-in-30s-PLAN.md` TP14). *Inference:* no hot spot is
left to fix. The total amount of work is the problem.

### 2.4 Hitches

**H1. Shader compiling. Mostly fixed.** First visits had 133 to 650 ms frames and
stops up to 1,010 ms on walking back into Pine (`ARCH/ZONE-ENTRY-PLAN.md:215`).
Keeping the old programs alive fixed most of it. Later, 55 to 70 near-duplicate
programs were found being linked, with compile frames of 1.1 to 1.4 s
(`JRNL/2026-11-21-program-reuse.md`). Jake's phone in Low Power mode spent 11.4 s
on shaders (`JRNL/2026-11-18-real-gpu-wide-first-frame.md`). A zone needs 32 to
123 programs.

**H2. Freeing a zone. Fixed by slicing.** One zone's disposal held a frame for
206 ms (`GRID/liveSession.ts:253-256`). The slices then starved, and retirement
took 31 to 35 s while holding memory (`GRID/live.ts:616-618`). It now has its own
slice per frame.

**H3. Road frames with two zones.** 507 and 423 ms gaps (1.1). I found no later
number.

## 3. Why seamless crossing was built and then dropped

- **Asked for, 11-09 to 11-13** (J214, J320, J322): crossing as smooth as walking
  inside a zone. Jake: "There should never be any walls."
- **Built, 11-12 to 11-15.** It pre-built the next zone before the border, then
  switched which zone was active.
- **It was usually fast but not reliable.** *Measured* on 11-13 (GC3): in
  phone-profile WebKit, 52 of 56 crossings reached control, with a 103 ms median
  wait. But 13 were held at a loading wall for 0.1 to 7.6 s. Desktop Chromium
  managed 48 of 53, held for up to 12.2 s. A later soak still held 13.4 s once.
- **Memory passed the 1.0 GB target** with two zones held (M1).
- **It was improving.** A staging walk on 11-14 crossed into Nalati in 0.47 s,
  with a 367 ms worst frame (GC6). About 9 s of preparation on the road was still
  not cut.
- **Dropped 11-15 (J352).** Jake: "Continuous grid crossing is too fucking hard."
  And: "It's a very temporary thing. We're going to come back to this problem."
- **Deleted, not parked (J353).** One implementation, no switch.
- **Confirmed 11-18 (J421):** a fresh game per entry. The evidence was ten entries
  in a row with no growth, taken three days before M3 was measured on a phone.
- **Half returned 11-23 (J500).** Jake called the swap from stand-in to full zone
  "a very jarring and shitty experience". The road began holding two whole zones,
  but the gate still restarts the game. *Inference:* today's design pays the
  memory of seamless crossing and the loading screen of zone entry.

Sources: `SEAM/appendix-b-history.md`; `ARCH/GRID-CROSSING-2-PLAN.md`;
`ARCH/ZONE-ENTRY-PLAN.md:23-60`; `ARCH/MULTI-REPO-SAGA/decisions/`.

*Inference on the root reason:* the unit of loading was a whole zone, with its own
simulation, materials and shaders. That was often too much work to finish before
the border, and two units did not fit the memory target.

## 4. The far view of other zones

### 4.1 What it is and costs

| Tier | Limit | Cost |
|---|---|---|
| Near stand-in | nearest 4 zones on phone | ~34 MB |
| Far stand-in | all zones, to ~5.6 km | ≤2 MB each |
| Flat picture | past 2,000 m | in the above |
| Haze | 600-4,500 m, at most 35% | none stated |

- *Code:* `GRID/nearPlaceholderPlan.ts:4-7`, `GRID/farImpostorView.ts:23`,
  `ENG/src/shared/game/grid/farProxy.ts:33` and its `FAR_RING`.
- A far stand-in is at most a 1 MB file and 8,000 triangles, and about 0.15 to
  0.17 MB on the wire (`SEAM/appendix-a-data-and-budgets.md`).
- *Desktop, 11-15:* about 45 MB for near stand-ins of all 25 zones, and 14 MB for
  all far views (the 14 is the cost model's figure)
  (`ARCH/ZONE-ENTRY-PLAN.md` ZE21).
- **Drawing every zone near held 2.1 GB of renderer memory** on the phone tier in
  an earlier version (`nearPlaceholderPlan.ts:4-5`). That is why the phone limit
  is four. The comment does not say how much of the 2.1 GB was the stand-ins.

As shipped, the far view is cheap. It is not the memory problem.

### 4.2 Why it was called bad

- The stand-ins were flat ground slabs without landmarks. Close up they read as a
  brown wedge or grey wall, then popped to the full zone.
- Jake: "dont look great" (11-23); "they look like dogshit right now" (11-24,
  J509). It was then parked (`ARCH/QA-FEEDBACK-2026-11-23-b.md` rows 9, 17, 21;
  `META/docs/plans-jake/parked/2026-11-06-opus-november-ideas-PLAN.md:22`).
- *Inference:* a separate, hand-budgeted model cannot match the zone it stands
  for. There was no middle step between a small stand-in and the whole zone.

## 5. Inherent to the approach, or ordinary bugs

**Inherent.** These return however careful the work, unless the design changes.

| Property | Causes it drives |
|---|---|
| Garbage-collected heap that never compacts | M2, M3, M5, M6 |
| The zone is the unit of load and free | M1, M4, L1, L5 |
| Game and renderer rebuilt on every entry | M3, M10, L5, H1 |
| Pack, materials and shaders per zone | M1, H1 |
| three.js object graphs and shader strings | M2, M6, H1 |
| Same code loaded in page and worker | M2 |
| Browser and driver overhead | M1, M2 |
| Far view is a different model | section 4.2 |

**A new engine does not escape browser and driver overhead.** The project's own
estimate for a clean WebAssembly engine was 420 to 480 MB, of which about 195 MB
is the bare browser (first-principles). Also, WebAssembly memory can grow but not
shrink, so a peak inside it is just as permanent. That last point is general
knowledge, not from these documents.

**Ordinary bugs.** M7, M8, M9, M10, the table in 2.2, L2, L3, L4 and H2. Each had
a specific fix. *Inference:* there were so many partly because every entry re-ran
the whole boot, so shared objects had to survive a change of renderer.

**Process failures.** Desktop tests stood in for phones (M3). The memory gate
measures one zone at a time (from its keys in `baselines.json`). Estimates
disagreed with readings (M12).

## 6. Rules for the new engine

Numbers marked † are my proposals, not measured limits.

1. **Start once.** One engine, one graphics device and one renderer for the whole
   visit. Crossing never rebuilds them. *(M3, M10, L5, transparent world)*
2. **The tile is the unit, not the zone.** Load and free small tiles by distance.
   No "current zone" owns memory. *(M1, M4, L1)*
3. **Fixed pools, sized at start.** Geometry, textures and entities live in pools
   that are reused in place. When a pool is full, detail drops. Memory does not
   grow after start. *(M2, M5, WebAssembly growth)*
4. **Budget the worst place, not one zone.** Test at a road corner with four zones
   in view. Target 700 MB† of page memory, never above 1.0 GB†, on a phone with a
   1.5 GB limit. *(M1, M4)*
5. **Refuse oversized content when it is built,** using the bytes the pools will
   really use, not a formula. *(M1, M12)*
6. **No parsing at run time.** Files are laid out ready to copy to the graphics
   card. No JSON, no re-checking, no road building on the device. *(M2, M8, L5)*
7. **One small shader set for all zones, compiled at start.** Zones supply data
   and textures, never shaders. *(H1, M2)*
8. **Share materials, textures and props across zones,** stored once by content.
   *(M1, L2)*
9. **The far view is the same data at lower detail.** One chain from horizon to
   feet, with no separate stand-in and no swap. *(section 4.2)*
10. **Every streaming job has a per-frame limit** in time and bytes, for loading
    and freeing alike, and freeing can never be starved. *(H2, H3, L4)*
11. **No per-frame memory allocation,** in Rust or in the JavaScript shell. Keep
    the shell tiny and load code once. *(M6, M2)*
12. **Each file is fetched once.** One queue owns every request, with cancel,
    retry and progress. A late file lowers detail and never blocks play.
    *(L1, L2, L3, the 404 deadline)*
13. **Everything on the graphics card can be rebuilt** from the device's cache
    without a page reload. *(M11)*
14. **One owner per resource, checked after every crossing.** Counts of tiles,
    textures and buffers must return to the same numbers. *(M9)*
15. **The gate is a tour on a real iPhone 13:** ten zones and back to the road,
    twice, watching the kernel log for kills. Run it from the first week. Fail on
    any kill, or on growth between laps. *(M3, M12)*
16. **If a full restart is ever needed, take a new browser process.** *(M3)*

Rules 1, 2, 3 and 15 matter most.

## 7. What I could not verify

- **The exact crash Jake sees now.** I found no December record of it. I did not
  read Sentry or any live data. Sentry's quota was spent on 11-23 and it dropped
  errors for the rest of November (`ARCH/2026-11-30-opus-qa-PLAN.md` row 3).
- **Whether same-page zone entry is killed on a phone.** I found no real-phone run
  of it. M3 is a close relative, not the same test.
- **Which device the report is about.** A 17 Pro has a higher limit than a 13, so
  the main cause may differ between them.
- **What staging runs today.** `META/docs/LIVE.md` was last checked 12-04 and says
  v0.1.122. Later journals mention v0.1.139 and up. I read the code at v0.1.159.
- **Current memory per zone.** The baselines are from 11-26 and are modelled.
- **Two-zone totals** in M1 are extrapolated.
- **That the neighbour built on the road is discarded at the gate.** Code reading
  only.
- **Whether fixes held** where only the fixing lane's own test exists: M5, M8, M9,
  L3 and H2.
- **Whether the two-zone road (J500) was checked on a phone.** Row 17b says it was
  not checked on Jake's iPhone, and I found no later check.
- **The black world of 11-18.** Never reproduced by anyone.
- **Some history figures** (section 3, H1, M8) come from plan rows and journals
  that cite raw files since deleted, so I could not check them at the source.
