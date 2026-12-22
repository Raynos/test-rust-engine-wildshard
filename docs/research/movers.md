# Movers and zone logic: everything that moves, and what Engine 2 needs

> Written by: Claude, 2026-12-22. Read-only study. Words used on purpose:
> **measured** (I ran it), **read** (in code or a report, not re-run),
> **computed** (arithmetic from those), **inferred** (my judgement),
> **proposed** (my design). Speeds and sizes in the inventory are read.

## 1. The short version

1. **93 kinds of moving or traversal part** exist in the rooms and live zones,
   184 instances (counted by hand; expect a few missed). **Five general
   primitives cover 85 of the 93.** Eight need the zone's own code, and four of
   those eight are in Cratefall.
2. **The five:** Track (moves by the clock), Switch (a move that something
   starts), Flow (a volume or surface that pushes you), Line (a fixed thing you
   travel along or hold), Craft (something you steer). Parts can be **linked**,
   so a rope stretches with its lift.
3. **A fixed list isn't enough, so zones get code.** One sandboxed WASM module
   per zone, built on general entities. It can start, stop and place movers.
   The engine still does collision, carrying riders and networking.
4. **Track movers cost no network traffic.** Position is a formula of the server
   tick, so every client and the server agree, and a sleeping zone needs no
   catch-up. **Switch movers cost one small message per start.**
5. **WASM host V2 is finished and live, not parked.** All 31 rows were done by
   2026-12-08 and production runs it. Its sandbox and fuel are worth keeping.
   Its named commands, small fixed limits and 10 Hz delay are not.
6. **Far movers keep moving.** A 3 m slider matters out to about 3 km, a whale
   or train to 20 km and more. This costs about 0.1 to 0.4 ms a frame.
7. **The first God-mode demo should show every Track mover,** with no
   collision. Switches, riding and zone code come with the traversal stage.

**Two lines in the current documents need correcting.** `shard-format.md` says
"Lifts follow a formula of server time, so nothing needs a script". That holds
for Tracks only: 25 kinds are started by something, and 8 need code. The master
plan's "No code" should become "no code that God mode has to run".

## 2. The inventory

How to read a line: name, count, the primitive that covers it, its motion, how
players and other parts are involved, then the source. Paths are relative to the
room's `src`. "Solid" means it has collision. Bosses, NPCs and pickups are out.

### Cratefall (`showcase-zone-clean-room/src`)

- **Sliding platforms** x3. Track. Sine, 3.2 m each way, peak 3.7 to 4.5 m/s. Ridden; solid. [world/west/moversrun.ts:250]
- **Course lift with telescoping rams**. Track. 4.5 m, 7.5 s loop with holds; rams follow the deck. Ridden; solid; acts on other parts. [world/west/moversrun.ts:253-269]
- **Orbiting platforms** x2. Track. Circle r 4 m, 0.62 rad/s, 2.5 m/s. Ridden; solid. [world/west/moversrun.ts:281]
- **Conveyor belts** x2. Flow. Surface speed -2.8 and 5.2 m/s; belt itself stands still. Ridden; solid. [world/west/moversrun.ts:229-243]
- **Vault shuttles** x3. Track. Loops of 7, 9 and 9 s. Ridden; solid. [world/vault.ts:552]
- **Vault gallery lift**. Track. 4.8 m, 8 s loop. Ridden; solid. [world/vault.ts:552-580]
- **Vault express lift**. Switch. 8.7 m, 9 s loop; dead until the gallery is reached. Ridden; solid; a player starts or changes it. [world/vault.ts:552-580]
- **Vault double doors** x4. Switch. Slide; collider switched off when open. Solid; a player starts or changes it. [world/vault.ts:594-634]
- **Transfer lift doors**. Switch. Folding doors, then fade and teleport. Solid; a player starts or changes it. [world/transferlift.ts]
- **Workings jib crane and hoist** x2. **Zone code**. Player queues crane moves (0.5 to 2.2 s each); hoist rises 7 m only when 6 t is on the counterweight. Ridden; solid; a player starts or changes it; acts on other parts. [world/workings.ts:210-330]
- **Drowned Locks**. **Zone code**. Paddles, two gates, water at 0.6 m/s, a pontoon that floats on it; each blocks the others. Ridden; solid; a player starts or changes it; acts on other parts. [world/locks.ts:48-300]
- **Ball run, weight plates, portcullis**. **Zone code**. 11 loose bodies, 3 plates, gate 1.5 s up, 0.8 s down. Solid; a player starts or changes it; acts on other parts. [world/west/physics.ts:222-471]
- **See-saws** x2. **Zone code**. Tilt to 0.22 rad from the torque of whoever stands on them. Ridden; solid; a player starts or changes it; acts on other parts. [world/west/physics.ts:222-471]
- **Rope bridges (19 plank movers)** x2. Track. Sine sway plus a dip under the player's weight. Ridden; solid; a player starts or changes it. [world/west/climb.ts:328-452]
- **Wagon hoist crane**. Switch. 3 berths, moves of 3.2 to 11.25 s; stops lowering if someone is below. Solid; a player starts or changes it. [world/wagon-hoist.ts:20-117]
- **Berth crane**. Track. 49 s loop of 13 poses; ropes and drums follow. Solid. [world/dressing/berth-crane.ts:155-195]
- **Freighter and its crates**. Track. Every 210 s at 24 m/s, 760 m each way, so it leaves the zone. Solid. [world/vista/traffic.ts]
- **Cargo drones**. Track. Random curves at 12 to 17 m/s with stops. Look only. [world/vista/traffic.ts]
- **Mainspring, clock, shift bell and other turning dressing** x4. Track. Constant spin or damped swing. Look only. [world/mainspring.ts:214, world/shiftbell.ts:164]
- **Range targets on lanes**. Track. Back and forth on a lane. Solid; a player starts or changes it. [world/west/range.ts:227]
- **Band gates, freight gate, arena door** x3. Switch. Rise with ease; wire and drum follow the blade. Solid; a player starts or changes it. [world/east.ts:405, world/freightgate.ts:222, world/arena.ts:455]
- **Zipline**. Line. 150 m; slope pull 15, drag 0.006 v2, least 4 m/s, about 20. Ridden; a player starts or changes it. [world/west/grapple.ts:395-430]
- **Grapple rings, ladders and climb walls, grind rails** x3. Line. 44 rings; 5+ climb faces at 2.7 to 5 m/s; 5 rails. Ridden; a player starts or changes it. [data/hooks.ts:13, west/climb.ts:217, west/hover.ts:232]
- **Hoverboard and horse** x2. Craft. 13 to 19 and 14.4 m/s. Ridden; solid; a player starts or changes it. [west/mounts.ts:40, :299]

### Pine Hollow (`pine-hollow-clean-room/src`)

- **Whisper Lift and Deep Lift** x2. Switch. 77 and 84 m at 7 m/s, 2.5 s ease. Ridden; a player starts or changes it. [game/data/rides.ts:43, :51]
- **Glimmerdeep mine cart and canoe** x2. Switch. Path rides at 14 and 7 m/s. Ridden; a player starts or changes it. [game/data/rides.ts:35, :59]
- **Fire-Line zipline**. Line. 18 m/s. Ridden; a player starts or changes it. [game/data/rides.ts:64]
- **Hinged doors**. Switch. 1.5 rad, opens away from you, never sweeps anyone, shuts after 4 s. Solid; a player starts or changes it. [world/swing.ts:12-27]
- **Road cart**. Track. Metres along the lodge road. Solid. [game/roadcart.ts]
- **Horse, elk, ram**. Craft. 8 to 10.8 m/s. Ridden; solid; a player starts or changes it. [game/mountlogic.ts:20]

### Signal Dunes (`signal-dunes-clean-room/src`)

- **Pulpit windlass**. Switch. 2.2 s out, 5.7 s down, 58 m; refuses if the way is not clear. Ridden; a player starts or changes it. [worldlogic/pulpitHoist.ts:16-90]
- **Undercroft doors**. Switch. Sink in 2.2 s; collider switches at once. Solid. [render/dungeonVisual.ts:502, dungeon/dungeon.ts:225]
- **Breaking floor**. Switch. Shakes, drops, rebuilds after 25 s when nobody is there. Ridden; solid; a player starts or changes it. [dungeon/dungeon.ts:796-830]
- **Caravans**. Track. 1.5 m/s round a road loop, rests of 10 to 30 s, followers string out. Solid. [mounts/caravans.ts:1-60]
- **The Singer sandworm**. **Zone code**. 90 m, 10 to 24 m/s, steered, dives and breaches; ground on a bending body. Ridden; solid; a player starts or changes it. [mounts/singer.ts:95-130, :1027]
- **Whip climbs**. Line. 30 m/s pull. Ridden; a player starts or changes it. [world/climbs.ts:16]
- **Lastwater chute**. Flow. Water slide. Ridden; a player starts or changes it. [world/watchRun.ts]
- **Camel**. Craft. 11.5 m/s. Ridden; solid; a player starts or changes it. [mounts/camel.ts:31]

### Brasscap (`brasscap-clean-room/src`)

- **Long Drop, Powder Hoist, three mine cages** x5. Switch. 2 or 3 stops, 9 to 17 m/s, up to 228 m; gates and a block in the empty shaft. Ridden; solid; a player starts or changes it. [game/ride-solids.ts:31-60]
- **The train, eight cars**. Track. Loop at 12.8 m/s, 5.2 through the halt; you fight on the roofs. Ridden; solid. [game/train.ts:1-60, :655-685]
- **The train with a player at the throttle**. Craft. 4 to 27 m/s. Ridden; solid; a player starts or changes it. [game/train.ts:657]
- **Handcar**. Craft. 6.6 to 12.2 m/s from pumping in rhythm; the train smashes it. Ridden; solid; a player starts or changes it; acts on other parts. [game/handcar-logic.ts:9-32]
- **Ore cart**. Craft. Gravity 14, tips on bends, braked at the end; about 20 m/s. Ridden; solid; a player starts or changes it. [game/carts-logic.ts:4-45]
- **Mission door**. Switch. Two leaves. Solid; a player starts or changes it. [game/mission.ts:60]
- **Longrope and Old Wire ziplines** x2. Line. 6.5 to 21 m/s. Ridden; a player starts or changes it. [game/zipline-logic.ts:12]
- **Ladders and lariat bluff** x2. Line. Climb; 15 m/s throw. Ridden; a player starts or changes it. [game/ladders-logic.ts:3, world/lariat.ts:36]
- **Horse**. Craft. 13 to 15.5 m/s. Ridden; solid; a player starts or changes it. [game/horse-logic.ts:10]

### Sky Reach (`sky-reach-clean-room/src`)

- **Old Mossback, the whale**. Track. 1,015 m lap at 9 m/s, two stops of 26 and 34 s; 166 m long. Ridden; solid. [world/zoneMovers.ts:46-72, :310-385]
- **The Cinder Gull, pirate airship**. Track. 300 s lap, bob 0.5 m; four decks. Ridden; solid; acts on other parts. [world/zoneCrown.ts:76-157]
- **Gull hatches and yard gangway** x3. Switch. Hinge on a moving ship. Ridden; solid; a player starts or changes it. [world/gull/machinery.ts:18-39]
- **Kitewick, the flying town**. **Zone code**. A voyage of several phases that waits for its escort. Ridden; solid; a player starts or changes it; acts on other parts. [world/kitewickJourney.ts:640-730]
- **Kitewick ferry**. Track. Three legs with rests, already a pure formula of time. Ridden; solid. [world/zoneExtras.ts:84-125]
- **Merchant balloon and night fisher** x2. Track. Bob on the spot. Ridden; solid. [world/kitewick/merchant.ts:11, world/windfall/skiff.ts:195]
- **Rootvault lift**. Switch. 153 m at 10 m/s. Ridden; a player starts or changes it. [game/director/rootvaultLift.ts:60]
- **Windskiffs** x2. Craft. 21 or 26 m/s, fly anywhere, drift home when left. Ridden; solid; a player starts or changes it. [world/zoneExtras.ts:318-356]
- **Great Updraft, Fisher lift, Keel current, Underglow vents** x4. Flow. Columns at 20 to 30 m/s. Ridden; a player starts or changes it. [world/layout.ts:158, zoneDeep.ts:146-182, underglow.ts:12]
- **Wind rivers and roads** x3. Flow. 26 to 30 m/s along a curved tube. Ridden; a player starts or changes it. [world/zoneHigh.ts:135, zoneCrown.ts:267, zoneDeep.ts:274]
- **Gust vents**. Flow. Scripted arc to a landing. Ridden; a player starts or changes it. [world/zone.ts:590]
- **Windmills and turning chimes** x2. Track. 0.55 and 0.9 rad/s. Look only. [world/zone.ts:585]

### Driftwood (`driftwood-clean-room/src`)

- **The Grinning Gull, pirate ship**. Track. Route at 6 m/s, heaves and rolls with the sea. Ridden; solid; acts on other parts. [game/setpieces.ts:640-778]
- **Tide and waves**. Track. Sum of waves; boats and swimmers read it. Ridden; solid; acts on other parts. [world/sea.ts]
- **Bubble risers** x11. Flow. 15 and 22 m/s. Ridden; a player starts or changes it. [sim/quests/content/traversal.ts:31-41]
- **Volcano vents** x5. Flow. 14 to 16 m/s. Ridden; a player starts or changes it. [sim/quests/content/traversal.ts:134-138]
- **Root lifts** x3. Switch. Path rides of 6 to 8 s. Ridden; a player starts or changes it. [game/traversal.ts:36-42]
- **Diving bell**. Switch. 10 s each way, carries the boat. Ridden; solid; a player starts or changes it; acts on other parts. [game/traversal.ts:66]
- **The Maelstrom**. **Zone code**. 13 s spiral that captures the player's boat. Ridden; a player starts or changes it; acts on other parts. [game/setpieces.ts:66-88]
- **Storm fronts and waterspouts**. **Zone code**. Random fronts every 300 to 480 s, spouts that throw you. Ridden; a player starts or changes it. [game/setpieces.ts:89-105]
- **Ziplines** x6. Line. Up to 22 m/s, some with a climb first. Ridden; a player starts or changes it. [sim/quests/content/traversal.ts:96-130]
- **Sailboat and manta** x2. Craft. 13 to 17 and 15 to 24 m/s. Ridden; solid; a player starts or changes it. [game/boat.ts:19, game/traversal.ts:50]

### Nalati (`nalati-clean-room/src`)

- **Barrow gold door**. Switch. Sinks 4.3 m in 3.4 s. Solid; a player starts or changes it. [world/barrow.ts:738-760]
- **Horse**. Craft. 14.8 to 17.8 m/s. Ridden; solid; a player starts or changes it. [actors/gait.ts:63]
- **Climb ledges**. Line. Rock ledges. Ridden; a player starts or changes it. [data/climbs.ts:89]

### Mossgate (`mossgate-clean-room/src`)

- **Root lift**. Switch. 9.5 s ride, 7 s when called. Ridden; solid; a player starts or changes it. [game/underhill.ts:192, :305-335]
- **Great Oak's lid**. Switch. Roots part, you fall 38 m. Solid; a player starts or changes it. [game/underhill.ts:28-40]
- **Stair bar**. Switch. Solid for a hero who has not reached its chapter. Solid; a player starts or changes it. [game/stairbar.ts:1-60]
- **Walking Hill**. Track. 230 m loop at 3.3 m/s, kneels to let you on. Ridden. [game/happenings.ts:50, :654-717]
- **Mill wheel**. Track. Constant spin. Look only. [world/mill.ts:332, game/world.ts:126]
- **Bounce caps** x5. Flow. Launch at 7 to 16 m/s. Ridden; a player starts or changes it. [world/undergrowth.ts:570-684]
- **Warm vents and updraft chimney** x2. Flow. 8 to 30 m/s. Ridden; a player starts or changes it. [game/underhill.ts:23, game/updraftride.ts:24]
- **Quarry bucket, millrace barrel, reed raft** x3. Switch. Path rides at 5.8 to 7 m/s. Ridden; a player starts or changes it. [world/giantQuarry.ts:59, world/dressing-meadow.ts:18]
- **Rope lifts, root zips, crag ropes** x3. Line. 6 to 11 m/s. Ridden; a player starts or changes it. [world/giant.ts:193, world/undergrowth.ts:714]
- **Root swings** x5. Line. 13 m pendulums you pump. Ridden; a player starts or changes it. [world/undergrowth.ts:711, game/rigs.ts:58]
- **Boar**. Craft. 12.5 to 19.5 m/s. Ridden; solid; a player starts or changes it. [game/travel.ts:19]

### Nine Dragon, new version (`nine-dragon-clean-room/src`)

- **Monorail, three cars**. Track. 20 m/s, 9 s stops, four stations; doors slide; waits for people. Ridden; solid; a player starts or changes it. [core/rides.ts, world/open-rides.ts:27]
- **Throat Lift, archive lift, switch-house lift, rack lift** x4. Switch. 8 m/s, 3 m/s2; goes 1.5 s after you step in. Ridden; solid; a player starts or changes it. [metrics.ts:107-113, places/stack/archive.ts:35]
- **Freight trolley**. Craft. To 14 m/s on a track with a switch. Ridden; solid; a player starts or changes it. [chapter/trolley.ts:27, places/stack/trolley.ts]
- **Delivery drones**. Track. 5.2 m/s on lanes with stops; they dodge people. A player starts or changes it. [town/drones.ts:9-13]
- **Foundry loops, fans, kites** x3. Track. Key loops and spins. Look only. [cityscape/prop-motion.ts, look/street-soffit.ts:164]
- **Grapple anchors**. Line. 14 to 40 m/s. Ridden; a player starts or changes it. [metrics.ts:96-100]

### The live zones (`wildshard/shard-*`)

- **Driftwood boat**. Track. Five boxes on waves. Ridden; solid. [shard-driftwood movers.json]
- **Sky Reach islets, hinge bridge and gates** x9. Switch. Rise 25 m in 13 to 26 s; hinge; four gates. Ridden; solid; a player starts or changes it. [shard-sky-reach movers.json]
- **Dunes well bucket, Pine canoe, Mossgate lift, Brasscap side door** x4. Switch. Clips started by a player. Ridden; solid; a player starts or changes it. [shard-dunes generators/bucket.ts:9, shard-pine-hollow generators/canoe.ts:26]
- **Nine Dragon V1 monorail, gondola, drones** x3. Track. Formulas of the clock in zone WASM; look only. Look only. [shard-nine-dragon behaviour/movers.as]

### What the live engine has today (read)

Paths are under `wildshard/engine/src/shared` unless noted.

| System         | How it moves                | File                        |
|----------------|-----------------------------|-----------------------------|
| Mover drivers  | static, track, winch,       | `engine/sim/moverMotion.ts` |
|                | waves, pendulum, follow,    |                             |
|                | steer                       |                             |
| Mover server   | up to 32 a host, each tick  | `server/game/movers/`       |
| Zipline        | slope law, sagging cable    | `cableTraversal.ts`         |
| Ladder         | fixed climb speed           | `game/shardfile/ladder.ts`  |
| Grapple        | hook states, 22 m/s         | `game/grapple/sim.ts`       |
| Riding         | 38-word state on the wire   | `game/riding/physics.ts`    |
| Socket lift    | up to 32 points             | `SHARDFILE.md:1523`         |
| Lantern swings | damped swing, look only     | `client/.../swings.ts`      |

What limits it: 32 movers a host; positions clamped to 250 m, so nothing can
leave its zone; most drivers add up `dt` each tick, so position depends on
history; and every mover steps even when nobody is near. Ladder, zipline,
grapple and riding each have their own save format, wire state and view.

## 3. The primitives

| Primitive | Kinds | Instances | What it is                       |
|-----------|------:|----------:|----------------------------------|
| Track     |    28 |        43 | pose = formula of the tick       |
| Switch    |    25 |        56 | a clip between stops, started    |
| Craft     |    12 |        15 | a body someone steers            |
| Line      |    11 |        26 | fixed points you ride or hold    |
| Flow      |     9 |        34 | a push inside a box or on a face |
| Zone code |     8 |        10 | none of the above                |
| **Total** |**93** |   **184** |                                  |

Some instances are groups: Cratefall's 44 grapple rings count once, and its 19
bridge planks count as 2 bridges. Section 7 counts the planks.

**Track.** One of: keys on a timeline, a path with speeds and stops, a sine, an
orbit, a spin, a sum of waves. They can be added together. Every period is a
whole number of 1/60 s ticks, so a loop is exact for ever. Randomness comes from
a stored seed. Sky Reach's ferry is already written this way.

**Switch.** Named stops, and a clip between each pair. Started by a button,
standing on it, entering a volume, a signal, or zone code. Options: return after a
time, wait if someone is in the way, turn its collider on or off at a point in the
clip, and "personal", where each player has their own (Pine's rides, Mossgate's
stair bar).

**Flow.** A box, tube or surface with a velocity: belts, updrafts, wind rivers,
currents, bounce caps. It can ride on a mover.

**Line.** Zip cables, ladders, climb faces, grind rails, grapple rings, swing
pivots. The line stands still; the player's own movement state does the moving,
as `traversal.md` proposes.

**Craft.** Steered on ground, water, air or a rail: mounts, boats, skiffs, the
handcar, the ore cart and the driven train.

**Links** are a modifier on any of them: "this part's height, turn or stretch
follows that mover's value". Rams, ropes, drums and trolleys need nothing else.

### The eight that need zone code

| Part                   | Why no primitive fits                       |
|------------------------|---------------------------------------------|
| Workings crane, hoist  | a queue of moves; hoist depends on weights  |
| Drowned Locks          | gates, water and pontoon block each other   |
| Ball run and plates    | loose bodies pushed around; needs physics   |
| See-saws               | tilt from where players stand               |
| Singer sandworm        | walkable ground on a long, bending body     |
| Kitewick flying town   | a voyage in phases that waits for others    |
| The Maelstrom          | takes over a player's boat for 13 s         |
| Storms and waterspouts | fronts appear at random and roam            |

**One of these needs more than code.** The ball run needs a loose-body
simulation, which `traversal.md`'s capsule code isn't. I'd leave loose bodies out of
the traversal stage and list Cratefall's yard as incomplete. The other seven only
need code that sets poses, levels and pushes.

### Parts that fit only after a change

These wait for "the player", or react to them, which doesn't work with many:

- **The whale** pauses, hurries and waits by quest state
  (`zoneMovers.ts:313-385`). It becomes a fixed lap with fixed stops.
- **Nine Dragon's monorail** waits if a person is in the way
  (`core/rides.ts:1-10`). It becomes a timetable that pushes people clear.
- **Walking Hill** kneels when you come near. It kneels on a timetable.
- **Delivery drones** dodge people. They stop dodging.
- **Rope bridges** dip under your weight. The dip becomes a visual effect; the
  collision keeps only the clocked sway.
- **Cratefall's cargo drones** choose random routes. They get a seed.

## 4. How it works (proposed)

### Three kinds of truth

| Layer    | Who decides            | On the wire            | Used by     |
|----------|------------------------|------------------------|-------------|
| Clock    | nobody: `f(tick)`      | nothing                | Track, Flow |
| Event    | the server             | start tick, clip, stop | Switch      |
| Live     | server, or the steerer | pose, each update      | Craft, code |

- **Clock.** The server and all clients share one tick number. Late joiners are
  right at once, and so is a zone that slept an hour.
- **Event.** The record is about 16 bytes: mover, clip, start tick, start
  position in the clip. The pose is still a formula from the start tick, so a late
  joiner needs only the last event.
- **Live.** Sent like a player. This is the expensive kind, so few are allowed.

**Starting a Switch without a visible jump.** The server stamps the start about
100 ms in the future (6 ticks). The presser hears the click at once, and most
clients have the message before the platform moves. A late one eases in.

**A Switch may wait; a Track may not.** "Stop if someone is underneath" (the wagon
hoist, hinged doors, Nine Dragon's lifts) makes a position depend on people. So
only the server can decide it, and it sends a hold and a resume. A Track instead
pushes people aside. If that would crush them, they go back to their last safe spot.

### Each 1/60 s step, in this order

1. Zone code runs if it is due, and its commands are applied.
2. Every nearby mover gets its pose for this tick and the next.
3. Riders move by exactly what their floor moved, turning included. Anyone in the
   way is pushed.
4. Players move, against movers in their new place.

Getting this order wrong has already cost two rooms: Driftwood's notes warn that
riders would be carried twice (`game/setpieces.ts:12-16`), and in Brasscap, Rapier
dragged riders by its own estimate (`game/train.ts:144`).

- **Collision:** a mover's collision shape never changes. The player's capsule is
  moved into the mover's own space and tested there. Limit: 0.5 m a tick (30 m/s).
- **Prediction:** your own client computes the floor for the same tick as your
  own movement, so Tracks and started Switches can be ridden with no delay.
- **Riders on the wire:** a player on a mover is sent as "mover, place on its deck",
  not as a world position. Otherwise other people slide about on a fast train,
  because you see them about 100 ms in the past and the train in the present.
- **Leaving:** jumping off keeps the floor's speed.
- **Drawing between ticks:** decks and heroes both blend between the same two
  ticks. If the deck used exact time and the hero didn't, feet would slip.

### Pages, borders and distance

- **A mover belongs to one home cell.** Its position is home cell plus metres, so
  it can travel over the border. The freighter needs this today.
- **The file stores its swept box,** the space it can ever fill. Streaming and
  culling use that. If it crosses a border, `world.wsworld` lists it for the
  neighbours, so it is there even when its home zone isn't loaded.
- **Its home zone need not be awake.** A Track is only a formula and its data.
- **Switches stay within 64 m of their home cell.** Longer trips are Tracks or
  Craft.
- **Do they move at 2 km? Yes, if you could see it.** The plan's limit is an error
  of distance / 1,000. So a mover matters out to 1,000 times the smaller of its
  size and its travel: a 3 m slider to 3 km, a door to about 2 km, the 166 m whale
  across the visible world. Beyond that it is drawn at rest.
- **Far Switches** show their last known stop. Nobody is told about a door 5 km
  away.

## 5. WASM host V2: what it is and what it taught us

### Its real state

The November strategy document called it parked. That is out of date (all read):

| Date        | What happened                                          |
|-------------|--------------------------------------------------------|
| 10-20       | designed, with two rounds of council review            |
| late 10     | core built                                             |
| 11-04       | work stopped                                           |
| 12-05       | Jake approved; three agents built it                   |
| 12-07       | proved on staging, desktop and phone (v0.1.129)        |
| 12-08       | last row done: 31 of 31; V0 and V1 deleted             |
| 12-18       | HOST-AUDIT closed; engine v0.1.159 in production       |

Every live zone's scripts are V2, and a test fails if an older one appears.

### What it is

A zone ships AssemblyScript compiled to WASM. The module imports **only its
memory**. The host writes one block of input, makes one call, and reads back one
block of commands.

| Lane    | Rate                | Runs on      | Memory between calls |
|---------|---------------------|--------------|----------------------|
| sim     | 10 Hz, or 30 with a | server       | wiped                |
|         | written reason      |              |                      |
| project | when the host asks  | server, page | wiped                |
| view    | every frame         | page         | kept                 |

- **Calls.** A decision script hears about 25 events (tick, timer, hit, enter,
  signal, woke), has about 30 reads, and can give about 30 commands: move, strike,
  spawn, flag, timer, signal, reward, sound cue, place a body, collider on or off.
- **Fuel.** The compiler inserts instruction counting inside the module. The budget
  is 400,000 a call for decisions (2 M at most) and 8 M a tick. Running out is a
  trap.
- **Sandbox.** The host checks the bytes before running: no other imports, no
  recursion, call depth 64, no SIMD or threads, 1 to 4 pages of 64 KiB, and the
  fuel code must be intact. Every output is range-checked.
- **Failure.** Any fault stops that call. Three switch off that module, never the
  zone.
- **State.** Up to 16 named numbers, kept by the host. Guest memory is never saved.
- **Questions.** If a script needs a fact it wasn't given, it notes the miss, the
  host answers, and the whole call runs again, up to 16 times.
- **Determinism.** 832 recorded calls replayed byte for byte the same in Node and
  WebKit, fuel included. Rust's Wasmtime has not been tried.
- **Wake-up.** A script can hear how many seconds its zone slept.

### Measured cost (their measurements, read)

| What                                  | Result                        |
|---------------------------------------|-------------------------------|
| Demo, 20 scripts, iOS Simulator       | p99 0.92 ms a frame (bar: 1)  |
| Demo, 40 scripts                      | p99 1.66 ms: missed           |
| Server, 32 players, Nalati            | p99 0.41 to 0.61 ms a tick    |
| Server, 32 players, Pine              | p99 0.20 to 0.35 ms a tick    |
| One call, guest part only             | 0.25 to 1.19 us               |
| One call with the host's work         | 5.7 to 7.3 us (Simulator)     |
| Wiping 64 KiB before a call           | 0.75 to 1.2 us                |
| 8 M fuel, on the MacBook              | 0.13 to 0.38 ms               |

**The guest was never the slow part.** In Nalati's profile, WASM itself was
0.031 ms of 0.36 ms of script time, 9%. The rest was JavaScript filling, checking
and copying blocks. A Rust host should remove most of that (inferred).

### What zones wrote with it

About 9,150 lines of AssemblyScript in nine repos (measured with `wc`): Nalati
5,226, Pine 2,543, Driftwood 694, the demo 240, and under 125 each in five others.
Nearly all of it is bosses, herds, taming, weather and quests. **Movement is almost
absent:** Driftwood's bridge sway (camera only), Nine Dragon's monorail, gondola and
drones (look only), and the demo's strolling dummy.

### What hurt

1. **Named commands.** 14 of the 17 "world actions" are for taming horses: trust,
   lead, bond, breaking (`scriptActionsV2.ts`). A zone with a new idea needs a new
   engine release.
2. **No mover command at all.** "A mover is native and driven by motion data."
   Guest-driven movers existed in V0 and were retired.
3. **10 Hz, and results land a tick later.** Fights that must react inside a step
   needed a separate kind of script (encounter brains, format 0.113).
4. **Small fixed limits.** Pine's module fills 256 of 256 channels, so its quest
   chain had to reuse another one's. Nine modules a zone forced three programs into
   one. The demo's first upload was refused at 128 commands a tick.
5. **Seven kinds of host,** each with its own block layout and limits: about
   7,300 lines of host code (measured, some tests included).
6. **Commands with no owner.** `impulse` and `weather` are in the interface, but
   nothing carries them out, so they're refused at install (`SCRIPT-ABI.md:414`).
7. **Everything on the same tick.** Work bunched on every sixth tick until modules
   and players were spread out.
8. **What you stand on must be what the server runs.** The rope bridge was built from
   client-only data, so players fell through. That one predates V2.

### Keep, change, drop

**Keep:** fuel counted inside the WASM; the byte check before running; one call per
module per step; wiping memory before a sim call; three faults and it is off;
spreading modules over ticks; the replay test; the wake-up event.

**Change:**

| From                           | To                                    |
|--------------------------------|---------------------------------------|
| 16 numbers of state            | one typed block, up to 4 KB           |
| 10 Hz, 30 with a reason        | on event, 10, 30 or 60 Hz             |
| misses, then run it all again  | a few direct, read-only questions     |
| server only                    | also predicted, where declared        |
| nearest 8 players              | players in volumes the zone names     |
| three lanes                    | two entries: `step` and `view`        |

**Drop:** named mechanics, the seven hosts, the 256-channel tables, and zone names
in the engine.

## 6. Engine 2's zone logic (proposed)

### Built on entities, not mechanics

A zone's TypeScript names its entities. Each has any of these parts: place, mesh,
collider, motion, volume, flow, line, seat, light and state. The WASM module sees
those parts and nothing called "lift" or "horse".

| Entry                  | Where               | Rate             |
|------------------------|---------------------|------------------|
| `step(tick, fuel)`     | server; client too  | on event, or 10, |
|                        | if it moves players | 30 or 60 Hz      |
| `view(time, fuel)`     | client only         | each frame       |

**It is given:** the tick, its state block, events (entered, left, used, landed on,
clip ended, timer, signal, woke), and the players inside volumes it named, with
their button presses.

**It can say**, in about a dozen commands:

| Command                          | Example                            |
|----------------------------------|------------------------------------|
| play, hold, resume a clip        | start the hoist, stop the gate     |
| set a pose for the next tick     | see-saw, worm segment, water level |
| set a part's value or turn it on | collider off, belt reversed        |
| spawn, remove a declared prefab  | a waterspout                       |
| attach, detach                   | load on the crane hook             |
| push a player, seat a player     | a throw; the Maelstrom's boat      |
| signal, timer, cue               | open that gate; play that sound    |

**It can ask** a few read-only questions during the call: cast a ray, find ground
height, list what overlaps a box, get a mover's pose. Each costs a set amount of
fuel. This loosens V2's memory-only rule. Its reason was that every loop called out
to pay fuel; a few questions a call don't have that cost.

**Set-a-pose is what V2 lacked.** The script says where the thing goes and the
engine does the rest: collider, riders, network and drawing. Poses are written one
tick ahead, stay under 0.5 m a tick, and count against the Live allowance.

**Prediction.** If zone code can move a player, the client runs the same `step` on
the same inputs, and the server's answer wins. To redo a few ticks, the client
restores the state block, which is why it is small.

**Most zones shouldn't need WASM.** Tracks, Switches and links are plain data.
Signals between Switches ("open when both plates are down") can be a small state
table built from TypeScript. Code is for the last 10%.

### Which language

| Choice             | For                          | Against              |
|--------------------|------------------------------|----------------------|
| **AssemblyScript** | TypeScript syntax; small;    | not real TypeScript; |
|                    | the compiler, fuel and check | small community      |
|                    | tools exist                  |                      |
| Rust               | same as the engine; fast     | a second language    |
|                    |                              | for zone authors     |
| Real TypeScript in | no new language              | an interpreter in    |
| a script engine    |                              | every zone; slow     |

**Pick AssemblyScript first,** with an interface that any language can target, so
Rust can follow. The zone stays one project: `zone.ts` builds the data and a logic
file holds the behaviour. The CLI generates typed names, so a misspelled entity is a
build error. The third option's size and speed are inferred.

### How the engine calls it

**Server, in Rust.** Wasmtime compiles each module once, at upload, to machine code.
Zones then load without compiling. Keep our own in-module fuel instead of
Wasmtime's: a browser has none, and both sides must stop at the same instruction.
Wasmtime's docs list what else must be fixed: NaN bits, relaxed SIMD, memory growth.

**Browser.** An engine written in WASM can't run WASM inside itself. The browser
makes a second instance beside it, and calls go between them. The two have separate
memories, which is the sandbox, so bytes must be copied. I measured the routes in
V8 (Node 24) and JavaScriptCore (Bun), M5 Max, best of many runs, on a busy Mac:

| Route, one call                    | V8        | JavaScriptCore |
|------------------------------------|----------:|---------------:|
| No data, through a JS function     |     10 ns |        not run |
| No data, direct through a table    |      3 ns |        not run |
| 256 bytes each way, JS copies      |    158 ns |         140 ns |
| 256 bytes each way, WASM bridge    |     19 ns |          31 ns |
| 4 KB each way, JS copies           |    302 ns |         285 ns |
| 4 KB each way, WASM bridge         |    136 ns |         152 ns |

**The bridge** is a 103-byte generated module that can see both memories. It copies
the input in, calls the zone, and copies the result out, with no JavaScript. It
needs the multi-memory feature. Chrome has it from version 120. caniuse still lists
iOS Safari 26.5 without it, so **plan on the JavaScript route for the iPhone**. At
one call per zone per tick, either is far too small to matter.

### Streaming modules in and out

Measured in V8 on the same busy Mac, with a real 79 KB module (Pine's; 15 KB zipped):

| Step                               | Time    |
|------------------------------------|--------:|
| Compile, V8's default (on demand)  |  0.3 ms |
| Compile all of it, quick compiler  |  3.2 ms |
| Compile all of it, best compiler   |   37 ms |
| Create an instance                 | 0.02 ms |

1. The download worker fetches the module with the zone, checks its hash and bytes,
   compiles it there, and passes the compiled module to the engine's worker. It never
   compiles on the drawing thread. "On demand" puts some work into the first call, so
   the download worker also makes one warm-up call.
2. Logic loads for zones within about one cell, before the player arrives. It is
   **not** loaded for the far view, nor in God mode.
3. Memories come from a fixed pool of 64 KiB blocks, wiped and reused. V2's team found
   that iOS runs a full garbage collection for each new one.
4. Leaving: drop the instance, module and table slot, and return the memory. The
   browser frees the code when it likes, so the long flight must check that it does.

**With 6,561 different zones:** at most one module a zone, 64 KB (hard limit 128). The
client holds about 9, so roughly 0.6 MB of memory plus code. All 6,561 at 15 KB zipped
is about 100 MB of server storage, and only awake zones have an instance.

## 7. Budgets

### How many movers

| Place                                | Count | How known          |
|--------------------------------------|------:|--------------------|
| Cratefall, bodies in its mover list  |    32 | counted            |
| ...of them bridge planks             |    19 | counted            |
| Largest live zone, Sky Reach         |    12 | measured from file |
| Average of nine rooms, no planks     |   ~12 | computed           |
| **Limit per zone** (proposed)        |   256 | budget for 64      |
| **Limit near a player** (proposed)   |   128 | budget for 32      |

### Client, for each frame

I timed 1,000 mixed movers in native Rust on the M5 Max: **19 ns each** (sine 7,
spin 9, orbit 12, 13-key loop 13, 64-point path 41). WASM is probably about twice
that (inferred). The honest test, with 64 different movers in every cell and one
big one per cell out to 20 km:

| Set                         | Movers | Native  | WASM, inferred |
|-----------------------------|-------:|--------:|---------------:|
| Within 3 km (89 cells)      |  5,700 | 0.11 ms |        0.22 ms |
| Big ones beyond that        |  4,000 | 0.08 ms |        0.15 ms |
| **Total, nothing skipped**  |  9,700 | 0.19 ms |        0.37 ms |
| Skipping those out of view  | ~4,000 | 0.08 ms |       ~0.15 ms |

That fits the plan's 3 ms of CPU. Colliders and riders matter only for the 32 near
you, which should take microseconds (inferred).

- **Data:** about 224 bytes a mover with its keys, so 14 KB a zone, one page.
  Within 3 km that is 1.3 MB. All 6,561 zones would be 94 MB, so it must stream.
- **Always loaded:** at most two big movers a cell at 128 bytes, 1.7 MB of the 32 MB
  whole-world pool.
- **Sent to the graphics card:** 4,000 poses of 48 bytes, 0.2 MB a frame.

### Server

- **Sleeping zone: no CPU.** Tracks need nothing. Switches keep their last event, about
  16 bytes each. On waking, a Switch with a return time works out where it should be.
  Zone code gets the seconds slept.
- **Players:** 32 nearby poses, twice per 30 Hz update, is about 1.2 us a player, or
  1.2 ms per 1,000 players (computed from the native timing).
- **Zone code:** allow 1 M fuel a step, about 16 to 48 us at V2's measured price. If
  1,000 zones are awake and each step takes 2 us, 60 Hz costs 12% of a core and 10 Hz
  costs 2% (computed). If every step hit its limit, 60 Hz would need one to three
  whole cores, so the server must measure each zone.
- **Live movers:** at most 16 a zone. Each costs about what a player costs to send.

## 8. Drawing them

- **A mover can't share a cluster with the ground,** because a cluster has one place.
  Each cluster gets a 16-bit mover number, 0 for still. Movers of one zone share
  pages, so 40 small ones don't waste 40 pages.
- **Same detail tree and same morphing,** done in the mover's own space. Finding what
  to load uses the swept box; hiding what is out of view uses the current pose.
- **Same draws.** The shader looks up one pose by mover number. No draw per mover.
- **The bake leaves movers out.** Otherwise a lift's shadow stays on the ground when
  it leaves. Each mover is baked alone, for its own creases only.
- **Light where it is now** comes from the `PROB` samples of the zone it is over,
  including whether the sun reaches it. Between two zones the samples blend.
- **Shadows it casts** need a live shadow near the camera. Far away it has none, or a
  soft blob for big ones. This is extra GPU cost, and I haven't measured it.
- **Doors** need samples on both sides, or an open door keeps its indoor darkness.
- **Grass, flags, hanging ropes and rotors** stay shader motion. They aren't movers.
- **Water levels** (tide, Locks) are a Track or a coded value that moves a surface.

## 9. In the file (proposed)

| Chunk  | Holds                                                    |
|--------|----------------------------------------------------------|
| `MOVR` | one 64-byte record a mover: kind, home place, parent,    |
|        | swept box, clips, link, flags, mesh and collider         |
| `CLIP` | keys, paths, waves; 20 bytes a key; whole ticks          |
| `VOLU` | flow and trigger volumes                                 |
| `LINE` | cables, ladders, rails, rings                            |
| `LOGI` | the WASM module, its state layout and what it may touch  |

These replace most of `GAME`: "lift" and "updraft" stop being kinds. The build
refuses a mover that goes over 0.5 m a tick, a deck that passes through solid ground,
a loop that doesn't close, and logic that names an unknown entity. It should also
ride every lift with a real capsule, as the live format's `proveSocketLift` does.

## 10. First demo or traversal stage

| Part                         | God-mode demo        | Traversal stage |
|------------------------------|----------------------|-----------------|
| Track (28 kinds)             | **moving**, at any   | solid, ridden   |
|                              | distance             |                 |
| Links (ropes, rams, drums)   | **moving**           | same            |
| Switch (25)                  | at rest at stop one  | started, ridden |
| Flow (9)                     | its look only        | pushes you      |
| Line (11)                    | the cable is scenery | ridden          |
| Craft (12)                   | parked               | steered         |
| Zone code (8)                | at rest              | runs            |
| Border crossing, swept boxes | **yes**              | same            |
| Baked light without movers   | **yes**              | same            |
| Live shadows near the camera | if the budget allows | yes             |

**Why Tracks go in the first demo:** they touch the page format, the culling, the bake
and the far view. Adding them later means changing all four. They also make the best
shots: the whale, the airship, the trains and Movers Run.

**Order in the traversal stage:** (1) ride Tracks alone; (2) Switches from the server;
(3) Flow and Line; (4) Craft; (5) zone code, proved by the Drowned Locks, then the
see-saws, then the Singer. Loose bodies come last, if at all.

## 11. What I could not verify

- **No mover or script has run in Engine 2.** None of its code exists.
- **WASM speed of the mover maths** is inferred from native Rust. My timings ran with
  the Mac at a load of roughly 40 to 62, so I kept the best of many runs.
- **No iPhone, Safari or Chrome run.** I used Node and Bun, which share their engines.
- **Wasmtime against browsers:** the same results are likely, not proven. V2 proved
  only V8 against JavaScriptCore.
- **Calling a zone through a shared table or a bridge** worked with hand-written WASM,
  not with a real Rust build.
- **The count of 93** is by hand from code. I read Cratefall most closely. Nalati and
  Nine Dragon got a lighter pass, and some look-only parts will be missing.
- **V2's numbers** come from its own reports. I didn't re-run them.
- **I started none of the games.** Every motion was read from code, never watched.

## 12. Sources

- V2, in `project-wildshard-meta`: `project/archive/2026-10-20-opus-wasm-host-PLAN.md`,
  the readings in `docs/plans-jake/support/wasm-host/`,
  `project/grill/2026-12-05-wasm-host.md`, and
  `project/evidence/host-audit/last-names.md` (production versions).
- V2, elsewhere: `shard-format/docs/SCRIPT-ABI.md`; the December journals in brasscap,
  sharddev, pine-hollow, engine and script-demo; the singleplayer council's
  `register.md`.
- Engine: `moverMotion.ts`, `mover.ts`, `cableTraversal.ts`, `ladder.ts`,
  `grapple/sim.ts`, `riding/physics.ts`, `worldActionsV2.ts`, `spawnScript.ts`.
- Web: [Wasmtime, interrupting](https://docs.wasmtime.dev/examples-interrupting-wasm.html),
  [Wasmtime, determinism](https://docs.wasmtime.dev/examples-deterministic-wasm-execution.html),
  [caniuse, multi-memory](https://caniuse.com/wf-wasm-multi-memory).
