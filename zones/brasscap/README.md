# Brasscap

A boom town, its mines and a river canyon in red mesas, at the end of a long sunset. Ported from the
clean room at the commit in `source.json`; the room's code is in `src/room`.

- **The same shapes as the room**: `node --experimental-transform-types tools/prove.ts <the room>` builds
  both worlds in Node with the same chance. All 147,347 different copies, 1,127,266 different triangles of
  props and 659,647 + 54,769 of rock are the same, and nothing is only here. 47,122 triangles of rock are only
  in the room: whole pieces outside the zone's square.
- **Baked rock**: `assets/world` is the room's own. `node tools/bake/bake.ts <folder>` makes the same files
  byte for byte. For the travel version, `node tools/bake/bake.ts <folder> travel` cuts the roads of
  `src/travel.ts` into it and `node tools/import-rock.ts <folder>` keeps the pieces that changed.
- **Travel version**: four wire bridges meet on the Widow (`src/bridges.ts`), with a horse at every gate and in
  the middle. What stood on the roads is swept away in `src/room/world/dress.ts`.
- **Movers**: `src/movers.ts`. The train goes round by itself. The five lifts run by a timetable: 8 s at every
  landing on the way down, then straight up again. The room's chains across empty landings are left out, since
  nobody could take them down. The mission's door stands open: its stair is the only way up. The ore cart, the
  handcar and the trolleys wait for a rider.
- **Light from afar**: `src/convert.ts` cuts small and thin pieces (under 1 m, or thinner than 20 cm) and the
  mines, where they see no sky, into blocks marked `far: none`: they are gone by 500 m, one after another.
  Glowing pieces and the bridges' decks stay.
- **Grain and light by the corner**: `src/grain.ts`. The shader lays the grain of timber and stone from where a point is,
  so faces round a corner can share it in the file. A face keeps its own grain wherever the shader would land more than
  1 cm off. Sky, shade and lamp light are kept in whole steps finer than an eye can tell apart.
- **The zone's edge**: `src/edge.ts` closes the cut rock with one joined wall, and the narrow hollows under ledges that run
  out through the cut, if their floor is below 14 m: higher up the rock behind them is whole. The tunnel over the south road
  and the gap above it stay open. Its edges lie on the rock's own points on the line, the rest of it off the line. Where a
  hollow begins or ends, the wall lies on the rock too, or a slit opens between two strips. The road ring sees the wall and
  builds no cliff there.
- **Pictures**: `node tools/shoot-zone.ts brasscap <folder>`, or `brasscap.travel`.

## How it stands (2026-12-23)

The newest travel pack is `out/brasscap.travel.wspack`, sha256 `b4a9c7090d67c9ba…`; the full version hasn't been built since its points
were made fewer. Cooked with its roads, the travel version takes 84.7 MB instead of 87.3. Beside the version online, `wshard compare` finds
only the wall at the border, the fires, the smoke and the plume changed. From 400 m it takes 67% of the clusters a zone may have in the
grid and 72% of the triangles.

Open, by worth:

1. **The version online has open spots at the border, and goes into the new file form as it is** (sha256 `7213117196ae673d…`), until this
   one replaces it. From above, the two sides end at different heights on 1 m of the line at most: by up to 0.54 m west at 227 m, 0.28 m
   south at 84 m, 0.11 m east at -43 m and 0.10 m south at 96 m, and by 3.53 m east at -42 m at the step seen from 24.6 km. And whoever
   stands in a canyon sees the sky under the road in ten places, 47 m2 together. In this version all of it is closed: `cook border` passes
   without an exception. The plates that close it stand in `src/edge.ts` (`UNDER_ROAD`, `IN_ROCK`). A small change to the rock can open
   another hair at one far step, so run `cook border` after every build. If it finds one, end the plates a little deeper (`LOW`) and cook again.
2. It has 3,535 models, and a zone's share is 1,600.
3. Four old type errors in the room's code (`blocks.ts`, `lens-logic.ts`). It builds and runs all the same.

## Its hero

`heroes/drifter.ts` is the recipe of the file that is online, and **it no longer makes that file**: the room has moved on
since. Today it stops with "That is too far". The file online stays as it is. Whoever brings this zone to the room's
next version mends the recipe, makes the hero anew and shows both, old and new, as a pair of pictures.
