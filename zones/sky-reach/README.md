# Sky Reach

Floating islands over a sea of clouds, from the clean room at the commit in `source.json`; the room's code is in `src/room`.
`src/convert.ts` turns the room's scene into the pack, `shaders/` holds its looks, `src/travel.ts` the travel version's plan.

- **Pictures**: `node tools/shoot-zone.ts sky-reach <folder>`, or `sky-reach.travel`. This viewer draws everything at every
  distance. What leaves, and the painted look past 240 m, only show in the engine.
- `pictures/lighter`: the travel version before (left) and after (right) the work below.

## What should make the travel version lighter

- `src/leave.ts`: loose pieces under 1.6 m are gathered into blocks that are gone by 500 m, on the flying whale and the other
  movers too. The roots' thin arms go with them.
- All grass is gone by 400 m, the lawn on the whale's back by 500 m.
- The islands' ledges and turf leave by 500 m; the room itself stops drawing them at 205 m.
- `src/lawn.ts`: four tufts of grass make one copy. The lawn on the flying whale's back is one shape of loose blades, because
  copies on something that moves never thin out: from 1 to 4 km they were 25 to 62% of the zone's clusters.
- Wind: two lines of each sixteen stay as a landmark, the others leave.
- The storm, shafts of light and halos fade out by 240 m. The painted look made the storm a solid purple drum.
- `src/edge.ts`: still things at the four gates end at 250.000 m. Two islands stop short of that, and all have holes under the
  road's end, so a stone sill 19 m wide lies under each.

## How it stands (2026-12-23)

The newest travel version is the pack `042d6bd00c20dcf5...` (without the roads), cooked with 7557e8b: 125.1 MB, sha256
`9131776e5f38fd5c...`, 4.7 MB less than the one before. By that cook's own `check` it is 2.00 times too heavy for a full grid
from 400 m and 1.77 times from the ground. The table below is older, and was measured with another tool.

- All 218 cuts are clean, and the new border check finds no gap at the gates.
- Against the pack before, all solid shapes and all crowns are the same. What else differs lies at the gates and the border.
- **It looks different on purpose:** the haze is the engine's own now (`zone.fog`, fitted to the room's formula), so near and far
  shapes get the same air, and grass throws no shade, as in the room.
- `src/mist.ts` can close the square below the roads with walls of mist. They are off: from outside one saw their straight
  edges against the clouds. `SKY_REACH_MIST=walls` or `outside` shows them.
- Known blemishes: a hard straight edge in the shade on Harrowmere, a rectangular darker patch on Goatfell. The one sill
  that shared a plane with the east road's planks has moved back by 2 cm, like the other three.

By `cost --limits`, cooked with 093630a, pack 66028f71 before and `9dfe27f5418b7532...` after:

| Times too heavy  | Before |  Now | Goal |
| ---------------- | -----: | ---: | ---: |
| from 400 m       |   4.33 | 3.36 |    1 |
| from the ground  |   3.45 | 2.61 |    1 |
| worst, at 16 km  |  11.40 | 8.80 |    2 |
| file, MB         |    129 |  130 |   52 |

Open, by worth:

1. The islands' own shapes: 28% of the triangles at 2 km, 33% at 4 and 8 km. Each is one closed shell. It isn't their colour
   noise: with colour, uv and the other point data made even, each alone and all together, their weight stayed the same.
2. The whale's garden ("Old Mossback, beneath the garden", mover 156): 25% of the triangles at 16 km, 9% at 8 km. It moves,
   so it never joins the land, and nothing this big ever leaves. A lighter hide, at most 12 cm off, was tried and taken
   back: at 5 and 10 m its bands and fin tips looked blocky.
3. Trees: 22% at 16 km, 19% at 8 km.
4. Mover 165's wood: 40 clusters from 8 km on, 13% at 16 km.
5. The cook warns of 1,655 pages of models seen from 2 km, where a zone's share is 1,000.
6. Islands far above and below the roads lean out by up to 6.7 m.
7. The storm's fading between 160 and 240 m has only been looked at from 450 m on, where it is gone.
8. The full version should look as before, but hasn't been built since. Its grass doesn't sway, because its uv.x is 0.

No coarse copies are stored on top of fine ones: the islands' land is 2.4 times the square because it has tops and undersides.
