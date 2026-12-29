# Cratefall

A quarry works and its town, Brasswick, at twenty past nine on a clear morning, the hour at which the room begins. Ported from the
clean room at the commit in `source.json`; the room's code is in `src/room`, and only `zone.ts`,
`src/*.ts`, `src/cuts` and `shaders` are this zone's own.

- **Build**: `wshard build zones/cratefall --no-cook`.
- **After the cook**: `tools/keepform.rs` on the finished file, else 28 leaf drifts and marks turn into flat patches on phones; numbers and check in `keep.txt`.
  Seven of the room's files have no stated origin. They are read from the room's folder beside this
  repository, or from `CRATEFALL_ROOM`: see `assets/SOURCES.md`.
- **Copies**: the room merges all it builds into large shapes. `src/room/world/chunks.ts` keeps the
  order things were built in, and `shareRepeats` finds the lamps, crates and benches in it again.
- **Places**: the vault, the Drowned Locks, the Workings and the arena are spaces of their own, each
  with its own light (`placeOf` in `src/convert.ts`). Doors lead into all four: see "Under the yard".
- **Pictures**: `node tools/shoot-zone.ts cratefall <folder> [cameras] [times.json]`.
  `tools/shoot-room.ts` takes the room's own.

- **Small things**: loose pieces under 1.5 m or thinner than 25 cm are kept apart (`src/petty.ts`). Where many lie together
  they go in blocks of 11 m and are gone by 500 m; the rest goes in blocks of 125 m, gone by 600 m. Each block costs
  the page a model, so only blocks worth one are made. Stones and small plants on the ground are
  gone by 500 m too.
- **The zone's edge**: walls close the cut land (`src/edge.ts`). Their top row lies on the land's own points at
  250 m, all the rest off the line. Other things stop 2 cm before the line, except on the roads at the gates.
- **The land's index** holds a coarser set and one for shadows behind the one that is drawn. Only the first is taken.

## How it stands (2026-12-29)

There is one version, and it is the room: its ground, its narrow streets, its gates. Rides wait where the room has space for
them. A leaf crown is loose cards, so the crowns go through the SDK's `leaves()`. Trees, bushes and rocks are grown from five to eight shapes a kind.

### The room's fourth version, as far as it is here

The room is at work on its fourth version. This is its state `fc388770`, not its last word; a later one can be taken with
`tools/import-room.ts`.

- **Taken**: the town (dormers, shop windows, bunting, flowers, the inn), maples, grass, ridge pines, the square's paving, the
  vault and the halls, the Locks, the Workings, and the crossings in the vault, which now rest at each end.
- **Left as they were** at `eef6244d`: `world/ledges.ts`, `world/strata.ts`, `world/environment.ts` and `gfx/sky.ts`. The room
  is still cutting its red and dark rock beds, and the world has one sky and one light for all zones.
- **Left out**: the high mountains and the north face, the people, the cart's work at the crane and the bell drill (`src/cuts/game.ts`).
- **How the room draws in one go** (land in one shape, one shadow for many things) stays behind: `src/cuts/batches.ts`.
- **What dresses the streets** (`Geo.dressed`: flowers, bunting, casks, tables, stains on the plaster) lies in blocks of 24 m, gone
  by 300 m. A small phone does without it from about 60 m (`DRESS` in `src/convert.ts`).
- **The dock's flood bank** has its stone facing from sums in `shaders/land.ts`, because that shader has no picture to spare.

## Under the yard

The room's four halls lie below the yard or in the cliff, and one gets there as in the room: at a gate, a lift or a cage one
stands somewhere else. Here that is a door (`src/doors.ts`, `zone.winds.door`): E, or the button on a phone, a short dark, and out
the same way. Nothing of the land was cut for it.

| Place            | The way in                 |
| ---------------- | -------------------------- |
| Training Vault   | the vault's portal         |
| Drowned Locks    | the culvert at the outfall |
| High Workings    | the mouth in the cliff     |
| Test Hall, arena | the Titan yard's door      |

- **The vault**: Logic, Combat, Ascent and the Examination hall, from south to north.
- **The Drowned Locks**: the lock, the bilge and the graving dock at z 166 to 214. The lock is worked: the pontoon lies across
  the canal at z 140, and the door to the dock is open.
- **The High Workings** are 150 m up in the room and lie at y -64 here, in the ground under the Plumb Heights, with
  their own floor plan (`WORKINGS.y`). The hoist to the Winding Room's
  gallery is a door too. From there the room's own stairs go up the benches to the Crown.
- **Wet floors** mirror the lamps as streaks (`WET` in `shaders/world.ts`). Working out every lamp at every point costs too much,
  so the build lists for each 6 m of floor the twelve lamps that show most there, and the shader reads that list
  (`src/streaks.ts`, `src/patches.ts`).
- **The lake and the lock** mirror their banks from a picture that the build paints (`around` in the kit, `src/convert.ts`).
- **Crags, hills, freight yard and mountains behind the rim** aren't here: the room has them 16 m and more outside the square, where other
  zones stand, and the world has one sky without land in it (docs/architecture.md).
- **Beams of daylight** in the arena and at the Benches are the room's own shapes, drawn by `beam` in `shaders/things.ts`.
- **The bake's floors**: the vault's light is worked out for its own floor (`floorY` in `src/build-room.ts`). Without that line
  the shafts down to the arena, far below, count as its floor, and the halls go dark.

All of it is gone by 260 m.

## What moves

By themselves: the sliding and orbiting decks, the course lift and its rams, the vault's shuttles and
gallery lift, both rope bridges' planks, the dock hoist, the freighter and the crates it drops, the
drones, the Mainspring, the clock and the shift bell.

Switches, which wait for a player: the vault's doors, the band gates and freight gates, the arena's
door, the express lift, the wagon crane. The gates and doors stand open.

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

**Ground for the feet only**: the east band trail crosses a rib of rock at 110, 164 whose sides
are 52 degrees steep. The room's hero climbs that, a walker here 50. `src/footing.ts` lays a sheet
over it that is never drawn: 49.3 degrees at most, up to 36 cm over the land at the foot of the
slopes and on the land everywhere else. The land itself is the room's.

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
before it, and shade in creases drawn over the finished picture; streaks of lamps on wet ground in the open; firs, lights and traffic beyond the square. The build
prints the whole list.

## Its hero

`heroes/rook.ts` is the recipe of the file that is online, and **it no longer makes the same file**: the room has moved on
since, so its bytes are others now. The file online stays as it is. Whoever brings this zone to the room's next version makes
the hero anew and shows both, old and new, as a pair of pictures.
