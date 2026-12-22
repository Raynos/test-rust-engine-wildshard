# Sky Reach

Floating islands over a sea of clouds, from the clean room at the commit in `source.json`; the room's code is in `src/room`.
`src/convert.ts` turns the room's scene into the pack, `shaders/` holds its looks, `src/travel.ts` the travel version's plan.

- **Pictures**: `node tools/shoot-zone.ts sky-reach <folder>`, or `sky-reach.travel`. This viewer draws everything at every
  distance. What leaves, and the painted look past 240 m, only show in the engine.
- `pictures/lighter`: the travel version before (left) and after (right) the work below.

## What should make the travel version lighter

- `src/leave.ts`: loose pieces under 1 m are gathered into 247 blocks that are gone by 500 m. The roots' thin arms go too.
- The islands' ledges and turf leave by 500 m; the room itself stops drawing them at 205 m.
- `src/lawn.ts`: four tufts of grass make one copy. The lawn on the flying whale's back is one shape of loose blades, because
  copies on something that moves never thin out: from 1 to 4 km they were 25 to 62% of the zone's clusters.
- Wind: two lines of each sixteen stay as a landmark, the others leave.
- The storm, shafts of light and halos fade out by 240 m. The painted look made the storm a solid purple drum.
- `src/edge.ts`: still things at the four gates end at 250.000 m.

## How it stands (2026-12-22)

The newest travel pack is `out/sky-reach.travel.wspack`, sha256 `66028f710d9121e4...`. It cooks with 6a63bd4; a cook older than
2d34e8c refuses it, because soft things say `gone`. It has no ring yet, and no long proof. Both columns come from `cost
--limits`. The old pack had its ring and an older cook (d63d4f4), so a small part of the difference isn't the zone's.

| Times too heavy  | Before |  Now | Goal |
| ---------------- | -----: | ---: | ---: |
| from 400 m       |   7.37 | 4.34 |    1 |
| from the ground  |   5.40 | 3.44 |    1 |
| worst, at 16 km  |  19.69 | 11.40 |   2 |
| file, MB         |    157 |  129 |   52 |

`pictures/lighter/engine-450-650-1000m.jpg` shows both in the engine; the dark frame on the left is the ring.

Open, by worth:

1. The whale's garden ("Old Mossback, beneath the garden", mover 156): 21% of the triangles at 16 km, 10% at 8 km. It moves,
   so it never thins out or joins the land. Give it a simple far shape, or let its small things go.
2. The islands' own shapes: 31% of the triangles at 2 km, 37% at 4 km, 31% at 8 km. The colour noise in `shaders/land.ts`
   probably keeps their points; calming it with distance is untried.
3. Trees, firs and willows: 34% at 16 km, 23% at 8 km. Grass is still 11% at 16 km and could be gone long before.
4. From 400 m: grass is 31% of the clusters, "world copies" 6%. `SMALL` in `src/leave.ts` could go from 1 m to 1.5 or 2 m.
5. The cook warns of 1,655 pages of models seen from 2 km, where a zone's share is 1,000.
6. The south gate island ends at z 249.22, 0.8 m short of the line. Islands far above and below the roads lean out by up to
   6.7 m.
7. The storm's fading between 160 and 240 m has only been looked at from 450 m on, where it is gone.
8. The full version should look as before, but hasn't been built since. Its grass doesn't sway, because its uv.x is 0.

No coarse copies are stored on top of fine ones: the islands' land is 2.4 times the square because it has tops and undersides.
