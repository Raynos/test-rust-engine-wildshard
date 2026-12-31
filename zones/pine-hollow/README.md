# Pine Hollow

The clean-room Pine Hollow as an Engine 2 zone, world only and in its own shape. `source.json` names the
room's commit. What the zone changes in the room's code is marked `(ours: ...)`.

## How it stands

- **When**: the end of the story, with the bridge, the mill and the forge mended.
- **Tints** of the wood and stone kit, plain colours and lamp light stand on the points (`src/fold.ts`), so
  things of one kind are one model. What leaves soon is in squares of 120 m.
- **Missing**: the room's sun flecks and light shafts (`docs/air.md`), and its contact shade (it darkens
  corners and feet up to 42 m off, from the picture's depth); rings of rain, ripples where things stand
  in the water, the broken glint of a torch on it, tufts of different height.
- **Canoe and zipline** stand there and can't be ridden.
- **Pictures** have one size each, in `src/pictures.ts`; none is stored twice.
- **Lists of the mines**: each is a small neighbourhood (`src/ends.ts`), and its ball holds every place from which one
  sees something of it, so nothing is missing on a phone and little is loaded elsewhere. With every new pack run
  `tools/sees.ts PACK`; it writes `rooms.txt`, for `tools/balls/balls.py` after the cook and before `renew`.
- **How it is cooked** (30 December), `COOK_ALONE=1` for `renew` too. Without that the cook joins 1,575 things into 404 blocks and
  undoes the sorting by room; without `spare` one lamp-lit cluster finds no ball and `renew` refuses the file. Two balls are wider
  than the tool's usual 150 m, hence `--most`. The lodge's indoor wood once needed a wider ball by hand; now its list's own ball
  holds the whole lodge.

      COOK_ALONE=1 cook pine-hollow.ringed.wspack large.wshard rounded shut spare
      python3 tools/balls/balls.py large.wshard pine-hollow.ringed.wspack zones/pine-hollow/rooms.txt rooms.wshard --joint --most 220
      COOK_ALONE=1 cook renew rooms.wshard small.wshard pine-hollow.ringed.wspack; cook relink small.wshard linked.wshard
      cook shown linked.wshard pine-hollow.wshard pine_bough=3
      cargo run --release -p cook --example shade -- pine-hollow.ringed.wspack pine-hollow.wshard pine-hollow.shade

  Floor and grain (`cook floor`, `cook grain`) come after `shown`, since it changes the file's sum.

- **Nothing grows** on what is built or in the ways down (`src/bare.ts`): the plants' maps have a point
  every 2 m and would spread there.

## What stands for a tree far away (`src/forest.ts`, `src/middle.ts`)

One stand-in inside the other. Past 240 m the engine draws baked points, so no shader can hide a
stand-in there: it has to lie inside what it stands for.

| Tree | Full one gone by | Then | From about 1 km |
|---|---:|---|---|
| Trees | 340 m | middle crown to 490 m, far crown of one cluster | one sheet over all of them |
| Young ones | 340 m | far crown to 600 m | the same sheet |
| Giants | 500 m | middle crown to 850 m | far crown and trunk, for good |

- **Far crown:** rings of boughs, one above the other, that hang together. Separate sprays took five
  to seven clusters a tree.
- **The sheet** (`distantForest`): a point on nearly every tree's tip, the crowns' flanks between
  them, and the ground where nothing grows. Loose trees can't be made simpler together. As 34,000
  triangles in cones they stayed 951 clusters out to 4 km.
- **Not the giants:** in the sheet they got skirts down to the ground, and their bare trunks went.
- **Loose rocks** are gone by 700 m. Cliffs leave a plain rock behind.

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
- **The great tree's crown from afar:** each spray of 8 triangles has a twin of 3, five points round the bough in its
  picture (`afar` in `src/fronds.ts`): the engine draws no pictures there, and whole cards stood as pale sheets. The 28 inner boughs change
  over between 240 and 400 m, the 15 that reach out furthest between 600 and 1,000 m; what bend is lost is a pixel wide, two for
  the largest. Without it the cook kept all 59,500 triangles up to 1.45 km, and 11,200 of them up to 5 to 8 km: sprays this wide
  have no step of their own before the closed shape. `cook check` doesn't say so.
- **The other giants' sprays** are cut along the needles too, with as many triangles as their cards had: the
  outline is off by 3 to 9% of the room's instead of 15 to 29%. Near by the shader opens each up until all
  its twigs are in. The middle crown is some of these sprays, a little bigger. The last one is the same sprays
  with one triangle each, which covers a bough almost as well as eight. From 1 to 1.5 km a giant shows 89 to 94%
  of the green it shows from the side at 500 m, and at 3 km 89 to 114%. The cook thins this crown as loose
  leaves and lets the rest grow, once its largest spray is small enough on screen. The three big ones of a
  tree's top would hold that up, so they are a shape of their own. The 4 to 11 sprays of a tree that stand out
  most are pulled in by 1.3 m in the mean: from about 2 km on the cook puts seven whorls in a crown's place, and
  only if no spray is far from them do the giants join the zone's far shape in time to get simpler with it.

## Open, in order of worth

1. **Its weight at 1 km.** Giants' boughs and trunks, the forest floor and far crowns weigh most.
2. **8 km:** the forest floor barely gets simpler there.
3. Some giants look denser and darker than before from 500 to 1,000 m.
4. Smoke from the chimneys, the motes in the air and the hoist at Maw's mouth are missing.
5. **The lamps' colours** are the raw ones; the room takes part of the colour out as it runs. So the
   elven cloth looks teal here and grey-green there, and firelight is a little redder.

## Its hero

`heroes/hunter.ts` is the recipe of the file that is online, and **it no longer makes that file**: the room has moved on
since. Today it stops with "Cannot read properties of undefined (reading 'length')". The file online stays as it is. Whoever brings this zone to the room's
next version mends the recipe, makes the hero anew and shows both, old and new, as a pair of pictures.
