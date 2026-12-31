# Brasscap

A boom town, its mines and a river canyon in red mesas, at the end of a long sunset. The clean room as it
is at the commit in `source.json`, in its own shape; the room's code is in `src/room`. What the zone
changes in it is marked `(ours: ...)`.

- **When**: the end of the story. Main Street is mended and hung with flags, the Halt and Boot Hill are
  kept up, everybody is home, the mission is free (`src/build-room.ts`).
- **Rock, ground and their light** are the room's own shader code. `node tools/import-shaders.ts <the
  room's folder>` runs it once for each of eight kinds of ground and writes it down as WGSL in
  `shaders/rock.ts`; nobody edits that file. What a kind of ground can't show is not in its shader.
  `src/convert.ts` (`lying`) says which triangle is of which kind.
- **Ten groups of shaders, not eight**, of up to 1,560 steps: `budget` in `zone.ts`, with the reason.
  Left out to keep within it: boot prints and loose stones on Main Street, scrub and scree far away.
- **What people built** is `shaders/things.ts`, ported by hand, and the sky `shaders/sky.ts`.
- **The country past the edge** is land in the room and a picture in the sky here: `src/beyond.ts` paints it
  while the zone is built, from the room's own far land and in its colours (`shaders/beyond.ts`).
- **Signs** are painted in Node by the room's own code, which needs `Path2D` (`src/node-world.ts`).
- **Baked rock**: `assets/world` is the room's own, brought in by `tools/import-rock.ts`.
- **Movers**: `src/movers.ts`. The train goes round by itself. The five lifts run by a timetable: 8 s at every
  landing on the way down, then straight up again. The room's chains across empty landings are left out, since
  nobody could take them down. The mission's door stands open: its stair is the only way up. The ore cart, the
  handcar and the trolleys wait for a rider.
- **What leaves far away**: `src/convert.ts` cuts small and thin pieces (under 1 m, or thinner than 20 cm)
  into blocks of 32 m marked `far: none`, and the dark mines into blocks of 50 m.
- **Grain and light by the corner**: `src/grain.ts`. The shader lays the grain of timber and stone from where a point is,
  so faces round a corner can share it in the file. A face keeps its own grain wherever the shader would land more than
  1 cm off. Sky, shade and lamp light are kept in whole steps finer than an eye can tell apart.
- **The zone's edge**: `src/edge.ts` closes the cut rock with one joined wall, and the narrow hollows under ledges that run
  out through the cut, if their floor is below 14 m: higher up the rock behind them is whole. The tunnel over the south road
  and the gap above it stay open. Its edges lie on the rock's own points on the line, the rest of it off the line. A small
  change to the rock can open a hair there at one far step, so run `cook border` after every build.
  The file of 30 December has one: east side, at -190 m, under 2 m high and without any width, only from 735 m up.

## Pictures

Cameras are in `tools/room-cameras.json`. `node tools/room-pictures.ts <built room> <folder> [cameras]` takes
the room, set to the same day as the zone; `node tools/shoot-zone.ts brasscap <folder> [cameras]` takes the
pack. `SOFT=1` draws the pack without the graphics card, about a minute for the first picture.

## Not as in the room

- One haze for the zone. The room lays fourteen, gold and violet, by the place.
- The glow of the vault on polished things.
- The longhorns stand still, and lamps don't flicker.
- Shade of clouds on the ground pales between 150 and 240 m.

## Its hero

`heroes/drifter.ts` is the recipe of the file that is online, and **it no longer makes that file**: the room has moved on
since. Today it stops with "That is too far". The file online stays as it is. Whoever brings this zone to the room's
next version mends the recipe, makes the hero anew and shows both, old and new, as a pair of pictures.
