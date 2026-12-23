# Nalati

A green valley of meadow, river and cliffs under snowy ranges. Ported from the clean room at the
commit in `source.json`; the room's code is in `src/room`.

- **Build**: `node packages/sdk/src/cli.ts build nalati --no-cook`, and `--variant travel` for the travel version.
- **Water**: a sheet of the ground's own 2 m squares (`water` in `src/convert.ts`). At the zone's edge it turns down to its
  bed, 2 cm inside the 250 m line. Only the land lies on that line, or land and water come apart there from afar.
- **The far ranges** are painted into one strip for the sky (`ranges` in `src/maps.ts`). Each texel at the ridge says how much of
  it the ridge covers, so the skyline has no steps. The strip fades out just under its top.
- **The barrow** can be entered at (112, 64), below the stone porch: 39° of stair from 5.8 m down to -3.2 m, and on through
  every hall to the gold door, which stands open like the outer one. In the room both open by a quest and the stair is a
  change of place; here the land has a hole of eight triangles for it (`zone.ts`). Two timbers lie over the break in
  the chasm's bridge (`src/room/world/barrow.ts`), where the room asks for a jump. It has its own space with its own lamps.
- **Rocks and cliff walls** carry the mark `rock`, so that the cook hands them over to the zone's far shape earlier.

## How it stands (2026-12-22)

The newest travel pack is `out/nalati.travel.wspack`, sha256 `f7ecf39d4efdece4…`, without its road ring.
Cooked with fd38067 it is 54.5 MB.

**What happens far away** (travel version only; `src/convert.ts`, `src/far-cards.ts` and `src/plain-rock.ts`):

| Thing | Full one gone by | Then |
| --- | ---: | --- |
| Trees | 430 m | the room's own far cards; the cook closes them to four triangles, for good |
| Cliffs | 500 m | a plain rock of about 140 points, for good |
| Loose rocks | 300 m | a plain rock of about 50 points, to 1.1 km |
| Ferns, herbs, reeds, ledge grass, fallen blocks | 500 m | nothing |

Shrubs and junipers have no mark, since the cook makes those cheap itself. Each stand-in lies inside what it stands for. A
shader can hide it only within 27 m: further off the engine may already draw painted points, and what the shader hides there
shows. The far trees were cones and a green sheet that relied on it, and both could be seen among the near trees.
The cards of the far trees are cut along their picture (`cutCards`), or they would stand there as boards.

Its weight in a full grid is 80% of the budget from 400 m up and 88% from the ground, 3 over the goal of 85%. Before
these stand-ins it was 1.55 and 1.52 times too heavy. The older numbers are from a cook with 093630a. All by `cost --limits`.

Open, by worth:

1. The stand-ins haven't been looked at in the engine yet.
