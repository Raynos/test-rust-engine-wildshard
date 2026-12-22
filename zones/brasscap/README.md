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
- **Movers**: `src/movers.ts`. The train goes round by itself. Lifts and the mission's door wait at their first
  stop; the ore cart, the handcar and the trolleys wait for a rider.
- **Pictures**: `node tools/shoot-zone.ts brasscap <folder>`, or `brasscap.travel`.
