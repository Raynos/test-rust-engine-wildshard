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

The newest travel pack is `out/nalati.travel.wspack`, sha256 `ddd88a2e04b18327…`.

**What leaves** (`LEAVES` in `src/convert.ts`, travel version only): ferns, herbs, reeds, grass on ledges and fallen blocks by
500 m, loose rocks by 1.5 km. Shrubs and junipers stay, since the cook makes those cheap itself. Seen from 500 m and 1.4 km,
the slopes keep their colour: at most 3.3% of the land's pixels change by more than 10 of 255, even without the bushes.

Open, by worth:

1. Its weight: 1.84 times the goal for a full grid from 400 m up, 1.68 times from the ground, 3.7 times the guide at 1 km.
   Before, it was 2.43, 2.08 and 5.1, but with an older cook. Leaves and cliffs weigh most.
2. The height test at 250 m. One gap was left at the river's end on the west side (z 176 to 179, up to 0.59 m). The water ends
   inside the line now, which should close it; no test has shown that yet.
