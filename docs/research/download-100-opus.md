# A visitor downloads 100 MB, not 700

2026-12-22. **[m]** measured on the real files, **[r]** reckoned from measured numbers, **[g]** guessed.
MB are millions of bytes. "Flight" is the brief's: 5 km out from the village at 100 m/s, 60 m up, and back.
"New form" is the file form being built, with the coder of [small-disk-opus.md](small-disk-opus.md).

## 1. The answer

1. **One visitor: about 115 to 125 MB is in reach without touching a zone** [r], against 489 today. 100
   isn't proven. The new form halves the flight's shapes, from 416 to 189 MB. The rest comes from
   **where the zones stand**: today all ten kinds are mixed evenly, so every flight passes close to
   all ten. With the four heaviest kinds 1.5 km off the first route, the shapes are 83 to 95 MB.
2. **All ten complete: about 265 to 290 MB, not 100** (small-disk-opus.md). I found no way to make the
   shapes coarser that passes "looks as today". Below that, the authors have to build with less.
3. **I was wrong about the factor 4.** I had compared one step with the triangle rule of the next. From
   500 m, Sky Reach and Nalati stand at 1.1 times the cook's own rule. Further out Nalati stays at 1.1 to
   1.5, and Sky Reach rises to 1.7 from 1 km and 3.4 from 2 km [m].
4. **Two of my three trials failed**: copies in the file, and fewer far triangles. Section 4 has the
   numbers, so that nobody has to try them again.

**What 86 MB for one place means:** that is shapes only. With textures (16), solid shapes near the player
(3) and the fronts of ten zone files (11) it is **about 115 MB** [r], or 105 with the small losses of
small-disk-opus.md, steps 4 and 6.

**Before one can fly:** 9 MB of shapes at 2 m of error and coarser for all ten kinds, plus the fronts:
about 20 MB [r]. That keeps the limit of 25, not the aim of 10. For the aim, the fronts have to come zone by zone.

## 2. A: why so heavy?

Ten zones as cooked today, 529 MB of shapes [m]. A studio's figure is what I would give the same thing [g].

| Zone | MB | Source triangles | Stored |
| --- | ---: | ---: | ---: |
| Sky Reach | 118.9 | 2.21 M | 5.49 M |
| Driftwood | 75.8 | 1.80 M | 3.86 M |
| Brasscap | 74.2 | 1.90 M | 3.54 M |
| Cratefall | 67.3 | 1.38 M | 3.68 M |
| Signal Dunes | 59.3 | 2.29 M | 4.30 M |
| Nalati | 45.5 | 1.23 M | 3.16 M |
| Mossgate | 32.6 | 0.88 M | 2.15 M |
| Village | 31.5 | 0.97 M | 2.19 M |
| Pine Hollow | 19.1 | 0.46 M | 1.55 M |
| Glowfen | 4.5 | 0.19 M | 0.58 M |

**The heaviest things.** MB in today's files; "k" is thousand source triangles; "n meshes" is how many
differ. All [m] but the last column.

| Zone: thing | MB | Source | Studio [g] |
| --- | ---: | --- | ---: |
| Driftwood: ground and edge of the deep | 24.6 | 414k, 36 meshes | 60k |
| Brasscap: props | 18.5 | 397k, 177 meshes | 100k |
| Brasscap: small props | 18.1 | 453k, 2814 meshes | 60k |
| Brasscap: land | 16.7 | 583k, 255 meshes | 150k |
| Nalati: cliffs | 15.1 | 209k, 70 meshes, 968 copies | 60k |
| Village: ground | 12.2 | 524k, 1 mesh | 150k |
| Nalati: camp | 10.5 | 592k, 13 meshes | 100k |
| Brasscap: mine props | 10.1 | 267k, 449 meshes | 60k |
| Sky Reach: small metal | 9.9 | 315k, 112 meshes | 40k |
| Signal Dunes: sand | 9.6 | 316k, 1 mesh | 100k |
| Sky Reach: small wood | 9.6 | 267k, 102 meshes | 40k |
| Sky Reach: trees | 9.3 | 38k, 54 meshes, 477 copies | 15k |
| Sky Reach: islands | 9.1 | 257k, 89 meshes | 120k |

**The next seven or so of each zone,** in MB [m]:

- **Sky Reach** (`src/leave.ts` parts the small things, `src/room` builds them): small foliage 6.6, world
  copies 6.4, the garden under Old Mossback 5.9, grass 5.5 (3.6 of it placements), wood 4.4, ledges 4.3.
- **Driftwood** (`src/convert.ts`): small buildings and props 6.9, deep buildings, lifts and lines 4.6,
  buildings 4.5, sea ground 4.3, ground 2.8, cliff rocks 2.8, small ground 2.6, roots 1.6, peak rocks 1.6.
- **Brasscap** (`src/convert.ts`): grass 2.4, road ring 2.1, stones 1.0, deep mine 0.8, canyon mouth 0.5, edge 0.5.
- **Cratefall** (`src/convert.ts`): land 4.6, freestone 2.6, small metal 2.5, flat 2.3, metal 2.2, things
  1 to 4 6.7, rock 1.9, small flat 1.5, small freestone 1.5.
- **Signal Dunes** (`src/land.ts`, `src/convert.ts`): four date groves 1.5 to 2.0 each, fulgurite 1.9,
  wild rocks 1.7, wooden props 1.5, the mesa 1.4, camel 1.4.
- **Nalati** (`src/convert.ts`): valley 6.4, props 5.0, barrow 1.8, leaves 1.4, road ring 1.2, wood 0.9, horse 0.7, crag 0.5.
- **Village** (`zone.ts`): eight kinds of leaves 0.5 to 1.1 each, 7.0 together; road ring 1.1.
- **Mossgate** (`src/convert.ts`): land 6.6, small things of the hollow 4.0, small dressing 3.8,
  dressing 3.1, road stones 1.9, giant 1.7, boulders 1.5, hollow 1.5, road ring 1.0, landmarks 1.0.
- **Pine Hollow** (`zone.ts`, `src/forest.ts`): forest floor 3.9, road ring 1.0, giant tree's wood 0.6, then all under 0.4.
- **Glowfen** (`zone.ts`): ground 2.3, road ring 0.8, then all under 0.2.

**What is waste, plainly:**

- **Small loose things with a shape of their own.** Bolts, rails, planks and crates: 566,000 pieces with 5.6
  of the 13.3 M source triangles are copies of one another, up to turning and stretching [m].
- **They can't get simpler, so they stay.** A box of 12 triangles stays whole until it is too small to
  see. So **134 of the flight's 201 MB at the 1/2 m step are authors' own triangles** that no
  finer step could reduce [m]. This is the largest single item of the download.
- **Ground cut finer than its shape.** Village ground, Driftwood's deep and Brasscap's land.
- **Not waste:** the format. The new form takes about 16 bytes a source triangle, with all coarser steps
  [r]. Unreal's Nanite is quoted at 14.4 in Epic's Valley of the Ancient (second-hand sources).
- **Firewatch**, for scale: about 4,600 trees from 23 models. Sky Reach has 477 trees from 54 meshes.

## 3. What a studio would have built instead

1. **Regions.** A game world shows three to five kinds of land near each other. The next kind loads
   on the way there. Ours shows all ten within 1 km of any flight. **This is the cheapest fix we have.**
2. **A kit.** 50 to 200 modelled parts for a zone, placed thousands of times, with bolts and grooves
   in the normal map. That is work for the zones' authors.
3. **A budget for each zone, checked when it is built.** 100 MB for ten zones is 10 MB each. In the
   new form, with textures, only Glowfen is far below that.

## 4. B: three redesigns, tried on real data

### Trial 1: repeated pieces stored once. Failed.

Sky Reach's base went from 27.42 to 26.65 MB, Brasscap's from 17.99 to 17.66, at an unchanged look [m]. A record
takes 9 to 10 bytes, its own colours and light 60 to 70. Repeats weigh much in triangles and little in bytes.

### Trial 2: fewer triangles from the 1/2 m step on. Failed.

**How:** the cook's own tree builder on today's shapes at 1/4 m, with borders locked and colour and light in
the error. Pictures of 960 x 540 from a software renderer at 15 and 20 degrees, stills only. On a larger screen
every loss shows more, today's too. No whole cook and no crack
proof was run, because no variant earned one. "Off" is the share of land pixels more than 24 of 255 off the 1/4 m shape.

| Nalati [m] | Triangles, 600 m | Off | 1300 m | Off |
| --- | ---: | ---: | ---: | ---: |
| Today's file | 705k | 0.6% | 170k | 0.9% |
| Bench, unchanged | 400k | 0.6% | 158k | 0.5% |
| Half the target | 273k | 1.5% | 91k | 1.7% |
| Half, picture on the land | 273k | 0.5% | 91k | 0.4% |
| meshoptimizer, no rules | 160k | 10.1% | 40k | 7.7% |

| Sky Reach [m] | Triangles, 600 m | Off | 1300 m | Off |
| --- | ---: | ---: | ---: | ---: |
| Today's file | 707k | 4.7% | 275k | 5.0% |
| Bench, unchanged | 859k | 3.5% | 327k | 3.9% |
| meshoptimizer, no rules | 159k | 16.8% | 51k | 18.1% |

- **The bench's 400k isn't a saving.** It writes out copies that today's file draws as copies.
- **Every lower target breaks the wooden bridge** in Nalati, also under a picture. meshoptimizer loses
  Sky Reach's road and rails as well.
- **A picture on the land** (1/2 m texels, about 65 kB a zone) hides its colour errors well. But wide land is
  only 5% of Nalati's triangles from 1/2 m up, and 1% of Sky Reach's at 1/4 m. Half the target for
  land alone saves 2%. Its form is agreed with the format's builder, should better paths be worth it.

**Why the simplifier stops.** In Nalati it doesn't stop early: at 1 m it leaves 158,000 of the 160,000 its rule
allows (`most_triangles`, `dag.rs`). In Sky Reach it can't reach its rule:

| Sky Reach, triangles left at | 1/2 m | 1 m | 2 m |
| --- | ---: | ---: | ---: |
| Unchanged | 859k | 327k | 186k |
| Pieces vanish up to the whole error | 859k | 325k | 192k |
| Separate pieces may join two steps earlier | 901k | 381k | 225k |
| Half the error where the check failed | 860k | 396k | 262k |
| Groups twice as large | 851k | 358k | 225k |

At the 1/2 m step 48% of its places are frozen by `simplify()` after a failed check, 35% lie on group
borders, 13% are held by shape and under 2% by colour and light [m, at half the target, with the land's
colours left out]. Freezing them less doesn't help: they really stray.

### Trial 3: fetch less. Works.

Shapes on the flight, in the new form [r, from bytes measured by step and a simulated flight]:

| What | MB | What one sees |
| --- | ---: | --- |
| As planned | 189 | as today |
| Live values only at both ends | 163 | no live shaders while flying fast |
| Also half the detail on the way | 146 | Sky Reach: 8.5% off |
| Also a quarter | 127 | not looked at |
| **Only: heavy kinds 1.5 km off** | **83 to 95** | other neighbours |

- **I expected speed to hide half detail. It doesn't quite:** with the smear of one frame at 120 FPS, 260 m
  away, Sky Reach is off by 8.2 to 8.5%, standing still by 9.3; Nalati by 1.2 [m]. That needs Jake's eye.
- **Live values** are 41% of the 1/2 m step in the new form. Water and wind would stand still below a fast flight.
- **Regions:** Sky Reach, Brasscap, Cratefall and Driftwood hold 117 of the 166 MB that are only
  fetched near by. I swapped 28 of 6,561 cells in the simulator; every kind keeps its number. It is 83 MB with
  Signal Dunes beside the route and 95 with it on the route. One place falls from 85 to 61. A visitor who
  flies on into a heavy region pays for it then: Sky Reach costs 48 MB, Brasscap 31, Cratefall 24.
- **The 1/2 m step leaving at 250 m** would save at most 37 of today's 416 MB, less its stand-ins. Dropped.

## 5. C: the plan

First number: shapes on the flight, then everything. Days are my guess for one agent with tests.

| Step | Saves, MB | Days [g] | Memory, card |
| --- | ---: | ---: | --- |
| 1. New form with its coder | 227 [r] | being built | less memory |
| 2. **Regions round the start** | 94 to 106 [r] | 1 | less near start |
| 3. AVIF for the finest textures | 47 [r] | 3 | more work on arrival |
| 4. Small losses, steps 4 and 6 there | 10 [r] | 2 | less memory |
| 5. Live values not fetched in flight | up to 26 [r] | 2 | less memory |
| 6. Half detail in flight, if Jake agrees | up to 16 [r] | 1 | less of both |
| 7. Budgets and kits, four zones | 30 or more [g] | 5 a zone | much less |

- Steps 5 and 6 are counted on today's mixed world. After step 2, step 5 saves only about 5.
- **This week, with today's files:** step 2. It changes the world's layout only, no zone and no format.
- **After steps 1 to 4** the flight is about 115 to 125 MB: shapes 74 to 85, textures 26, fronts 11, solids 3 [r].
  The textures may be less, since four kinds are only seen from afar. The last 15 to 25 MB need step 6 or 7.

**All ten kinds complete,** from small-disk-opus.md: 293 MB with its measured steps, 265 with two reckoned
ones. Its last step hoped for 30% fewer far triangles, 16 MB. **My trials don't support that step.**
What each further step down costs: a quarter of the far triangles shows on 8 to 18% of the land pixels.
Reaching 100 MB means the authors rebuild the things in section 2 to the budgets there, which I can only guess at.

## 6. Open

- Regions: a layout made by hand and flown in the browser. The world's roads must still meet. Only the route
  east from the village was counted; a flight the other way needs light neighbours there too.
- Pine Hollow's far triangles: my bench doesn't treat loose leaves as the cook does, so it has no number here.
- Trials 2 and 3 were judged by stills from my own renderer, not by the engine's pictures.
- Textures on the flight are scaled from today's 73 MB, not counted by kind.
- Sky Reach's trees and Nalati's cliffs: why so few triangles in the source become so many in the file.
