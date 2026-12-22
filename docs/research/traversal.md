# Traversal: how the eight rooms move, and one system for all of them

> Written by: Claude, 2026-12-22. Research only; nothing here is built.
> Jake: "All I care about is being able to move really quickly through all
> these worlds and go up and down."

**How to read it.** Numbers in the room tables come from the code, with the
file and line beside them. Numbers under "proposed" are my design and need a
playtest. "Computed" means arithmetic on numbers in the code. Paths are inside
each room's `src/`, and `.ts` is sometimes dropped to fit.

## The short version

1. **One Rust movement crate, eight states**, settings as data per hero:
   Ground, Air, Slide, Climb, Swim, Glide, Ride and Path. The board, horses,
   boats and the manta are all Ride with different settings.
2. **Board speed (proposed):** 30 m/s on open ground, 45 on roads, 60 on boost,
   and a hard cap of 70. The fastest board today cruises at 14.5 to 18.9 and
   reaches 36.8 at its very best. At 45 m/s a zone and its road take 12.5 s.
3. **Caves and trees:** the board reads the space around it and sets its own
   safe speed, about 17 to 20 m/s in a mine gallery. It slides along walls,
   never stops dead and never hurts you.
4. **No room can use a height map alone.** Half the rooms also fake part of
   their depth: you reach the underground through a fade and a teleport. Those
   need real openings if up and down is to feel real.
5. **Write our own capsule-against-triangles code.** In my test it cost 1 to
   3 ms for 1,000 movers, against 8 to 10 ms for parry3d casts and 15 to 20 ms
   for Rapier's character controller. Its WebAssembly and native results were
   identical, bit for bit.
6. **One collision block per zone, about 5 MB,** the same bytes on client and
   server.

## 1. How each hero moves today

All eight use Rapier 0.21 through its JavaScript package, a standing capsule,
and hand-written velocity. None uses a physics body for the hero.

### On foot, side by side

Speeds in m/s, gravity in m/s², sizes in metres. Jump heights are set in the
code for Pine Hollow, Signal Dunes and Driftwood, and computed for the rest.

| Room         | Run | Sprint | Jump | 2nd  | Gravity up/down | Capsule    |
|--------------|-----|--------|------|------|-----------------|------------|
| Pine Hollow  | 5.4 | 7.6    | 1.15 | none | 22 / 30         | .35 x 1.8  |
| Cratefall    | 6.6 | 9.8    | 1.92 | 1.61 | 23 / 34         | .36 x 1.72 |
| Signal Dunes | 6.4 | 9.4    | 1.5  | none | 26 / 38         | .38 x 1.78 |
| Brasscap     | 5.4 | 7.9    | 1.52 | none | 26 / 26         | .30 x 1.72 |
| Sky Reach    | 6.3 | 8.8    | 1.66 | 1.40 | 29 / 32.5       | .34 x 1.7  |
| Driftwood    | 6.5 | 9.5    | 1.6  | 1.2  | 28 / 42         | .40 x 1.8  |
| Nalati       | 5.9 | 7.8    | 1.18 | none | 22 / 22         | .32 x 1.76 |
| Mossgate     | 5.7 | 7.9    | 1.54 | none | 24 / 31         | .30 x 1.44 |

- **Double jump exists in three rooms:** Cratefall, Sky Reach and Driftwood.
- All give about 0.1 s of grace after leaving an edge ("coyote time"). All but
  Nalati remember a jump pressed 0.12 to 0.14 s early.
- Step height is 0.4 to 0.52 m. The steepest walkable slope is 46° to 56°.
- **Every room moves the hero by the frame's own time step.** Driftwood and
  Signal Dunes cut it into pieces of 1/60 s or less. A shared client and server
  system can't work that way; it needs one fixed step.

### Pine Hollow

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | walk 3.2, run 5.4, sprint 7.6  | game/controller.ts:37   |
| Acceleration  | 38; stop 50; air x0.3          | game/controller.ts:246  |
| Jump          | 1.15 m; no double jump         | game/controller.ts:269  |
| Dodge         | 4 m in 0.28 s                  | game/dodge.ts:10        |
| Vault         | tops 0.5-1.1 m, above 3.4 m/s  | core/physics.ts:609     |
| Clamber       | tops 0.45-1.3 m, 0.4 s         | game/footing.ts:115     |
| Swim          | 2.6, deeper than 1.3 m; no dive| game/controller.ts      |
| Steep slide   | over 50°, 14 m/s²              | game/controller.ts:258  |

No glide, grapple, free climb or fall damage. Charms promise up to 8% speed,
but nothing ever writes the value they feed (`game/controller.ts:106`, `:217`).

### Cratefall (showcase-zone)

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | run 6.6, sprint 9.8            | entities/player.ts:59   |
| Best boots    | sprint 10.98 (computed)        | systems/state.ts:307    |
| Jump, 2nd     | 9.4 then 8.6 m/s               | entities/player.ts:435  |
| Dodge         | 13.2 m/s for 0.52 s            | entities/player.ts:402  |
| Ladder        | up 3.6, down 5.0               | world/west/climb.ts:217 |
| Climbing wall | up 2.7, down 3.4, side 2.3     | world/west/climb.ts:217 |
| Pull up at top| 0.42 s                         | world/west/climb.ts:206 |
| Grapple swing | 30 m reach, reel 10.5          | west/grapple.ts:265     |
| Zipline       | 150 m, about 20 m/s (inferred) | west/grapple.ts:40      |
| Fast travel   | 6 masts and the town           | systems/travel.ts       |

Falls over 13 m hurt and never kill (`game.ts:264`). No swimming: the lake is
walkable ground (`world/layout.ts:47`).

### Signal Dunes

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | walk 2.7, run 6.4, sprint 9.4  | playerMotorTuning:7     |
| On sand       | uphill to x0.5, downhill +15%  | playerMotorTuning:31    |
| Jump          | 1.5 m; no double jump          | playerMotorTuning:42    |
| Dodge         | 4.8 m in 0.42 s                | playerMotorTuning:60    |
| **Dune surf** | about 27 at 33°, 15 at 15°     | playerMotorTuning:87    |
| Surf launch   | ground drops over 34 m/s²      | playerMotorTuning:109   |
| Surf hop      | +6 m/s up, keeps speed         | playerMotorTuning:114   |
| Whip          | pull 30 m/s, 14-24 m reach     | playerMotorTuning:117   |

`playerMotorTuning` is `entities/playerMotorTuning.ts`. Landing above 28 m/s
hurts (`entities/player.ts:130`). No swim, glide or free climb.

### Brasscap

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | walk 2.1, run 5.4, sprint 7.9  | game/player.ts:20       |
| Jump          | 8.9 m/s; no double jump        | game/player.ts:20       |
| Dodge         | 6.4 m in 0.62 s, 3 charges     | game/player.ts:282      |
| Ladder        | up 2.7, down 3.6, slide 11.5   | game/ladders-logic.ts:3 |
| Lariat haul   | up 15, down 13                 | game/lariat-logic.ts:15 |
| Zipline       | 6.5 to 21                      | game/zipline-logic.ts:12|
| Fast travel   | 10 hitching posts              | world/pois.ts:40        |

Falls start to hurt at 18 m/s and kill at 38 (`game/game.ts:307`). No swimming.
Move-speed gear is shown in the menus, and I found nothing that applies it
(`game/rules/player-state.ts:171`).

### Sky Reach

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | run 6.3, sprint 8.8            | player/player.ts:101    |
| Jump, 2nd     | 9.8 then 9.0 m/s               | player/player.ts:103    |
| Dodge         | 21 falling to 5, 0.36 s        | player/player.ts:1090   |
| **Free dive** | falls 30, or 52 in a stoop     | player/player.ts:2151   |
| Fan gust      | 15 m/s burst, 1.6 s soft fall  | player/player.ts:1641   |
| Updraft       | carries you on foot too        | player/player.ts:1119   |
| Vents         | scripted arcs                  | player/player.ts:573    |
| Fast travel   | wind shrines from the map      | world/ways.ts:102       |

Falls never kill from full health. No climb, swim or crouch.

### Driftwood

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | run 6.5, sprint 9.5            | game/player.ts:21       |
| Jumps         | 1.6 m, then 1.2 m more         | game/player.ts:28, 35   |
| Dodge         | 5.5 m in 0.42 s, once in air   | game/player.ts:37       |
| Swim on top   | 4.2, sprint 6                  | game/player.ts:49       |
| Swim under    | 5, sprint 7.5                  | game/player.ts:51       |
| Water leap    | 12.5 m/s, about 2.8 m          | game/player.ts:57       |
| Breath        | 14 s, endless with a late item | sim/progress/tables:21  |
| Glide (Deep)  | sink 9, forward 10, dive 30    | game/player.ts:58       |
| Harpoon pull  | 30 m/s, 46 m reach             | game/actions.ts:331     |

No fall damage. No climbing: its ladders are drawn but can't be used.

### Nalati

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | walk 2.5, run 5.9, sprint 7.8  | actors/player.ts:1045   |
| Sprint cost   | about 9 s of stamina           | actors/player.ts:726    |
| Jump          | 7.2 m/s; no double jump        | actors/player.ts:1111   |
| Dodge         | about 2.9 m in 0.36 s          | actors/player.ts:789    |
| Steep slide   | over 54°, up to 9              | actors/player.ts:82     |
| Ledge climb   | side 0.95, leaps of 2.6 m      | game/climb.ts:35        |
| Swim          | 1.25; no diving                | actors/swim.ts:28       |

Falls over 3 m hurt; over 8 m puts you back at the fire (`actors/player.ts:96`).

### Mossgate

| Move          | Numbers                        | Source                  |
|---------------|--------------------------------|-------------------------|
| Ground        | run 5.7, sprint 7.9            | game/player.ts:54       |
| With bonuses  | sprint 9.7 (computed)          | sim/data/items.ts:116   |
| Jump          | 8.6 m/s; second press glides   | game/player.ts:54       |
| Roll          | about 4.4 m in 0.5 s           | game/player.ts:335      |
| **Glide**     | 6.3-16.5 fast, sink 0.9-5.95   | game/travel.ts:162      |
| Warm air      | 7.5 up, 30 m tall, lit fires   | game/travel.ts:166      |
| Swim          | about 3.3 (inferred); no dive  | game/player.ts          |
| Bounce caps   | 1 to 5.3 m high (computed)     | game/rigs.ts            |
| Rope swing    | release adds 2.6               | game/rigs.ts            |

No fall damage. Its "ladders" are 49° ramps (`world/dressing-kit.ts:126`).

## 2. Every way up, every way down

Heights are `y` in the room's own numbers. Road level is `y` 0 in Cratefall,
Signal Dunes, Driftwood and Nalati, and 250 in Brasscap, Sky Reach and
Mossgate. Pine Hollow's hilly forest floor is near 0.

**The last column answers "is a height map enough?"**

- **map:** yes.
- **shape:** no. It needs boxes or triangles too.
- **path:** the hero follows a line or an air current, so the ride itself needs
  no collision. The shaft or tunnel around it still counts as shape.

### Pine Hollow: mines to -222, treetops to about 222

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Whisper Lift, both  | ground to 128, 7 m/s   | game/data/rides:43  | path  |
| Canopy stairs       | 128 to 149             | world/canopy.ts     | shape |
| Flying stair, up    | 130 to 166             | world/crownstair:6  | shape |
| Heartwood spiral    | +90 m in 5 turns       | world/heartwood.ts  | shape |
| Rings to the crown  | about 166 to 222       | world/heartwood.ts  | shape |
| Sap rides (3 pairs) | teleport               | main.ts:200         | -     |
| Mine gate           | surface to -34, fade   | world/mineplan:41   | shape |
| The Maw             | surface to -66, fade   | world/sites3:100    | shape |
| Mine stairs         | -34, -58, -71, -84     | world/mineplan:132  | shape |
| Glimmerdeep cart    | -57 to -103, 14 m/s    | game/data/rides:35  | path  |
| Deep Lift, both     | -84 to -168, 7 m/s     | game/data/rides:51  | path  |
| Well stair          | -84 to -168, 5.5 turns | world/mineplan:19   | shape |
| Stope ledge, road   | -176, -196, -222       | world/mineplan:21   | shape |
| Fire-Line zip, down | crag +21, 18 m/s       | game/data/rides:64  | path  |
| Lookout tower       | +20.8                  | world/sites2:20     | shape |
| Crag spiral road    | to the summit, ~90     | world/layout:47     | map   |

**Ridables, steered:** horse 10.8, elk 9.5, ram 8 m/s (`game/data/mounts.ts`,
`game/mountlogic.ts:20`). None can jump. **On rails:** cart 14, two lifts 7,
canoe 7 (`game/data/rides.ts:59`), zipline 18.

### Cratefall: vaults to -180, workings at 150

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Climb Yard wall     | 1 to 11                | west/climb.ts:328   | shape |
| Climb Yard ladders  | 1 to 11, 11 to 16.5    | west/climb.ts:329   | shape |
| Rope bridges        | 11 to 17.5             | west/climb.ts:350   | shape |
| Grapple towers      | up to 28 above deck    | west/grapple.ts:25  | shape |
| Zipline, down       | 32.7 to 7              | west/grapple.ts:40  | path  |
| 44 grapple rings    | y 9 to 38              | data/hooks.ts:13    | path  |
| Town wall stairs    | 0 to 5                 | world/town.ts:361   | shape |
| Blast Wall stair    | 5 to 13                | world/town.ts:504   | shape |
| Rock boardwalk      | up a 46 m crag         | west/rock.ts:19     | shape |
| Quarry wall, ladder | up to 13.5, then 21    | world/workings:125  | shape |
| High Workings cage  | 21 to 150, teleport    | world/layout:104    | shape |
| Training Vault      | to -70, teleport       | world/layout:97     | shape |
| Vault lifts         | 4 to 9, and to 16      | world/vault.ts:570  | shape |
| Titan Works         | to -180, teleport      | world/layout:98     | shape |
| Culvert Nine ladder | 0.6 to 6.4             | world/locks.ts:105  | shape |
| Drowned Locks       | to -60, teleport       | world/layout:111    | shape |

**Ridables, steered:** horse 14.4 (`world/west/mounts.ts:299`) and the
**hoverboard at 13, or 19 downhill** (`world/west/mounts.ts:40-41`). **On
rails:** sliding platforms, belts at 2.8 and 5.2, and a pontoon.

### Signal Dunes: Undercroft to -86, mesa tops to 58

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| 5 whip climbs, up   | tops 34 to 58, 30 m/s  | world/climbs.ts:16  | shape |
| Pulpit winch, down  | 58 to ground, 7.9 s    | pulpitHoist.ts:11   | path  |
| Kite Roost drops    | 34, 25, 16, 6          | roostDescent.ts:14  | shape |
| Razor, other dunes  | 6 to 66 m, 23-27 m/s   | world/zone.ts:92    | map   |
| Lastwater chute     | 14 to -13, slide       | world/watchRun.ts   | shape |
| Spire stairs        | 1 to 4.6 m             | spireAccess.ts:27   | shape |
| The Sink, down      | to -30, teleport       | dungeon.ts:440      | shape |
| Undercroft ramps    | -30 to -86             | dungeon/layout:347  | shape |
| Breaking floor      | -38 to -40.6           | dungeon/layout:412  | shape |
| Rope exits, up      | teleport               | dungeon.ts:350      | -     |

**Ridables, steered:** the camel at 11.5 (`mounts/camel.ts:31`), 12.4 with the
best saddle, and the 90 m Singer sandworm at 16, or 24 in a surge
(`mounts/singer.ts:103`). Caravans walk at 1.5 and can't be ridden.

### Brasscap: mines to 7, mesa at 250, high rim to about 336

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Long Drop lift      | 22.6 to 250.4, 17 m/s  | ride-solids.ts:33   | path  |
| Powder Hoist        | 20.4 to 139.5, 15      | ride-solids.ts:35   | path  |
| Consolidated cage   | 60, 120, 250, at 15    | world/mines.ts:60   | path  |
| Hollis Shaft cage   | 20, 160, 250, at 16    | world/mines.ts:61   | path  |
| No. 2 Winze cage    | 80 to 120, at 9        | world/mines.ts:62   | path  |
| Hanging Houses      | 261 to 139.5, ladders  | world/houses.ts:100 | shape |
| Mine galleries      | 160 down to 7, to 29°  | world/mines.ts:91   | shape |
| Drain tunnel        | 60 to 42, canyon exit  | world/mines.ts:95   | shape |
| Penitents' Stair    | 265 to 336             | world/mission.ts:13 | shape |
| Oculus, drop        | 336 to the cistern     | world/mission:109   | shape |
| Lariat bluff        | 20.6 to 45, 15 m/s     | world/lariat.ts:36  | path  |
| Longrope zip        | 264 to 253, up to 21   | crossings.ts:1721   | path  |
| Old Wire zip        | 260 to 254, up to 21   | crossings.ts:1378   | path  |
| Stair towers        | canyon floor to ~123   | perdition.ts:1455   | shape |
| Coach road, gulch   | 123 to 249             | world/layout.ts:49  | map   |

**Ridables, steered:** the horse at 13, or 15.5 charging
(`game/horse-logic.ts:10-12`). **On rails, with a throttle:** the train, 4 to 27
(`game/train.ts:658`); the handcar, 6.6 to 12.2 (`game/handcar-logic.ts:9`); the
ore cart, about 20 (computed). The rowboat is scenery.

### Sky Reach: cloud sea at 12, crown near 498

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Great Updraft       | 98 to 372, 30 m/s      | world/layout.ts:158 | path  |
| Fisher lift updraft | ~121 to 261, 20 m/s    | zoneDeep.ts:182     | path  |
| Rootvault shaft     | 250, 224, 184, 145, 97 | zoneDeep.ts:44      | shape |
| Rootvault lift, up  | 97 to 250, 10 m/s      | rootvaultLift.ts:60 | path  |
| Keel current        | 97 to 122              | zoneDeep.ts:146     | path  |
| Underglow vents     | 60 to 162              | underglow.ts:12     | path  |
| 14 Heights winds    | 322 to 432, 28 m/s     | zoneHigh.ts:135     | path  |
| Gale Road           | 396, 498, 469, 30 m/s  | zoneCrown.ts:267    | path  |
| Low Road, Hollow Run| 122, 96, 150, 26-28    | zoneDeep.ts:274     | path  |
| Free dive           | any height, 30-52 m/s  | player.ts:2151      | -     |
| Rope bridges        | nearly level           | world/skyways.ts:42 | shape |
| Glowing bridges     | board only             | world/skyways:178   | shape |
| Pirate ship decks   | +13 to -11, moving     | gull/ship.ts:24     | shape |

**Ridables, steered:** the board (section 3) and two windskiffs that fly at 21
or 26 (`world/zoneExtras.ts:342`, `:356`), x1.3 when pushed. **On rails:** the
whale at 9 (`world/zoneMovers.ts:49`), the flying town, a ferry, a balloon and
the pirate ship.

### Driftwood: deep floor to -249, peak near 252

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| 10 bubble risers, up| deep floor to -70, 15  | content/traversal:27| path  |
| Palace Riser, up    | -244 to -6, 22 m/s     | content/traversal:37| path  |
| Courtyard riser, up | -120 to 4, 22 m/s      | game/setpieces:365  | path  |
| 3 root lifts, both  | about -204 to 18, 28   | game/traversal:42   | path  |
| 5 volcano vents, up | 4 to 252, 14-16        | content/traversal   | path  |
| 6 ziplines, down    | from 243 to 4, max 22  | content/traversal:96| path  |
| Swim down and drop  | 0 to -80, then glide   | world/layout.ts:12  | map   |
| Diving bell, both   | 10 s each way          | game/traversal.ts:66| path  |
| Maelstrom, down     | sea to -120, 13 s      | game/setpieces.ts:77| path  |
| Island trails       | sea to about 32        | world/layout.ts:128 | map   |

`content/` is `sim/quests/content/`; the vents are at lines 134-138. "Map" here
means three stacked maps: island tops, undersides and the deep floor. I found no
sea caves or tunnels.

**Ridables, steered:** the sailboat at 13, or 17 with the big sail
(`game/boat.ts:19`), about 31 fully fitted on boost (computed); and Skimmer the
manta at 15, or 24 on boost (`game/traversal.ts:50`), under water in 3D.
**On rails:** bell, lifts, Maelstrom. The pirate ship is a moving floor at 6.

### Nalati: barrow to -26, crags to about 108

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Coiling Dragon road | valley to about 50     | world/layout.ts:123 | map   |
| Shepherds Ramp      | 0 to about 50          | world/layout.ts:131 | map   |
| Snow Lotus Trail    | 0 to 70                | world/layout.ts:126 | map   |
| Goat track          | 66 to 84               | world/layout.ts:824 | map   |
| Snow Crag climb     | +24 m, 11 ledges       | data/climbs.ts:115  | shape |
| Behind the Veil     | 45 to about 70         | data/climbs.ts:89   | shape |
| Eyrie climb         | +6.5 m, 4 ledges       | data/climbs.ts:133  | shape |
| The Barrow, down    | to -10, teleport       | play/director:620   | shape |
| Barrow chasm        | drop toward -26        | dungeon-plan.ts:147 | shape |

**Ridables, steered:** the horse, 14.8 at a gallop and 17.8 in a burst
(`actors/gait.ts:63`, `actors/steed.ts:24`). The eagle can't be ridden.

### Mossgate: caves to 58, beacon at 452

| Way                 | Height, speed          | Source              | Needs |
|---------------------|------------------------|---------------------|-------|
| Ridge road          | 250 to 452             | world/layout.ts:120 | map   |
| Great Oak shaft     | surface to 150, fall   | world/under.ts:125  | shape |
| Sinkhole            | 212 to 120, into water | world/under.ts:126  | shape |
| Root lift, both     | surface to 150, 9.5 s  | game/underhill:323  | path  |
| Long Stair          | 236 to 79              | world/under.ts:92   | shape |
| Barrow road         | surface to 262         | world/under.ts:92   | shape |
| Toadstool Drop      | 143 to 69, bounce      | undergrowth.ts:662  | shape |
| Two root zips, up   | 58 to 150, 10-11 m/s   | undergrowth.ts:687  | path  |
| Warm vents, up      | +40 to 70 m, 8-9.5     | game/underhill.ts:22| path  |
| Updraft chimney, up | 86 to 264, up to 30    | updraftride.ts:24   | path  |
| Quarry lift, bucket | 192 to 290, 6 m/s      | giantQuarry.ts:50   | path  |
| Quarry road         | 255 to 192             | world/layout.ts:140 | map   |
| Giant climb, lifts  | +88; lifts 7 m/s       | world/giant.ts:86   | shape |
| Crag ropes, up      | 298 to 335, 6 m/s      | dressing-ridge.ts:18| path  |
| Canopy Walk         | ladder, net, bridges   | dressing-thicket:208| shape |
| Millrace barrel     | 264 to 222, 5.8 m/s    | dressing-meadow.ts  | path  |

**Ridables, steered:** the boar at 12.5, or 16.5 charging and 19.5 boosted
(`game/travel.ts:19`, `:351`), and the thistledown glide. **On rails:** barrel
5.8, raft 7, rope lifts. The Walking Hill carries you at about 3.3.

### Four rooms fake their depth

| Room         | Reached only by a fade and a teleport                      |
|--------------|------------------------------------------------------------|
| Pine Hollow  | the whole dwarven mine, the inside of the mana tree        |
| Cratefall    | Vault, Titan Works, Drowned Locks, High Workings           |
| Signal Dunes | the Undercroft                                             |
| Nalati       | the Barrow                                                 |

Brasscap, Mossgate, Driftwood and Sky Reach already have real openings.

The faked places do sit inside the zone's cube, at their own heights. So the
exporter could cut a real shaft or tunnel to each. **I recommend it, starting
with Pine Hollow,** where the mine is one of its three realms. Where one can't
be cut, use a doorway that moves you in one step with no fade, since the zone is
already loaded.

**Slow lifts are the other brake.** Long Drop takes 13.4 s for 228 m; Pine's
lift takes about 17 s for about 116 m (computed). Proposed: give every shaft an
air column of 30 m/s up, Sky Reach's own updraft speed, and leave the middle
open for a dive down. Long Drop would then take 7.6 s.

## 3. The boards and gliders we already have

| What              | Speed, m/s         | Turn, rad/s | Hills   | Jump   |
|-------------------|--------------------|-------------|---------|--------|
| Cratefall, open   | 13, 19 downhill    | 3.8 to 2.0  | pull 12 | 1.4 m  |
| Cratefall, park   | 12.5, 17.5 pumping | 3.8 to 2.0  | pull 19 | tricks |
| Sky Reach board   | 14.5-18.9; 24-31.2 | 4.6 to 2.2  | none    | 2.6 m  |
| Dune surf on foot | 27 at 33°          | 1.9 to 0.8  | full    | hop    |
| Mossgate glide    | 6.3-16.5           | 1.9         | sinks   | -      |
| Mossgate boar     | 12.5-19.5          | 4.6 to 1.9  | none    | 2.4 m  |
| Driftwood boat    | 13-31              | 1.3         | waves   | crest  |
| Driftwood manta   | 15-24              | 2.6         | 3D      | breach |

- **Sky Reach** (`player/player.ts:1807-2147`, `player/boardHandling.ts`) has
  the best feel: boost charges, gliding, catching a dive at up to 36 m/s and
  riding wind rivers. But one ray sets its height (`player/player.ts:1891`),
  hills do nothing, the lean is only drawn, and quest names are mixed in.
- **Cratefall's park** (`world/west/mounts.ts:539-629`) has real surface
  physics: it rides 70° walls, launches off lips and moves in pieces of 0.16 m
  (`:716`). It only works on the park's own formula. **Its open-ground mode**
  (`:829-916`) is the walking capsule pushed faster, with a retry when it
  catches on a seam. Higher speeds would make that worse.
- **Signal Dunes' surf** has the best slope physics: gravity along the real
  slope, friction, and a launch when the ground curves away.

**Verdict: none can be the base as it stands, but all the parts exist.** Take
Dunes' slopes, Sky Reach's steering, boost, glide and dive catch, the park's
small steps, the boat's several springs and sideways drift
(`game/boat.ts:315`), and Nalati's look-ahead that steers a rider round things
1.3 s in front (`actors/player.ts:156`). Write it fresh in Rust.

## 4. Collision today

| Room         | Ground                            | Everything else         |
|--------------|-----------------------------------|-------------------------|
| Pine Hollow  | mesh, 2 m, 137k triangles         | cave meshes 0.5-1 m;    |
|              |                                   | about 20k colliders     |
| Cratefall    | mesh, 2 m, 125k triangles         | boxes, cylinders, balls |
| Signal Dunes | height map, 0.49 m, 1025²         | cliff meshes, boxes     |
| Brasscap     | full 3D rock, 2 m, 762k triangles | boxes on top            |
| Sky Reach    | closed island meshes, to 545k     | bridges, rail boxes     |
| Driftwood    | three stacked meshes, 2 m         | hulls and boxes         |
| Nalati       | height map, 1 m, 621²             | about 3,300 colliders   |
| Mossgate     | mesh with holes, 1.56 m, 205k     | cave floor and ceiling  |

Sources: `pine-hollow/src/core/physics.ts:11` and `src/world/terrain.ts:8`;
`showcase-zone/src/world/terrain.ts:11`; `signal-dunes/src/world/height.ts:537`;
`brasscap/public/world/manifest.json`; `sky-reach/src/world/island.ts:331`;
`driftwood/src/world/layout.ts:5-8`; `nalati/src/core/physics.ts:245`;
`mossgate/src/world/heights.ts:5`. Triangle counts are computed, except
Brasscap's, which is in its manifest.

**Biggest data:** Brasscap's rock is 9.45 MB on disk (positions and indices).
It loads in chunks within 230 m (`physics/physics.ts:104`). The staging
post-mortem puts whole physics worlds at 1.7 to 7.2 MB and rules them out as
the memory problem (`engine-failures.md`).

**Moving floors.** Sky Reach, Driftwood and Brasscap's train apply the floor's
exact move to the rider, turning included. That is the one to copy. In Pine
Hollow and Mossgate, no floor carries a hero who is just standing on it.

**Water** is never a collider. It is a level or a formula: Driftwood adds tide
and waves (`world/sea.ts`); the others use still levels.

**Climbing marks** are data everywhere, never "any steep wall": Cratefall's
walls and ladders, Nalati's ledges, Dunes' whip points, Brasscap's ladders.

**What is awkward**

- **Floors above floors.** "How high is the ground at x, z?" has several answers
  in Pine Hollow, Brasscap, Sky Reach, Driftwood and Mossgate.
- **Holes.** Of the rooms with a ground sheet, only Mossgate cuts holes in it
  (`world/heights.ts:17`). The four that teleport don't.
- **One cave layer.** Mossgate allows one cave per spot (`world/under.ts:344`).
- **Rapier faults the rooms worked around,** all in the JavaScript package
  0.21. I did not retest them in today's Rust version:
  - its step-up fails for 0.3-0.45 m steps at walking speed
    (`pine-hollow/src/core/physics.ts:457`);
  - a straight-down ray can miss a height map on a grid line, and a capsule
    never overlaps one (`signal-dunes/src/entities/playerMotor.ts:1303`,
    `src/core/openGround.ts:12`);
  - a capsule can sink into a cylinder and creep through
    (`sky-reach/src/core/physics.ts:188`);
  - a point inside a closed mesh reads as open air
    (`pine-hollow/src/game/unstuck-shared.ts:1`).
- **Every room needed "unstuck" code.** Common traps are V-shaped cracks,
  bridge planks and seams between boxes.

## 5. The shared design (proposed)

### States

```text
            jump / fall                 press board
  GROUND <--------------> AIR     any <------------> RIDE
    |  ^       land        |
    |  | flat again        | hold jump, or fall far
    v  |                   v
  SLIDE               GLIDE <--> AIR (dive)

  GROUND, AIR, RIDE -- touch a marked wall or ladder --> CLIMB
  CLIMB -- top: pull up --> GROUND     CLIMB -- jump --> AIR
  any -- deep water --> SWIM           SWIM -- leap, shore --> AIR, GROUND
  any -- take a zip, lift, cart, whip --> PATH -- end, jump --> AIR or RIDE
```

| State  | What it does                      | Folds in                    |
|--------|-----------------------------------|-----------------------------|
| Ground | walk, run, sprint, dash           | all rooms; every dodge      |
| Air    | jump, double jump, air dash, dive | Sky Reach's dive            |
| Slide  | steep ground, or held on a slope  | dune surf, steep slides     |
| Climb  | ladders, marked walls, ledges     | all climbs, vaults, pull-ups|
| Swim   | on top and under                  | Driftwood; others wade      |
| Glide  | sink, dive, flare                 | thistledown, Deep glide     |
| Ride   | board, mounts, boats, manta, skiff| every steered ride          |
| Path   | follow a line at a set speed      | zips, lifts, carts, whip    |

Two things act on every state and are not states:

- **Flow volumes** push you: updrafts, vents, bubble risers, currents, wind
  rivers and moving belts. A bounce cap is a flow that acts once.
- **Moving floors** have a position that depends only on the tick number. The
  client and server then agree on every lift and train with no extra traffic.

### Settings per hero

Each hero is one record of about 60 numbers. Everyone gets double jump, climb,
glide and the board, because the demo is about moving. Runs, gravity and first
jumps start from the rooms; the rest I propose.

| Hero           | Run | Sprint | Jump + 2nd | Special                 |
|----------------|-----|--------|------------|-------------------------|
| Spirit (roads) | 7.0 | 11.0   | 1.8 + 1.5  | slow fall               |
| Pine Hollow    | 5.4 | 9.0    | 1.4 + 1.2  | fast climb, vaults      |
| Cratefall      | 6.6 | 9.8    | 1.9 + 1.6  | grapple rings           |
| Signal Dunes   | 6.4 | 9.4    | 1.5 + 1.2  | dune surf, whip         |
| Brasscap       | 5.4 | 9.0    | 1.5 + 1.2  | lariat, ladder slide    |
| Sky Reach      | 6.3 | 8.8    | 1.7 + 1.4  | dive 52, wind rivers    |
| Driftwood      | 6.5 | 9.5    | 1.6 + 1.2  | swim 7.5, harpoon       |
| Nalati         | 5.9 | 9.0    | 1.4 + 1.2  | horse                   |
| Mossgate       | 5.7 | 9.0    | 1.5 + 1.2  | best glide, boar        |

I raised the four slowest sprints to 9. Climbing should be 4 m/s, faster than
today's 2.7 to 3.6, with no stamina. Falls never hurt or kill.

### Keep, fold or drop

- **Keep as specials:** dune surf, dive and catch, grapple and whip, wind
  rivers, thistledown, the manta, the sailboat, the train roof, bounce caps.
- **Second wave:** the Singer, the whale and the Walking Hill. They are large
  moving floors, so they need the moving-floor code first.
- **Drop:** sprint stamina, breath and drowning, fall damage, combat dashes,
  trick scores and rail balance, handcar rhythm, horse taming and gaits,
  Nalati's ledge-by-ledge timing, scripted arcs that ignore walls, and every
  "earn it first" lock.

## 6. The hoverboard (proposed)

### Speeds

| Where                        | Speed       | Why                           |
|------------------------------|-------------|-------------------------------|
| Open ground                  | 30 m/s      | twice the best horse          |
| On a road                    | 45 m/s      | a zone and its road in 12.5 s |
| Boost, 2 s, refills in 4 s   | 60 m/s      | a zone and its road in 9.4 s  |
| Hard cap: hills, wind, dives | 70 m/s      | the most we promise to load   |
| Water                        | 30 m/s      | matches the best boat         |
| Forest                       | about 18-28 | set by the gaps               |
| Cave or mine                 | about 17-28 | set by the width              |

**Why 45 and 60, and not more**

- It is a real jump: three times Sky Reach's plain cruise of 14.5, and faster
  than any steered ride in the rooms.
- **Grip.** At a sideways limit of 40 m/s², the tightest turn has a radius of
  23 m at 30 m/s, 51 m at 45 and 90 m at 60 (computed). Much beyond 60, a 500 m
  zone has little room to turn in.
- **Sight.** Nalati's 1.3 s of look-ahead is 59 m at 45 m/s and 78 m at 60.
- **Loading.** Codex's figure for optional detail is about 3 Mbit/s at 60 m/s
  straight ahead (`codex-architecture.md`). Loading must be tested at 70.
- **Collision.** At 60 steps a second, 70 m/s is 1.17 m a step: 6 or 7 small
  moves.

Crossing the whole 45.6 km grid takes about 17 minutes at 45 m/s. For testing
faster loading, use the master plan's free camera, not the board.

### How it rides

- **Hover:** four downward probes (nose, tail, left, right) with springs hold it
  0.45 m up and tilt it to the ground. The tilt is real, not just drawn.
- **Steering:** 4.6 rad/s when slow, falling with speed so the sideways limit
  holds. Velocity follows the nose with some drift; holding dash drifts more.
- **Slopes:** gravity pulls along the slope, so hills speed you up. It launches
  when the ground falls away faster than 34 m/s², as in Dunes.
- **Roads:** each zone stores its road centre lines. Near one, the top speed
  rises to 45 and a light pull keeps you in the lane; steering out beats it.
  Crossing the zone line changes nothing.
- **Rough ground:** the springs smooth out bumps under 0.45 m. Speed is 30.
- **Water:** it skims. It never sinks; when slow, it floats. Hold dive to go
  under, where it flies like the manta at 15, or 24 on boost.
- **Cliffs, up:** ground to 50° rides normally. From 50° to 75° you need speed,
  as in Cratefall's park. At a bare wall, holding jump above 15 m/s turns most
  of your speed upward, and then you climb. This "wall launch" is a new idea:
  30 m/s would give at most 24 m of height (computed at 19 m/s² of gravity).
  Try it early.
- **Cliffs, down:** ride off and you glide, sinking 1.7 m/s at speed. Nose down
  dives at up to 52. Near the ground the board catches you and turns the fall
  into forward speed, up to 36.
- **Jump:** 2.6 m, then a second jump. Boost works in the air.

### In caves and among trees

The narrow places set the rules:

| Place                              | Width x height, m    | Source         |
|------------------------------------|----------------------|----------------|
| Cratefall, the Rock's squeeze      | 0.95 x 2.3           | west/rock:253  |
| Brasscap, narrowest gallery        | 3.6 x 3.6            | mines.ts:97    |
| Brasscap, typical gallery          | 5.0 x 4.3            | mines.ts:87    |
| Pine Hollow, narrowest and typical | 4.6 x 3.9, 6.2 x 4.8 | mineplan:213   |
| Mossgate, narrowest and typical    | 4.6 x 4.4, 10 x 8    | under.ts:92    |
| Nalati, Barrow doors               | 3 x 3.5              | dungeon-plan   |
| Shafts: Mossgate, Brasscap         | 4.6-13, and 6.2 wide | under.ts:125   |
| Bridges: Brasscap, Mossgate, Pine  | 1.4, 1.6, 2.3 wide   | crossings:722  |
| Pine Hollow trees                  | about 5.2 apart      | layout.ts:425  |
| Nalati spruce                      | about 3.4 apart      | flora.ts:872   |

1. **The board sets a safe top speed from the space it is in.** Two limits, and
   the lower wins: can I stop or turn before what is ahead, and is there room
   to turn at all? The second is `sqrt(40 x twice the clear width)`:

   | Clear width | 3.6 m | 5 m | 10 m | 20 m |
   |-------------|-------|-----|------|------|
   | Top speed   | 17    | 20  | 28   | 40   |

   It eases down over a moment and never goes below 10. It is measured with
   casts, so nobody has to mark caves by hand.
2. **Boost still works,** at a quarter over the safe speed.
3. **It steers a little for you.** It looks 1.3 s ahead and leans you round
   trunks, posts and corners. Holding the stick the other way beats it.
4. **Walls are banks, not brakes.** Tunnel walls up to 75° can be ridden like a
   pipe. A glancing hit slides on and loses little speed. A head-on hit bounces
   you to a slow roll. It never hurts and never throws you off.
5. **Narrow things:** the body is 0.8 m wide and ducks from 1.9 m to 1.4 m under
   low ceilings. On thin bridges it holds the middle line. In gaps under 1.2 m
   it folds away and you run; it comes back by itself in the open.
6. **Shafts:** drop in and it glides down the middle, catching you before the
   floor. An air column takes you up.
7. **No player blocks another.** Heroes pass through each other. Otherwise a
   crowd in a tunnel would jam, and predictions would often be wrong.
8. **A way out always works:** the last safe spot is remembered every half
   second. Buried or wedged for half a second puts you back there.

**First test:** a lap through Pine Hollow's wood, down into its mine and out,
and one through Brasscap's 3.6 m gallery, without stopping or getting stuck.

## 7. Collision data in each zone file (proposed)

Same bytes on client and server. The checksum is compared at connect. Tiles are
62.5 m, eight by eight per zone, to match the patches in Codex's design.

| Part                     | Form                                | Size      |
|--------------------------|-------------------------------------|-----------|
| Ground sheets, 0 to 4    | 2-byte heights, steps of 1/128 m    | 0.53 MB   |
| Surface and climb marks  | 1 byte per cell                     | 0.26 MB   |
| Holes                    | 2 bits per cell, one per half       | 0.07 MB   |
| Mesh, up to 200k         | 2-byte positions per tile, 1 tag    | 2.1 MB    |
| Mesh search tree         | about 8 bytes per triangle          | 1.6 MB    |
| Simple shapes, up to 10k | box, cylinder, capsule, 24 bytes    | 0.24 MB   |
| Lines and volumes        | roads, zips, lifts, winds, water,   | < 0.1 MB  |
|                          | ladders, grapple points, openings   |           |
| **One zone, one sheet**  |                                     | **~5 MB** |

- **Grid of 0.98 m:** 512 cells across 500 m, so 64 fit a tile exactly. Dunes'
  own 1025 grid is exactly half that, so its sheet can be kept sample for
  sample, at 2.1 MB for heights. Rooms with a 2 m source gain nothing from a
  finer grid and can use 1.95 m.
- **Sheets per room:** Sky Reach 0, Driftwood 3, the others 1. Caves go in the
  mesh, so they may cross and stack. A sheet is a thin skin, not solid earth,
  so being under it is allowed.
- **Triangles are one-sided and know their neighbours.** That stops snags on
  the seams inside a flat floor.
- **Tags:** road, sand, ice, wood, stone, metal, climbable, board only, ignored
  by the camera. The exporter sets "climbable" on marked walls and on natural
  rock from 50° to 100°, and it can be switched off by hand.
- **Brasscap must lose triangles:** 762k today against a limit of 200k. This is
  the biggest risk to the budget, and I haven't tried it.
- **Memory:** eight zones are about 40 MB on the server, shared by all 6,561
  cells. The client can load tiles within 250 m instead of whole zones.
- **If a tile is late,** the client holds the board level and waits for the
  server. It must never drop you through the floor. Collision tiles load before
  any picture detail.
- **Positions are a cell plus metres in the cell,** as in the master plan.

### Which Rust code

I built a throwaway test: 1,000 capsules, half at 6 m/s and half at 40, over
548,000 triangles (four stacked floors and 4,000 posts). Apple M5 Max, one
thread, on a busy machine. Median times per step for all 1,000:

| Approach                        | One 60 Hz step | One 30 Hz step |
|---------------------------------|----------------|----------------|
| Own code                        | 0.9-1.0 ms     | 1.7-2.8 ms     |
| parry3d 0.31.1 shape casts      | 7.5-9.9 ms     | 8.8-10.1 ms    |
| Rapier 0.36.1 character control | 15-16 ms       | 18-20 ms       |

Rapier did more work here: step-up and snap to the ground were on, and my own
code has neither yet. Expect our lead to shrink as it grows.

- **Same answer everywhere.** After 900 steps, every position and speed matched
  bit for bit between native ARM and WebAssembly in Node. That held for own code
  and for parry3d with `enhanced-determinism`, with and without SIMD. I did not
  run Rapier in WebAssembly.
- **WebAssembly speed:** own code took 1.9 to 2.7 ms for all 1,000 in a 30 Hz
  step, so one player costs the client about 2 or 3 microseconds.
- **Memory:** parry3d's mesh took 122 bytes a triangle, against about 19 in the
  format above.

**Recommendation: own code.** The method: gather nearby triangles once, move in
pieces of half a capsule radius, push out, slide.

- **Not Rapier.** We have no tumbling objects, so we'd pay for an engine we
  don't use. In this test, two of its steps every 33 ms would fill one core.
  Its controller also
  [does not support rotation](https://rapier.rs/docs/user_guides/rust/character_controller),
  which a board that tilts to the ground needs.
- **parry3d is the fallback, and the referee.** Use it in tests to check our
  results. If our own code keeps getting stuck or falling through, switch to
  its casts; the server can afford them if the work is split across cores.
- My test measured cost and sameness. **It did not test feel, corners or
  tunnelling through walls.**

### Server cost

Players send 60 inputs a second. The server ticks 30 times a second and runs
two movement steps per player each tick. On my laptop that is about 2 ms of
movement for 1,000 players. If a VPS core is three times slower, it is 6 ms of
a 33 ms tick, and it splits easily across cores. If needed, send updates 20
times a second and keep the movement steps at 60.

### Rules that keep client and server the same

1. One fixed step of 1/60 s, everywhere. To draw at 120 FPS, the client runs a
   throwaway half step for the picture only.
2. Inputs are whole numbers: the stick as two signed bytes, the camera angle as
   16 bits.
3. No standard `sin`, `cos`, `exp` or `powf`: Rust says their
   [precision varies by platform](https://doc.rust-lang.org/std/primitive.f32.html).
   Use the `libm` crate or a table. Plain arithmetic and `sqrt` are exact.
4. No relaxed SIMD, whose
   [results may differ](https://github.com/WebAssembly/design/blob/main/Nondeterminism.md).
   Check for NaN at the end of each step.
5. If parry3d is used, turn on `enhanced-determinism`. It
   [can't be combined with `simd8`](https://rapier.rs/docs/user_guides/rust/determinism),
   and its [changelog](https://github.com/dimforge/parry/blob/master/CHANGELOG.md)
   lists a cross-platform fix in 0.29, so use nothing older.
6. Moving floors, tides and waves come from the tick number.
7. A test replays recorded inputs in both builds and compares every step.

Matching results make corrections rare. The server still sends the true
position, so a mismatch gives a small nudge and never a broken game.

## 8. The camera

| Room         | Foot | Fastest ride       | View angle, wide / tall | Ball |
|--------------|------|--------------------|-------------------------|------|
| Pine Hollow  | 3.5  | 5.8                | 60 / 84, +5 at speed    | .24  |
| Cratefall    | 5.6  | board x1.08-1.28   | 52 / 64, board +12      | .30  |
| Signal Dunes | 4.6  | 7.6; Singer 8.1    | 52 / 76, +13 at speed   | .22  |
| Brasscap     | 4.3  | 5.6; train 10.5    | 56 / 76, horse +7.5     | .24  |
| Sky Reach    | 5.0  | board 6.6 + 2.2    | 56, board +20, boost +6 | .16+ |
| Driftwood    | 6.1  | boat x2.3          | 54 / 76, none           | .40  |
| Nalati       | 4.5  | 7.8, then 5.2      | 50 / 66, gallop to 70   | .40  |
| Mossgate     | 6.1  | x1.14, up to x1.12 | 56, +5 sprinting        | .22  |

"Ball" is the radius of the sphere swept from hero to camera. Distances are in
metres, for a wide screen. Sources, in the same order: `game/rig.ts:369,523`;
`core/camera.ts:217`; `entities/cameraRig.ts:338`; `game/camera.ts:69,185`;
`player/camera.ts:220` with `game/game.ts:514`; `game/camera.ts:65`;
`core/camera.ts:500-512`; `game/framing.ts:20` with `game/camera.ts:219,400`.

All eight sweep a ball, come in fast and ease out slowly. **Nalati has the best
trick:** past a canter the camera comes closer and lower while the view widens,
so the ground rushes by (`core/camera.ts:498`).

**Proposed:**

| Setting               | On foot     | Board, 30 to 60 m/s | In a cave       |
|-----------------------|-------------|---------------------|-----------------|
| Distance, wide / tall | 5.5 / 6.3 m | 6.8 to 5.4 m        | x0.65           |
| View angle, wide      | 56          | 64 to 80            | 60, at most 68  |
| View angle, tall      | 72          | 78 to 88            | 76, at most 82  |
| Aim point height      | 1.5 m       | 1.3 to 1.0 m        | 1.3 m           |

- **Collision:** sweep a 0.25 m ball. Move in at once and out at 3 m/s.
- **Trees:** ignore trunks under 0.7 m in radius, as Mossgate does
  (`game/camera.ts:404`), and fade them out. Otherwise a forest ride pumps in
  and out.
- **Look ahead** 0.6 s along the path, as Nalati does, and start pulling in
  before the corner.
- **Turns:** lag a little and roll up to 5°. Smooth height more than sideways
  movement, so bumps don't shake the view.
- **Dives and shafts:** tip down and look past the hero to the landing.
- **Comfort switch:** turns off the roll and the speed widening.
- It runs only on the client. The server gets the camera angle as input, no more.

## 9. What to build first

The master plan puts heroes and the board after the free-camera demo. So for now
only section 7 matters: leave room in the zone file for this collision data, and
export the real shafts. When movement starts:

1. Collision reader, Ground, Air and Slide in one plain test zone.
2. The board there, tuned until it is fun. Nothing else matters as much.
3. Pine Hollow with a real mine opening, for caves and trees. Then Brasscap.
4. Climb, Path, flow volumes and shaft air columns.
5. Swim and Glide with Driftwood and Sky Reach, then the mounts and boats.
6. Two players, then 1,000 bots.

## 10. What I could not verify

- **I ran none of the rooms.** Numbers come from reading code. Heights marked
  "about" are worked out from formulas; terrain heights were not sampled.
- **Four helper agents did most of the room reading.** I checked about 100 of
  their citations against the files. Some were a few lines out and I fixed the
  ones I saw. Others may still be slightly out.
- **Some sources name a file with no line,** where I had no exact line.
- **Collider totals** are known only for Pine Hollow (a comment) and Nalati.
- **Road bends were not measured,** so I can't say which roads allow 45 m/s.
  I doubt Pine's spiral crag road or Nalati's Dragon road will.
- **Proposed speeds, the wall launch and the camera settings** are untested.
- **The 5 MB size** is arithmetic. No zone has been exported, and cutting
  Brasscap to 200k triangles without spoiling the ride is unproven.
- **The speed test** used made-up ground on a busy laptop. I did not test a VPS,
  an x86 processor, a phone, Safari or Chrome. "Three times slower" is a guess.
  Rapier and parry3d ran close to their defaults, so tuning might narrow the
  gap.
- **The Rapier faults** are from the rooms' own notes on the JavaScript 0.21
  package. They may be fixed in the current Rust version.
- **Real openings** for the four rooms with teleports: I haven't checked that a
  shaft can be cut to each without crossing something else.
