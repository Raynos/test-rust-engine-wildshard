# Nalati

A green valley of meadow, river and cliffs under snowy ranges. Ported from the clean room at the
commit in `source.json`; the room's code is in `src/room`.

- **Build**: `node packages/sdk/src/cli.ts build nalati --no-cook`, and `--variant travel` for the travel version.
- **Water**: a sheet of the ground's own 2 m squares (`water` in `src/convert.ts`). At the zone's edge it turns down to its
  bed, 2 cm inside the 250 m line. Only the land lies on that line, or land and water come apart there from afar.
- **The far ranges** are painted into one strip for the sky (`ranges` in `src/maps.ts`). Each texel at the ridge says how much of
  it the ridge covers, so the skyline has no steps. The strip fades out just under its top.
- **Rocks and cliff walls** carry the mark `rock`, so that the cook hands them over to the zone's far shape earlier.

## How it stands (2026-12-22)

The newest travel pack is `out/nalati.travel.wspack`, sha256 `b493b76cd1183c76…`. It needs a new road ring and a cook.

Open, by worth:

1. Its weight, measured on the pack before the rocks' marks: 2.43 times the goal for a full grid from 400 m up, 2.08 times from
   the ground; 5.1 times the guide at 1 km. That is the heaviest place.
2. The height test at 250 m. With the ring's repaired cliffs one gap was left, at the river's end on the west side
   (z 176 to 179, up to 0.59 m). The water ends inside the line now, which should close it; no test has shown that yet.
