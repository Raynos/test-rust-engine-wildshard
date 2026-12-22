# Pine Hollow

The clean-room Pine Hollow as an Engine 2 zone, world only. `source.json` names the room's commit.
`wshard build pine-hollow` makes the full version, `--variant travel` the one for the grid.

## How it stands (2026-12-22)

- Colours match the room at the floor, ferns, river bank and roof. Missing: the room's sun flecks,
  warm haze and light shafts.
- Newest pack: `out/pine-hollow.travel.wspack` 8b4d6ce8bbaeb6c0. With its road ring and cook
  433e7a7 its proof is clean: no crack and no gap on the border.
- **Still too heavy:** 1.27 times from 400 m, 1.35 from the ground. The version before took 2.78 and
  2.47. By `cost --limits`; at 1 km it is 1.6 times the guide, at 8 km 2.5 times.
- The new far trees haven't been looked at in the engine since they were moved inside the full ones.
- 400 walks met one place on the west road ring (-218, 9, -95) that nobody gets out of.

## What stands for a tree far away (travel version; `src/forest.ts`, `src/middle.ts`)

One stand-in inside the other. Past 240 m the engine draws baked points, so no shader can hide a
stand-in there: it has to lie inside what it stands for.

| Tree | Full one gone by | Then | From about 1 km |
|---|---:|---|---|
| Trees | 340 m | middle crown to 490 m, far crown of one cluster | one sheet over all of them |
| Young ones | 340 m | far crown to 600 m | the same sheet |
| Giants | 500 m | middle crown to 1 km | far crown and trunk, for good |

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
- **Leaves:** rails, ropes and beads by 120 m, posts and beams by 215 m. Decks and roofs stay.
- **Weight:** 9.8 MB more: 7.4 of shapes, 1.1 of pictures (posts, iron and planks at half size). From
  400 m 106% of the triangles against 108% without the town, and as many clusters.
- What is drawn is solid. The ropes that hold the decks are not, or they catch whoever walks the rim.

## Open, in order of worth

1. **Its weight at 1 km.** Giants' boughs and trunks, the forest floor and far crowns weigh most.
2. **8 km:** the forest floor barely gets simpler there.
3. Some giants look denser and darker than before from 500 to 1,000 m.
4. The hollow inside the giant tree and the mines aren't ported. The Crown Gate is still shut.
