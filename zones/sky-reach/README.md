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

The old travel pack, before this work, is clean but heavy: about 7.5 times over from 400 m, 5.5 from the ground, 20 at 16 km,
157 MB. **The lighter version has never been cooked to the end, so its weight is unknown.** The cook stopped twice with "no
group of the zone has room for model 337": the near wind was too big for one group and was simplified to 35 m of error.
It is now cut into parts of about 800 triangles. That repair is not proven yet.

Open, by worth:

1. Cook it. It needs a cook from 2d34e8c or later, since the soft things say `gone`. If a model still finds no room, look
   for others with more triangles than one group holds: the ledges have about 277,000 on 77 islands.
2. Weigh it. The old pack's weight sat in the whale's lawn (above), the islands (11 to 30%), roots (10 to 17%), the wind (up
   to 49% at 16 km) and the halos (9% at 4 km).
3. If it is still too heavy: the islands' own shapes first (401,186 triangles; the colour noise in `shaders/land.ts` could
   calm down with distance), then the whale's garden and trees, then `SMALL` in `src/leave.ts` from 1 m to 1.5 or 2 m.
4. Look at it in the engine from 240 to 1,000 m: the storm fading, and ledges, small blocks and lawns leaving.
5. The south gate island ends at z 249.22, 0.8 m short of the line. Islands far above and below the roads lean out by up to
   6.7 m.
6. The full version should look as before, but hasn't been built since. Its grass doesn't sway, because its uv.x is 0.

No coarse copies are stored on top of fine ones: the islands' land is 2.4 times the square because it has tops and undersides.
