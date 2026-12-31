# Nalati

A green valley of meadow, river and cliffs under snowy ranges. Ported from the clean room at the
commit in `source.json`; the room's code is in `src/room`.

- **Build**: `node packages/sdk/src/cli.ts build nalati --no-cook`. There is one version, and it is the room.
- **After the cook**, `renew` and `relink`: `cook shown linked.wshard nalati.wshard far_leaf=6 rock=11`. The shaders of the far crowns and
  walls hide those near by, and this says up to where, so nobody draws them. Without it `tables` refuses the zone.
  Floor and grain (`cook floor`, `cook grain`) come after it, since it changes the file's sum.
- **Water**: a sheet of the ground's own 2 m squares (`water` in `src/convert.ts`). At the zone's edge it turns down to its
  bed, 2 cm inside the 250 m line. Only the land lies on that line, or land and water come apart there from afar.
- **The far ranges** are painted into one strip for the sky (`ranges` in `src/maps.ts`). Each texel at the ridge says how much of
  it the ridge covers, so the skyline has no steps. The strip fades out just under its top.
- **The barrow** can be entered at (112, 64), below the stone porch: 39° of stair from 5.8 m down to -3.2 m, and on through
  every hall to the gold door, which stands open like the outer one. In the room both open by a quest and the stair is a
  change of place; here the land has a hole of eight triangles for it (`zone.ts`). Two timbers lie over the break in
  the chasm's bridge (`src/room/world/barrow.ts`), where the room asks for a jump. It has its own space with its own lamps.
- **Rocks and cliff walls** carry the mark `rock`, so that the cook hands them over to the zone's far shape earlier.

## Far away

**What happens far away** (`src/convert.ts`, `src/far-cards.ts` and `src/plain-rock.ts`):

| Thing | Full one gone by | Then |
| --- | ---: | --- |
| Trees | 122 to 203 m | the room's own far cards, for good |
| Cliffs | 95 m | the room's own far build, for good |
| Scree | 95 m | the room's own far build, to 1.1 km |
| Loose rocks | 300 m | a plain rock of about 50 points, to 1.1 km |
| Ferns, herbs, reeds, ledge grass, fallen blocks | 500 m | nothing |

Each tree changes over where the room does it, at 95 m for a spruce, 90 for a poplar, 150 for an elm, and is gone at 1.35 times
that. The cook closes the cards to four triangles. A wall changes over from 60 m on, the room does at 55.
Shrubs and junipers have no mark, since the cook makes those cheap itself. The engine always draws a stand-in, near by too. The
room's far cards have a trunk and boughs painted in, so inside a full tree they showed as brown boards. The shader hides them as
far as the full tree stands. That holds where the engine runs a zone's shaders so far out: 240 m on a large screen, 132 m at 1080
rows. With less detail on, it draws painted points from 27 m on, and there the cards still show. Only an engine that begins to draw
a stand-in at a distance would cure that.
The cards of the far trees are cut along their picture (`cutCards`), or they would stand there as boards.

Its weight in a full grid is 80% of the budget from 400 m up and 88% from the ground, 3 over the goal of 85%. Before
these stand-ins it was 1.55 and 1.52 times too heavy. The older numbers are from a cook with 093630a. All by `cost --limits`.

Open, by worth:

1. The stand-ins haven't been looked at in the engine yet.
