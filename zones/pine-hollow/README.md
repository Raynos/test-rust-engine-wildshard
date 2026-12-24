# Pine Hollow

The clean-room Pine Hollow as an Engine 2 zone, world only. `source.json` names the room's commit.
`wshard build pine-hollow` makes the full version, `--variant travel` the one for the grid.

## How it stands (2026-12-22)

- Colours match the room at the floor, ferns, river bank and roof. Missing: the room's sun flecks,
  the warm colour its haze has towards the sun, and light shafts.
- **With town, mines and hollow:** 76.0 MB as a file (65.8 in the new form, 32 of them pictures).
  Checked clean with the cook as of 68ef469: no crack, no gap on the border. All 192 walks get to the end.
- **Still too heavy:** by `cost --limits` a grid of such zones takes 105% of the triangles from 400 m
  and 114% from the ground; 85% is the goal. Forest and land weigh most.
- **Pictures** have one size each, in `src/pictures.ts`; none is stored twice.
- **Nothing grows** on what is built or in the ways down (`src/bare.ts`): the plants' maps have a point
  every 2 m and would spread there.
- 400 walks met one place on the west road ring (-218, 9, -95) that nobody gets out of.

## What stands for a tree (travel version; `src/forest.ts`, `src/afar.ts`)

The room draws its full trees only to 30 m, then a plain build with a third of the leaf area, and from
84 m on two crossed pictures of that build, half as bright and darker at the foot. The engine draws no
pictures past 240 m, only cut shapes in one colour. So a tree here has up to three builds, one inside
the other:

| Tree | Full crown | Plain crown, from 35 m | Far shape, for good |
|---|---|---|---|
| Pine | to 45-95 m | to 400-800 m | 6 domes |
| Spruce | to 45-95 m | to 150-330 m | 13 jagged tiers |
| Birch | to 45-95 m | to 150-330 m | 11 domes |
| Young ones | to 45-95 m | to 150-330 m | 9 tiers or 6 domes |
| Giants | to 200-500 m | some of its sprays, to 1 km | a few triangles, for good |

- **Far shapes** lie where the boughs of the plain build lie, 33 to 107 triangles each, and look the
  same from all sides. Crossed outlines were tried: they look like cut paper. So were closed pointed
  shapes: they stick out of the thin crowns.
- **From one to the next:** each tree goes at its own distance. Until then it has both.
- **Not by the shader alone:** from 34 to 240 m on, depending on the window, the engine draws baked
  points and no shader can hide anything. So the plainer build lies inside the fuller one.
- **The great tree's crown** comes in boughs about 16 m apart (`src/heart.ts`): from some 700 m on the
  cook closes each mesh to one shape, and whole limbs stood there as slabs.
- **Beside the roads:** the roads are five times as wide as the room's. Trees that stood on them (430)
  stand up to 30 m aside, by the room's own rules. No bough hangs over a road below 3 m: both crowns
  count, up to 5 m above the tree's foot.
- **Haze** is the room's by the engine's formula (`zone.ts`), and never hides more than 80%, so the
  forest stays green from the air.
- **Loose rocks** are gone by 700 m. Cliffs leave a plain rock behind (`src/middle.ts`).

## Up into the crowns: Silverbough (`src/town.ts`)

The elven town: 16 decks round nine giants, 14 bridges, the plaza round the great tree at 130.5 m and
the stair to the Crown Gate. No people, no ziplines to ride.

- **The way up:** the Whisper Lift starts in the clearing at (65, 5, -50), just south of the landing
  at (62, -48), and docks at the first deck, (85, 128, -66). It runs by itself: 7 s at each end.
- **Places:** plaza (-3, 130, 25), archive (-2, 133, 105), moonwell (87, 135, 102), aerie
  (112, 149, 7), high bough (36, 146, -111), ward post (-70, 137, -92), Crown Gate (6, 166, 11).
- **Walked** outside the browser on the cooked file, there and back, without a jump: every bridge,
  stair and deck, and the climb from the plaza to the Crown Gate. 136 walks, all got to the end:
  `cargo run --release -p physics --example routes -- <file> <ways>`. The lift's ride isn't in that.
- **Leaves:** rails, ropes and beads by 120 m, posts and beams by 215 m. What is under 1 m
  wide goes by 850 m, under 2 m by 1.7 km, at 2 pixels (`SLIM` in `src/split.ts`); so do the great
  tree's branches and the camps' small things. Decks, roofs, limbs and roots stay.
- **Weight:** 9.8 MB more: 7.4 of shapes, 1.1 of pictures (posts, iron and planks at 480 texels a side). From
  400 m 106% of the triangles against 108% without the town, and as many clusters.
- What is drawn is solid. The ropes that hold the decks are not, or they catch whoever walks the rim.

## Down into the mines (`src/mines.ts`, `src/ways.ts`)

The dwarves' town, forge, foundry and caves, from 34 m to 222 m below zero. No people, no quests.

- **On foot:** Brakkenhold Gate at (121, 12, -109) stands open. A stair and a round shaft lead to the
  Gate Hall (112, -34, -116); from there by stairs and ramps to all halls. That way down isn't in the
  room, where the gate is a door that moves you.
- **By air:** the same way, or Maw's mouth at (-48, 8, -180), an open pit down to (-46, -66, -177).
- **Places:** market (64, -58, -22), forge (-24, -84, 52), foundry (18, -86, 116), crystal cave
  (-84, -104, -58), bat roost (-156, -78, -18), tarn (-128, -92, 96), deepest hall (0, -222, 0).
- **Light:** the room gives the hunter a lantern. Nobody has one here, so the dark is lighter.
- **Fires** are copies of six triangles (`src/flames.ts`); their shader works out the puffs, sparks and smoke. The deep lift and an ore cart move.
- **Leaves:** rock at 170 m, what stands in it at 40 to 150 m. Nothing of it is in the far shapes.
- **A dark shell** lies behind the rock. The engine draws the land's sky wherever nothing stands, and
  it showed white through hair cracks and where far rock had left.

## Up through the giant tree (`src/hollow.ts`, `src/heartways.ts`)

- **The way:** root door (10, 11, 29) at the tree's south foot, hall (0, 13, 0), a winding way up its
  inside, heart chamber (0, 103, 4), upper rings (0, 166, 3), and out by the Crown Gate (6, 166, 11)
  into Silverbough. From the rings on up to the crown floor (0, 222, 0).
- **New here:** the stair from the heart chamber to the rings, 103 to 166 m. The room has none, it
  carries you. Both doors are cut into the bark and stand open.
- **Leaves** at 130 m, its small things at 40 to 120 m.
- **The great tree's boughs** (`src/fronds.ts`) are cut along the outline in their picture. Far away the
  engine draws no pictures, and there whole cards stood as pale sheets. Costs 0.8 MB and 5% of the
  triangles from 400 m.
- **The other giants' sprays** are cut along the needles too, with as many triangles as their cards had: the
  outline is off by 3 to 9% of the room's instead of 15 to 29%. Near by the shader opens each up until all
  its twigs are in. The middle crown is some of these sprays, a little bigger. The last one is about 100 triangles
  along the same sprays, tied into one piece: a plain shape there showed through the finer crowns, and the
  cook gives a tall crown of 100 loose pieces a shell of its own.

## Open, in order of worth

1. **Its weight at 1 km.** Giants' boughs and trunks, the forest floor and far crowns weigh most.
2. **8 km:** the forest floor barely gets simpler there.
3. Some giants look denser and darker than before from 500 to 1,000 m.
4. Smoke from the chimneys, the motes in the air and the hoist at Maw's mouth are missing.
5. **The lamps' colours** are the raw ones; the room takes part of the colour out as it runs. So the
   elven cloth looks teal here and grey-green there, and firelight is a little redder.
