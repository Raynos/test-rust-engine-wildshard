# Sky Reach

Floating islands over a sea of clouds, from the clean room at the commit in `source.json`; the room's code is in `src/room`.
`src/convert.ts` turns the room's scene into the pack, `shaders/` holds its looks. There is one version, and it is the room.

- **Pictures**: `node tools/shoot-zone.ts sky-reach <folder>`. This viewer draws everything at every
  distance. What leaves, and the painted look past 240 m, only show in the engine.

## What makes it light from afar

- `src/leave.ts`: loose pieces under 1.6 m are gathered into blocks that are gone by 500 m, on the flying whale and the other
  movers too. The roots' thin arms go with them. So do ropes, rails and strands thinner than 12 cm, however long: half a pixel at 500 m.
  Of what stands many times over, the small pieces end there as well, and the big ones stay.
- All grass is gone by 400 m, the lawn on the whale's back by 500 m.
- The islands' ledges and turf leave by 500 m; the room itself stops drawing them at 205 m.
- `src/lawn.ts`: four tufts of grass make one copy. The lawn on the flying whale's back is one shape of loose blades, because
  copies on something that moves never thin out: from 1 to 4 km they were 25 to 62% of the zone's clusters.
- Wind: two lines of each sixteen stay as a landmark, the others leave.
- The storm, shafts of light and halos fade out by 240 m. The painted look made the storm a solid purple drum.
- `src/edge.ts`: still things at the four gates end at 250.000 m. Two islands stop short of that, and all have holes under the
  road's end, so a stone sill 19 m wide lies under each.

## How it stands (2026-12-27)

- **The four barred bridges** hang out of the gates as in the room, 46 m long, bars and all. They reach over the strip, so the strip
  gives way: `world.ts ring ... --hollow 12` lays its verge 12 m down at the gates, the bridges end in the road's bank, and no road
  turns in. On foot one goes in over a path beside each bridge; in the south one jumps the last metre.
- **Behind the road the land drops off** to the sea of cloud, which the zone's own sky draws at the room's height. Who falls there, or
  off an island, is put back to where they last stood: `src/winds.ts` hands the engine the depth and the ground without a way on.
  A few metres down the wall takes on the clouds' own colours: `@veil` in `shaders/land.ts`, with the numbers of `shaders/sky.ts`. Change both together.
- **It looks different on purpose:** the haze is the engine's own now (`zone.fog`, fitted to the room's formula), so near and far
  shapes get the same air, and grass throws no shade, as in the room.
- **Lamps** (`src/lamps.ts`): the room has 499 and lights the ground with the four nearest to the player. Here 2 go in, by a rule:
  those whose reach touches the road's ring. The zone's shaders hand over finished light, and the engine gives such surfaces, and
  whoever stands on them, no lamps; so the other 485 would light nothing, and more than 255 stop the build. (12 hang on things that
  are hidden.) Lanterns, halos and pools of light glow by themselves and are all there. **What is missing is the warm light round a
  lantern in the shade.** When the engine lights finished surfaces, `FINISHED_TAKES_LAMPS` in that file lets every lamp in.
- `src/mist.ts` can close the square below the roads with walls of mist. They are off: from outside one saw their straight
  edges against the clouds. `SKY_REACH_MIST=walls` or `outside` shows them.
- Known blemishes: a hard straight edge in the shade on Harrowmere, a rectangular darker patch on Goatfell. The one sill
  that shared a plane with the east road's planks has moved back by 2 cm, like the other three.

- **What ends at 500 m:** what the room itself stops drawing from 100 to 200 m on (`src/tiers.ts` asks a second room, seen from afar),
  if it is no wider than a metre, and loose pieces under 1.6 m, ropes and rails (`src/leave.ts`). Of a crown the shoots stay that the
  room shows from afar, and each tree has a crown of its own (`src/crowns.ts`), so that the cook can close it: before, no shell fitted
  an orchard, and leaves were half of the zone's weight from 8 km on.
- **Paths** live in the lawns' points. `land` in `src/slim.ts` keeps those that carry them; `tools/paths.ts` counts what is lost.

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

No coarse copies are stored on top of fine ones: the islands' land is 2.4 times the square because it has tops and undersides.
