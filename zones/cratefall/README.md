# Cratefall

A quarry works and its town, Brasswick, at ten past eight on a clear morning. Ported from the
clean room at the commit in `source.json`; the room's code is in `src/room`, and only `zone.ts`,
`src/*.ts`, `src/cuts` and `shaders` are this zone's own.

- **Build**: `wshard build zones/cratefall --no-cook`, and `--variant travel` for the travel version.
  Seven of the room's files have no stated origin. They are read from the room's folder beside this
  repository, or from `CRATEFALL_ROOM`: see `assets/SOURCES.md`.
- **Copies**: the room merges all it builds into large shapes. `src/room/world/chunks.ts` keeps the
  order things were built in, and `shareRepeats` finds the lamps, crates and benches in it again.
- **Places**: the vault, the Drowned Locks, the Workings and the arena are spaces of their own, each
  with its own light (`placeOf` in `src/convert.ts`). The travel version has stairs down to all four: see "Under the yard".
- **Pictures**: `node tools/shoot-zone.ts cratefall <folder> [cameras] [times.json]`, and
  `cratefall.travel` for the other version. `tools/shoot-room.ts` takes the room's own.

- **Small things**: loose pieces under 1.5 m or thinner than 25 cm are kept apart (`src/petty.ts`). Where many lie together
  they go in blocks of 11 m and are gone by 500 m; the rest goes in blocks of 125 m, gone by 600 m. Each block costs
  the page a model, so only blocks worth one are made. In the travel version, stones and small plants on the ground are
  gone by 500 m too.
- **The zone's edge**: walls close the cut land (`src/edge.ts`). Their top row lies on the land's own points at
  250 m, all the rest off the line. Other things stop 2 cm before the line, except on the roads at the gates.
- **The land's index** holds a coarser set and one for shadows behind the one that is drawn. Only the first is taken.

## How it stands (2026-12-23)

The four places under the yard are in, with stairs to each. Measured on the travel version with its road ring,
sha256 `df67312c80dc46cf...`:

- **File**: 111.4 MB; the version without the four places has 100.5.
- **Weight**: at 1 km 468,000 triangles; it was 457,000 without the places. A full grid from 400 m up holds 99 % of
  the triangles (85 % is the goal; it was 166 %) and 113 % of the clusters. From the ground 77 % and 103 %. Against the guide
  1.2 times at 0.5 km, 1.6 at 1 km, 1.8 at 2 km, 1.7 at 4 km, 2.9 at 8 km.
- **The last group**: past about 11,000 triangles in the cook's last step the far shape takes over at 32 km instead of 16.
- **Why it got lighter**: a leaf crown is loose cards, and the cook drops small loose pieces only if they are closed. So every
  card stayed as far as 16 km. The crowns now go through the SDK's `leaves()`, which gives them steps of their own.
- **The firs** are three crossed squares with a picture. Far away the engine draws no pictures, so `src/firs.ts` cuts the squares
  along the tree; before that they stood there as dark slabs.
- **Checked**: 218 cuts without a crack, the border without a gap, heights, and 300 random walks of 15 s, 29.6 km in all:
  nobody falls out of the world, and nothing holds a walker fast.

One rule for leaving is left, the one the online version has too (`src/petty.ts`): loose pieces shorter than 1.5 m or thinner
than 25 cm go by 500 m, and those too thinly spread for a block of their own thin out from 250 to 600 m. Whether that shows in
flight nearer than 1 km hasn't been filmed.

The heaviest from 400 m are the land (7 % of the triangles),
the freestone and the metal (5 % each).

**Walked** with the engine's walker on that cook: all four stairs, all tunnels, the lock, the bilge and the dock, both of the
Ascent's stairs, the Winding Room's stair, the benches up to the Crown, and the arena. 17 walks, all arrive.

The full version was last built with the source before this one.

Open, by worth:

1. The far crowns of the pines (material `bough`) show as crossed rectangles past about 200 m. The SDK is to cure that.
2. Its weight, and the movers that need code of their own, listed below.

## The travel version

Two roads, 12 m wide, join the four gates and go round the Mainspring (`src/travel.ts`). A hoverboard
waits at each gate and by the fountain. For the roads the town's gates, clock arch and streets are
wider, and the great wall has two big gates; each such place in the room's code says
`either(full, wide)`. It also differs in what it leaves out:

- the lifts and cages down to the four places indoors: stairs lead there instead;
- the chests;
- pieces under 0.5 m more than 8 m from a road, and under 0.8 m more than 40 m from one;
- most kinds of tree, bush and rock: a few of each are grown and stood again and again.

## Under the yard

In the travel version stairs go down to the room's four places (`src/ways.ts`). Each starts at a stone gate with the
place's name on it, goes round an open shaft, and ends in a tunnel. You can walk all of it, or fly down the shaft's middle.

| Place            | Gate: x, y, z   | Foot of the stairs | First room       |
| ---------------- | --------------- | ------------------ | ---------------- |
| Training Vault   | 209, 0.8, 2     | 214, -57, 14       | 200, -70, 70     |
| Drowned Locks    | 103, 0.6, 114   | 98, -58, 102       | 64, -60, 104     |
| High Workings    | 153, 7, 101     | 148, -64, 100      | 128, -64, 97     |
| Test Hall, arena | 30, 0.6, -123   | 19, -124, -113     | 80, -180, -70    |

- **The vault**: Logic, Combat, Ascent and the Examination hall, from south to north. The Ascent has two iron stairs that the
  room doesn't have, since only shuttles and a lift go up there. Their foot is at x 191, z -34: go round the shuttle's track
  under the ledge on the west side.
- **The Drowned Locks**: the lock, the bilge and the graving dock at z 166 to 214. The lock is worked: the pontoon lies across
  the canal at z 140, and the door to the dock is open.
- **The High Workings** are 150 m up in the room and lie at y -64 here, in the ground under the Plumb Heights, with
  their own floor plan (`WORKINGS.y`). A stair along the east wall goes up to the Winding Room's gallery, where the room has a
  hoist. From there the room's own stairs go up the benches to the Crown. The mouth in the cliff at x 123, z 90 leads nowhere.
- **The Titan's Test Hall**: the stairs are in the Titan yard, through its open door.

- **Wet floors** mirror the lamps as streaks (`WET` in `shaders/world.ts`). Working out every lamp at every point costs too much,
  so the build lists for each 6 m of floor the twelve lamps that show most there, and the shader reads that list
  (`src/streaks.ts`, `src/patches.ts`).
- **Beams of daylight** in the arena and at the Benches are the room's own shapes, drawn by `beam` in `shaders/things.ts`.
- **The bake's floors**: the vault's light is worked out for its own floor (`floorY` in `src/build-room.ts`). Without that line
  the shafts down to the arena, far below, count as its floor, and the halls go dark.

The land has a hole at each shaft (`mouth` in `src/ways.ts`). What one sees straight down a shaft from the air stays at every
distance; the rest of the halls is gone by 260 m. Whatever stood over a shaft or before its gate is left out as a whole, drawn and
solid alike: at the Workings that is the mast with its wires and its lit cabinet. The gate itself keeps all it has.

## What moves

In the travel version the gates between the bands and the wagon crane stand still, the gates open: 55 movers there.

By themselves: the sliding and orbiting decks, the course lift and its rams, the vault's shuttles and
gallery lift, both rope bridges' planks, the dock hoist, the freighter and the crates it drops, the
drones, the Mainspring, the clock and the shift bell.

Switches, which wait for a player: the vault's doors, the band gates and freight gates, the arena's
door, the express lift, the wagon crane. In the travel version the gates and doors stand open.

Standing still, because each needs code of its own: the Workings' jib cranes and hoists, the Drowned
Locks (paddles, gates, water, pontoon), the ball run with its weight plates and portcullis, and the
two see-saws. Also still: the rope bridges' ropes, and the transfer lift's doors.

### The freighter's real route

Here it flies an oval of 210 by 380 m at 168 m, so that it stays inside the zone. In the room it flies
a straight line 1,520 m long at 24 m/s, a pass of 63 s every 210 s, in any direction. The middle of the line is
at x 50 to 190 and z -150 to 150, and it keeps one height between 150 and 185 m. It drops crates
about 150 m before the middle, at it, and 150 m after it.

## Conveyors, wire, ladders and rails

They stand there and nothing uses them yet. Read out of the running room; x, y, z in metres.

**Conveyors** (the belt stands still and carries whoever is on it; both are 2.4 m wide)

| Belt | From               | To                 | Speed   |
| ---- | ------------------ | ------------------ | ------- |
| 1    | -56.5, 3.5, 97.8   | -56.5, 3.5, 86.2   | 2.8 m/s |
| 2    | -81.8, 8.0, 114.4  | -67.2, 8.0, 114.4  | 5.2 m/s |

**Zipline**: from -51.9, 32.7, -158 down to -34, 6.95, -14; 147.4 m along a wire that sags 1.5 m in
the middle. One way. It starts at 5 m/s, gains 15 m/s² times the slope and loses 0.006 v², never
goes under 4 m/s, and brakes over the last 16 m. It ends 2.9 m before the wire does.

**Ladders and climbing walls**: 3.6 m/s up and 5.0 down on a ladder; 2.7 up, 3.4 down and 2.3
sideways on a wall. The place is the foot of its middle; the side is the one you climb on.

| Name            | Kind   | x, z           | Side | Foot  | Top   | Width |
| --------------- | ------ | -------------- | ---- | ----- | ----- | ----- |
| Tower A, face   | wall   | -200.95, -50   | +x   | 1.35  | 11    | 5.1   |
| Tower A         | ladder | -204, -46.86   | +z   | 1     | 11    | 0.6   |
| Tower B, nest   | ladder | -201.66, -76   | +x   | 11    | 16.5  | 0.6   |
| Tower S         | ladder | -230, -72.06   | +z   | 8.07  | 17.5  | 0.6   |
| Boulder         | wall   | -195.67, -66   | +x   | 1     | 4.52  | 3.8   |
| Workings, below | wall   | 131, 88        | +x   | 6.3   | 13.5  | 3.2   |
| Workings, above | ladder | 127.5, 92.3    | +x   | 13.5  | 21    | 0.9   |
| Workings' pit   | ladder | 131, 66.5      | +x   | 150   | 157   | 0.9   |
| Locks, outside  | ladder | 102.6, 95.6    | +z   | 0.6   | 6.4   | 0.9   |
| Locks' chamber  | ladder | 72, 126.5      | +x   | -61   | -56   | 0.9   |

**Grind rails** in the Hoverboard Park, for the board only, in either direction. You keep the speed
you came with: a slope adds or takes, 0.4 m/s goes every second, and it is never under 3 m/s. The
points between the ends are in `PARK.rails` (`src/room/world/west/kitB.ts`).

| Rail      | From                 | To                   | Length |
| --------- | -------------------- | -------------------- | ------ |
| Flat Bar  | -35, 1.41, 187       | -50, 1.41, 187       | 15.0 m |
| Box Rail  | -57.2, 1.36, 188     | -76.8, 1.36, 188     | 19.8 m |
| Deck Drop | -86, 3.99, 199.9     | -86, 1.46, 188.8     | 11.6 m |
| Snake     | -91, 1.46, 186       | -107, 1.46, 184.6    | 18.2 m |
| Rainbow   | -60, 1.31, 159.5     | -76, 1.31, 159.5     | 16.2 m |

**Grapple rings**: five on the course, at (-67.36, 14.3, -174.86), (-60.48, 19.3, -184.68),
(-51.04, 24.8, -177.04), (-56.78, 30.8, -173.08) and (-56.9, 36.8, -167.1), and 44 more listed in
`src/room/data/hooks.ts`. The line reaches 31 m and reels in at 10.5 m/s.

## Not here

People, robots, quests, weather and sound; the eye that adapts, the sun's rays round what stands
before it, and shade in creases drawn over the finished picture; streaks of lamps on wet ground in the open; the far hills beyond the square, where the neighbours stand. The build
prints the whole list.

## Its hero

`heroes/rook.ts` is the recipe of the file that is online, and **it no longer makes the same file**: the room has moved on
since, so its bytes are others now. The file online stays as it is. Whoever brings this zone to the room's next version makes
the hero anew and shows both, old and new, as a pair of pictures.
